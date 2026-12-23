"""Conservative price-rule evaluation (not market prices or recursive BOM cost)."""
from __future__ import annotations
import re
from collections import defaultdict
from decimal import Decimal
from app.services.recipe_item_rules import ITEM_RAW_PATTERN, split_recipe_expression


def canonical_nbt(value):
    if not isinstance(value, str) or not value.strip():
        return None
    # Strip insignificant whitespace outside quoted values only.
    tokens = re.findall(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|[^\s]', value)
    return ''.join(t for i,t in enumerate(tokens) if not (t==',' and i+1<len(tokens) and tokens[i+1] in (']','}')))


class PriceLookup:
    def __init__(self, snapshot):
        self.revision = snapshot['revision']
        self.updated_at = snapshot['updated_at']
        self.index = defaultdict(list)
        for row in snapshot['prices']:
            self.index[row['registryName'].lower()].append(row)

    def match(self, raw):
        m = ITEM_RAW_PATTERN.fullmatch(raw.strip())
        if not m:
            return {'status': 'unknown', 'reason': 'Unsupported or modified ingredient'}
        key, meta, nbt, count = m.groups()
        count = int(count or 1)
        if key.startswith('ore:'):
            return {'status': 'unknown', 'reason': 'OreDict alternatives need individual prices'}
        rows = self.index[key.lower()]
        exact = [r for r in rows if r['registryName'] == key]
        if not exact and len({r['registryName'] for r in rows}) > 1:
            return {'status': 'ambiguous', 'reason': 'Registry case collision'}
        rows = exact or rows
        candidates = [r for r in rows if
            ('META' not in r['flags'] or (meta != '*' and int(meta or 0) == r['meta'])) and
            ('NBT' not in r['flags'] or (nbt and canonical_nbt(nbt) == canonical_nbt(r.get('nbt'))))]
        if meta == '*' and any('META' in r['flags'] for r in rows):
            return {'status':'unknown','reason':'Wildcard metadata has specific price rules'}
        if any('NBT' in r['flags'] for r in rows) and not any('NBT' in r['flags'] for r in candidates):
            return {'status':'unknown','reason':'No matching specific NBT price'}
        if not candidates:
            return {'status':'unknown','reason':'No imported price rule'}
        score = max(len(r['flags']) for r in candidates)
        best = [r for r in candidates if len(r['flags']) == score]
        values = {Decimal(str(r['price'])) for r in best}
        if len(values) != 1:
            return {'status':'ambiguous','candidate_prices':sorted(float(v) for v in values)}
        val = values.pop()
        return {'status':'exact','unit_price':float(val),'count':count,'total':float(val * count)}

    def recipe_cost(self, recipe, derived=None):
        # Lazy import avoids a dependency cycle: the graph itself uses the
        # direct-only matcher above.
        if derived:
            from app.services.derived_recipe_prices import item_token
        rows = []
        lower = upper = Decimal(0)
        complete = True
        for row in recipe.matrix:
            for cell in row:
                if not cell.raw:
                    continue
                choices=[]
                for raw in split_recipe_expression(cell.raw):
                    matched=self.match(raw)
                    if derived and matched['status']=='unknown' and matched.get('reason')=='No imported price rule':
                        key=item_token(raw)
                        estimated=derived.get(key)
                        if estimated:
                            count=ITEM_RAW_PATTERN.fullmatch(raw.strip()).group(4)
                            quantity=int(count or 1)
                            matched={'status':'derived_partial' if estimated['incomplete'] else 'derived',
                                     'unit_price':estimated['price'],'count':quantity,
                                     'total':float(Decimal(str(estimated['price']))*quantity)}
                    choices.append({'raw':raw, **matched})
                exact=[Decimal(str(r['total'])) for r in choices if r['status'] in {'exact','derived'}]
                partial=[Decimal(str(r.get('total',0))) for r in choices if r['status'] not in {'exact','derived'}]
                if partial or not choices:
                    complete=False
                    subtotal=min(partial) if partial else Decimal(0)
                    lower+=subtotal
                    upper+=subtotal
                else:
                    lower+=min(exact)
                    upper+=max(exact)
                rows.append({'row':cell.row,'col':cell.col,'alternatives':choices})
        output = self.match(recipe.output.raw)
        if output['status'] == 'exact':
            output['count'] = recipe.output.quantity
            output['total'] = float(Decimal(str(output['unit_price'])) * recipe.output.quantity)
        return {'currency':'куб','source':'Effective minimum price rules and available indexed recipe estimates, not market prices',
                'revision':self.revision,'updated_at':self.updated_at,'complete':complete,
                'input_min':float(lower) if complete else None, 'input_max':float(upper) if complete else None,
                'known_cells_subtotal_min':float(lower),'known_cells_subtotal_max':float(upper),'output':output,'cells':rows}
