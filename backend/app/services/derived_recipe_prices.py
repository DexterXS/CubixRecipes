"""Conservative recursive minimum-price estimates for indexed recipes.

Installed rules are fixed anchors. A missing leaf contributes X, never free
material. Cyclic derivations cannot reduce the cost of their own inputs.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
import re
from math import isfinite

from app.mcp.costs import PriceLookup
from app.services.recipe_item_rules import ITEM_RAW_PATTERN, split_recipe_expression, _expression_item_span

MAX_DEPTH = 48
MAX_STEPS = 200_000
MAX_ALTERNATIVES = 512


def canonical_nbt(value: str | None) -> str:
    if not value:
        return ''
    # Keep quoted strings byte-for-byte, remove only insignificant whitespace
    # and trailing separators outside quotes (same semantics as the UI).
    tokens = re.findall(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[^\s]', value)
    return ''.join(t for i, t in enumerate(tokens) if not (t == ',' and i+1 < len(tokens) and tokens[i+1] in (']','}')))


def fold_registry(token: str) -> str:
    return re.sub(r"^<([^>]+)>",lambda m:"<"+m.group(1).lower()+">",token,count=1)

def item_token(raw: str) -> str | None:
    m=ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not m:
        return None
    key,meta,nbt,_count=m.groups()
    if meta not in (None,'*') and not meta.isdigit():
        return None
    meta='*' if meta in ('*','32767') else str(int(meta or 0))
    return f'<{key}{":"+meta if meta!="0" else ""}>' + (f'.withTag({canonical_nbt(nbt)})' if nbt else '')


@dataclass(frozen=True)
class Cost:
    value: Decimal = Decimal(0)
    incomplete: bool = True
    unpriced_options: bool = False
    recipe_id: str | None = None

    def scaled(self, factor: int) -> 'Cost':
        return Cost(self.value*factor,self.incomplete,self.unpriced_options,self.recipe_id)


UNKNOWN = Cost()


def choose(costs: list[Cost]) -> Cost | None:
    if not costs:
        return None
    # A priced route is demonstrably achievable. Unknown routes are not
    # comparable to a complete route; mark that the true cheapest is uncertain.
    best=min(costs,key=lambda c:(c.incomplete,c.value,c.unpriced_options))
    return Cost(best.value,best.incomplete,
                best.unpriced_options or any(c.incomplete or c.unpriced_options for c in costs if c is not best),
                best.recipe_id)


@dataclass(frozen=True)
class Branch:
    items: tuple[str, ...]
    quantity: int
    unknown_option: bool = False


@dataclass(frozen=True)
class Craft:
    id: str
    amount: int
    cells: tuple[tuple[Branch,...],...]


class DerivedRecipePrices:
    def __init__(self, recipes, catalogue_entries, snapshot):
        self.lookup=PriceLookup(snapshot)
        self.recipes=defaultdict(list)
        self.folded_outputs=defaultdict(set)
        self.ore_groups=defaultdict(set)
        self.variants=defaultdict(set)
        self.branch_cache={}
        self.fixed_cache={}
        self.memo={}
        self.steps=0
        self.limited=False
        for e in catalogue_entries:
            token=item_token(e.raw or f'<{e.canonical_key}{":"+str(e.meta) if e.meta else ""}>')
            if not token:
                continue
            self.variants[e.canonical_key].add(token)
            for name in e.ore_groups:
                self.ore_groups[name].add(token)
        for recipe in recipes:
            token=item_token(recipe.output.raw)
            if not token or token.startswith('<ore:') or ':*>' in token or recipe.output.quantity < 1:
                continue
            cells=[]
            counted=recipe.recipe_type in {'hypercube','cubixcraft_shaped'}
            for row in recipe.matrix:
                for cell in row:
                    if cell.raw:
                        cells.append(tuple(self.branch(v,counted) for v in split_recipe_expression(cell.raw)))
            if cells:
                self.recipes[token].append(Craft(recipe.recipe_uid,recipe.output.quantity,tuple(cells)))
                self.folded_outputs[fold_registry(token)].add(token)

    def fixed(self, token: str):
        if token not in self.fixed_cache:
            match=self.lookup.match(token)
            value=Cost(Decimal(str(match['unit_price'])),False) if match['status']=='exact' else None
            # Explicit conflicting/specific rules must not silently be replaced.
            blocked=match['status']=='ambiguous' or (match['status']=='unknown' and match.get('reason') not in {
                'No imported price rule','OreDict alternatives need individual prices'})
            self.fixed_cache[token]=(value,blocked)
        return self.fixed_cache[token]

    def branch(self, raw: str, counted: bool) -> Branch:
        cachekey=(raw,counted)
        if cachekey in self.branch_cache:
            return self.branch_cache[cachekey]
        span=_expression_item_span(raw)
        result=Branch((),1,True)
        if span is not None and span[0]==0:
            base=raw[:span[1]]
            suffix=raw[span[1]:].strip()
            count=re.search(r'\s*\*\s*(\d+)\s*$',suffix)
            modifier=suffix[:count.start()].strip() if count else suffix
            qty=int(count.group(1)) if counted and count else 1
            token=item_token(base)
            if token and 0<qty<=1_000_000_000 and modifier in ('','.noReturn()'):
                m=ITEM_RAW_PATTERN.fullmatch(token)
                key,meta,nbt,_=m.groups()
                variants={token}
                if key.startswith('ore:'):
                    variants=self.ore_groups.get(key[4:],set())
                elif meta=='*':
                    fixed,blocked=self.fixed(token)
                    if fixed is None:
                        # Expand known variants rather than assuming generic
                        # price covers all metadata. Respect a specified tag.
                        variants={v for v in self.variants.get(key,set()) if not nbt or canonical_nbt(ITEM_RAW_PATTERN.fullmatch(v).group(3))==canonical_nbt(nbt)}
                if len(variants)>MAX_ALTERNATIVES:
                    result=Branch((),qty,True)
                else:
                    result=Branch(tuple(sorted(variants)),qty,not bool(variants))
        self.branch_cache[cachekey]=result
        return result

    def solve(self, token: str, active: frozenset[str]) -> tuple[Cost | None,bool]:
        fixed,blocked=self.fixed(token)
        if fixed is not None:
            return fixed,False
        if blocked:
            return UNKNOWN,False
        if token not in self.recipes:
            aliases=self.folded_outputs.get(fold_registry(token),set())
            if len(aliases)==1:
                token=next(iter(aliases))
        if token in active:
            # Cycle edges are not usable as a candidate. Encountering them is
            # path-dependent, so do not memoize that subtree globally.
            return None,True
        if token in self.memo:
            return self.memo[token],False
        self.steps+=1
        if self.steps>MAX_STEPS or len(active)>=MAX_DEPTH:
            self.limited=True
            return UNKNOWN,True
        if token not in self.recipes:
            self.memo[token]=UNKNOWN
            return UNKNOWN,False
        active=active|{token}
        candidates=[]
        dependent=False
        for recipe in self.recipes[token]:
            total=Decimal(0)
            incomplete=False
            options=False
            viable=True
            for cell in recipe.cells:
                choices=[]
                for branch in cell:
                    if branch.unknown_option:
                        choices.append(UNKNOWN)
                    for item in branch.items:
                        cost,path_dependent=self.solve(item,active)
                        dependent|=path_dependent
                        if cost is not None:
                            choices.append(cost.scaled(branch.quantity))
                selected=choose(choices)
                if selected is None:
                    viable=False
                    break
                total+=selected.value
                incomplete|=selected.incomplete
                options|=selected.unpriced_options
            if viable:
                candidates.append(Cost(total/recipe.amount,incomplete,options,recipe.id))
        best=choose(candidates)
        if not dependent:
            self.memo[token]=best
        return best,dependent

    def calculate(self):
        results=[]
        for token in sorted(self.recipes):
            direct,blocked=self.fixed(token)
            if direct is not None or blocked:
                continue
            result,_=self.solve(token,frozenset())
            result=result or UNKNOWN
            amount=float(result.value)
            if not isfinite(amount):
                amount=0
                result=UNKNOWN
            results.append({'raw':token,'price':amount,'incomplete':result.incomplete,
                            'unpriced_options':result.unpriced_options,'recipe_id':result.recipe_id,
                            'recipe_count':len(self.recipes[token])})
        return {'prices':results,'limited':self.limited,'recipe_outputs':len(self.recipes)}
