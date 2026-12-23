"""Bulk, bounded evidence for the *observed* crafting graph.

A terminal with no indexed recipe is an unknown leaf, not a proven raw material.
Incomplete server observations and opaque NBT never invent a recipe or attach an
NBT-specific output to an untagged catalogue variant. All results are evidence
for classification, not a claim about a complete mod's progression tree.
"""
from __future__ import annotations

from collections import Counter, defaultdict, deque
from dataclasses import dataclass
import heapq
import json
import math
import re
from typing import Iterable, Mapping

from app.services.derived_recipe_prices import item_token
from app.services.recipe_item_rules import ITEM_RAW_PATTERN, split_recipe_expression

MAX_VARIANTS = 256
MAX_METRIC = 1_000_000_000
UNKNOWN = None
SUPPORTED_RECIPES = frozenset({
    'ct_shaped', 'ct_shapeless', 'hypercube', 'cubixcraft_shaped', 'avaritia_extreme_shaped',
})
STATION_RANK = {'inventory': 1, 'crafting': 2, 'avaritia': 3, 'cubixcraft': 4, 'hypercube': 5}
STATION_LABEL = {'inventory': 'Инвентарь 2×2', 'crafting': 'Верстак 3×3',
                 'avaritia': 'Невероятный верстак', 'cubixcraft': 'CubixCraft',
                 'hypercube': 'Гиперкуб'}


@dataclass(frozen=True)
class Option:
    token: str | None
    quantity: int = 1


@dataclass(frozen=True)
class Route:
    output: str
    amount: int
    cells: tuple[tuple[Option, ...], ...]
    station: str | None
    source: str
    uid: str


def _sat(value):
    return min(MAX_METRIC, value)


def _quantity(value):
    return value if type(value) is int and 1 <= value <= MAX_METRIC else None


def _raw(registry, meta):
    if not isinstance(registry, str) or type(meta) is not int or meta < 0:
        return None
    result = f'<{registry}{":" + str(meta) if meta else ""}>'
    return result if ITEM_RAW_PATTERN.fullmatch(result) else None


class _Compiler:
    def __init__(self, catalogue):
        self.catalogue = catalogue
        self.by_registry = defaultdict(set)
        self.by_ore = defaultdict(set)
        self.roles = {}
        self.branch_cache = {}
        self.sources = defaultdict(Counter)
        self.routes = []
        self.produced = defaultdict(list)
        for token, (_, info, base, _) in catalogue.items.items():
            self.by_registry[info['registry']].add(token)
            for ore in info.get('ore_groups', ()):
                self.by_ore[ore].add(token)
            self.roles[token] = base.get('roles', ())

    def resolve(self, text):
        if not text:
            return None
        try:
            token = item_token(text)
        except (ValueError, OverflowError):
            return None
        if not token:
            return None
        return self.catalogue.resolve(token)

    def options(self, raw, counted=True):
        key = (raw, counted)
        old = self.branch_cache.get(key)
        if old is not None:
            return old
        # The parser recognizes explicit metadata, OreDict and a pure NBT
        # expression; arbitrary ingredient modifiers are opaque rules.
        text = raw.strip() if isinstance(raw, str) else ''
        text = re.sub(r'\.noReturn\(\)(?=\s*(?:\*\s*\d+)?$)', '', text)
        match = ITEM_RAW_PATTERN.fullmatch(text)
        if not match:
            out = (Option(UNKNOWN),)
        else:
            registry, meta, nbt, count = match.groups()
            quantity = (_quantity(int(count)) if len(count) <= 10 else None) if counted and count else 1
            if quantity is None or (count and not counted):
                out = (Option(UNKNOWN),)
            elif registry.startswith('ore:') and meta is None and not nbt:
                variants = self.by_ore.get(registry[4:], ())
                out = self.expand(variants, quantity)
            elif meta in ('*', '32767') and not nbt:
                registry = self.catalogue.resolve_registry(registry)
                out = self.expand(self.by_registry.get(registry, ()), quantity)
            else:
                token = self.resolve(text)
                out = (Option(token, quantity),)
        self.branch_cache[key] = out
        return out

    @staticmethod
    def expand(variants, quantity):
        # Do not silently truncate wildcard/OreDict sets. A large unknown
        # alternative keeps the lower bound conservative.
        if not variants or len(variants) > MAX_VARIANTS:
            return (Option(UNKNOWN, quantity),)
        return tuple(Option(token, quantity) for token in sorted(variants))

    @staticmethod
    def dedup(options):
        return tuple(sorted(set(options), key=lambda x: (x.token is None, x.token or '', x.quantity)))

    def route(self, output, amount, cells, station, source, uid):
        if not cells or amount is None:
            return
        index = len(self.routes)
        self.routes.append(Route(output, amount, tuple(cells), station, source, uid))
        self.produced[output].append(index)

    def script(self, recipe):
        output = self.resolve(recipe.output.raw)
        if output is None:
            return
        self.sources[output]['indexed_scripts'] += 1
        if recipe.recipe_type not in SUPPORTED_RECIPES or getattr(recipe, 'diagnostics', ()):
            self.sources[output]['opaque_scripts'] += 1
            return
        counted = recipe.recipe_type in {'hypercube', 'cubixcraft_shaped'}
        cells = []
        for row in recipe.matrix:
            for cell in row:
                if cell.raw:
                    options = [opt for raw in split_recipe_expression(cell.raw)
                               for opt in self.options(raw, counted)]
                    cells.append(self.dedup(options or [Option(UNKNOWN)]))
        if recipe.recipe_type == 'hypercube':
            station = 'hypercube'
        elif recipe.recipe_type == 'cubixcraft_shaped':
            station = 'cubixcraft'
        elif recipe.recipe_type == 'avaritia_extreme_shaped':
            station = 'avaritia'
        elif recipe.recipe_type == 'ct_shapeless':
            station = 'inventory' if len(cells) <= 4 else 'crafting'
        else:
            station = 'inventory' if recipe.grid_w <= 2 and recipe.grid_h <= 2 else 'crafting'
        self.route(output, _quantity(recipe.output.quantity), cells, station,
                   'indexed_scripts', str(recipe.recipe_uid))

    def stack_options(self, stack, *, output=False):
        if not isinstance(stack, dict):
            return (Option(UNKNOWN),)
        qty = _quantity(stack.get('count'))
        meta = stack.get('damage')
        raw = _raw(stack.get('delegate'), meta)
        if raw is None or qty is None:
            return (Option(UNKNOWN),)
        # Compressed NBT (even an apparently empty tag) is an opaque exact-match
        # identity. A lossless decoded SNBT may be supplied by a trusted local
        # decoder, but never drop a compressed tag or assert it equals base.
        tag = stack.get('tag')
        if tag is not None:
            return (Option(UNKNOWN, qty),)
        if meta == 32767:
            return (Option(UNKNOWN, qty),) if output else self.options(raw + f' * {qty}')
        return (Option(self.resolve(raw), qty),)

    def server(self, summary, detail):
        if not isinstance(summary, dict):
            return
        outputs = summary.get('outputs') or []
        if not outputs and summary.get('result'):
            outputs = [{'stack': summary['result'], 'chance': 1}]
        matches = {}
        for record in outputs:
            if not isinstance(record, dict):
                continue
            opt = self.stack_options(record.get('stack'), output=True)[0]
            if opt.token is not None:
                # A chance output is evidence of observation, not guaranteed
                # crafting progression; only deterministic routes form edges.
                matches[opt.token] = (opt.quantity, record.get('chance') == 1)
        if not matches:
            return
        valid = (isinstance(detail, dict) and detail.get('detailsAvailable') is True
                 and isinstance(detail.get('ingredients'), list)
                 and detail.get('id') == summary.get('id')
                 and detail.get('source') == summary.get('source')
                 and detail.get('outputs') == summary.get('outputs')
                 and detail.get('result') == summary.get('result'))
        cells = []
        if valid:
            for cell in detail['ingredients']:
                if cell is None:
                    continue
                if not isinstance(cell, dict):
                    cells.append((Option(UNKNOWN),))
                    continue
                alternatives = cell.get('alternatives')
                opts = [opt for stack in alternatives for opt in self.stack_options(stack)] if isinstance(alternatives, list) else []
                # Fluid/non-consumed/conditional inputs remain visible as an
                # unknown branch rather than pretending they cost nothing.
                if cell.get('consumed') is not True:
                    opts = [Option(UNKNOWN)]
                elif cell.get('fluidAlternatives'):
                    opts.append(Option(UNKNOWN))
                cells.append(self.dedup(opts or [Option(UNKNOWN)]))
        for output, (amount, certain) in matches.items():
            src = 'server_details' if valid and cells and certain else 'server_summary_only'
            self.sources[output][src] += 1
            if src == 'server_details':
                # Raw server snapshot may describe machines, not workbench
                # layouts. Unknown station is not a low-tier workbench claim.
                if detail.get('station') == 'minecraft:crafting_table':
                    small = (detail.get('layout') == 'shapeless' and len(cells) <= 4) or (
                        detail.get('layout') == 'shaped' and
                        isinstance(detail.get('width'), int) and isinstance(detail.get('height'), int) and
                        detail['width'] <= 2 and detail['height'] <= 2)
                    station = 'inventory' if small else 'crafting'
                else:
                    station = None
                if detail.get('conditions'):
                    cells_for_route = [*cells, (Option(UNKNOWN),)]
                else:
                    cells_for_route = cells
                self.route(output, amount, cells_for_route, station, src, str(summary.get('id', '')))


def _distances(routes, produced, tokens):
    """Min-max shortest derivation, AND across cells and OR within a cell.

    Unknown leaves are internal boundary seeds only. Each slot settles once,
    each recipe once, and each concrete token at most once.
    """
    reverse = defaultdict(list)
    slots = [len(route.cells) for route in routes]
    settled = [set() for _ in routes]
    high = [0] * len(routes)
    for i, route in enumerate(routes):
        for j, choices in enumerate(route.cells):
            for token in {opt.token for opt in choices}:
                reverse[token].append((i, j))
    queue = [(0, 0, '')]
    for token in tokens:
        if token not in produced:
            queue.append((0, 1, token))
    heapq.heapify(queue)
    depths = {}
    seen_unknown = False
    while queue:
        depth, normal, raw = heapq.heappop(queue)
        if not normal:
            if seen_unknown:
                continue
            seen_unknown = True
            token = UNKNOWN
        else:
            token = raw
            if token in depths:
                continue
            depths[token] = depth
        for ri, ci in reverse.get(token, ()):
            if ci in settled[ri]:
                continue
            settled[ri].add(ci)
            slots[ri] -= 1
            high[ri] = max(high[ri], depth)
            if slots[ri] == 0:
                output = routes[ri].output
                if output not in depths:
                    heapq.heappush(queue, (high[ri] + 1, 1, output))
    return depths


def _min_complexities(routes, produced, tokens):
    """Minimum expanded ingredient-unit count across finite observed routes.

    Nonnegative AND/OR graph relaxation with a weighted event queue. A
    branch's quantity scales its child complexity before it can settle the
    cell. No zero-cost cycle is seeded; unobserved leaves are one unit only
    for the lower bound. The public record never exposes that seed as a
    proven complexity for an unobserved item.
    """
    reverse = defaultdict(list)
    left = [len(route.cells) for route in routes]
    settled = [set() for _ in routes]
    totals = [0] * len(routes)
    for ri, route in enumerate(routes):
        for ci, cell in enumerate(route.cells):
            for opt in cell:
                reverse[opt.token].append((ri, ci, opt.quantity))
    # Heap kind separates numeric route indices and textual tokens.
    queue = [(1, 0, '', 0)]
    queue.extend((1, 1, token, 0) for token in tokens if token not in produced)
    heapq.heapify(queue)
    values = {}
    seen_unknown = False
    while queue:
        value, kind, payload, index = heapq.heappop(queue)
        if kind == 2:
            ri, ci = payload, index
            if ci in settled[ri]:
                continue
            settled[ri].add(ci)
            totals[ri] = _sat(totals[ri] + value)
            left[ri] -= 1
            if not left[ri] and routes[ri].output not in values:
                heapq.heappush(queue, (totals[ri], 1, routes[ri].output, 0))
            continue
        if kind == 0:
            if seen_unknown:
                continue
            seen_unknown = True
            token = UNKNOWN
        else:
            token = payload
            if token in values:
                continue
            values[token] = value
        for ri, ci, qty in reverse.get(token, ()):
            if ci not in settled[ri]:
                heapq.heappush(queue, (_sat(value * qty), 2, ri, ci))
    return {token: value for token, value in values.items() if token in produced}


def _cycle_flags(routes):
    """Potential SCCs, including alternatives not selected by shortest route."""
    graph, reverse = defaultdict(set), defaultdict(set)
    for route in routes:
        for cell in route.cells:
            for opt in cell:
                if opt.token is not None:
                    graph[route.output].add(opt.token)
                    reverse[opt.token].add(route.output)
    nodes = set(graph) | set(reverse)
    seen, order = set(), []
    for node in sorted(nodes):
        if node in seen:
            continue
        seen.add(node)
        stack = [(node, iter(graph.get(node, ())))]
        while stack:
            current, children = stack[-1]
            child = next(children, None)
            if child is None:
                order.append(current)
                stack.pop()
            elif child not in seen:
                seen.add(child)
                stack.append((child, iter(graph.get(child, ()))))
    cyclic = set()
    seen.clear()
    for node in reversed(order):
        if node in seen:
            continue
        component, pending = {node}, [node]
        seen.add(node)
        while pending:
            current = pending.pop()
            for parent in reverse.get(current, ()):
                if parent not in seen:
                    seen.add(parent)
                    component.add(parent)
                    pending.append(parent)
        if len(component) > 1 or node in graph.get(node, ()):
            cyclic.update(component)
    reachable = set(cyclic)
    pending = deque(cyclic)
    while pending:
        for parent in reverse.get(pending.popleft(), ()):
            if parent not in reachable:
                reachable.add(parent)
                pending.append(parent)
    return cyclic, reachable


def _select_routes(compiler, depths, roles_by_token):
    # Evaluate verified lower-depth children only, preventing a cycle from
    # reducing its own complexity. Complexity counts expanded ingredient units
    # and is deliberately not a monetary price or per-output bill of materials.
    chosen = {}
    for token in sorted(depths, key=lambda x: (depths[x], x)):
        level = depths[token]
        if level == 0:
            continue
        candidates = []
        for ri in compiler.produced[token]:
            route = compiler.routes[ri]
            options, unknown_slots, complexity, total, unknown_leaves = [], 0, 0, 0, 0
            unresolved = False
            for cell in route.cells:
                viable = []
                for opt in cell:
                    child = opt.token
                    if child is not None and (child not in depths or depths[child] >= level):
                        continue
                    sub = chosen.get(child)
                    unknown = child is None or sub is None or sub['unknown_inputs']
                    child_cost = sub['min_ingredient_complexity'] if sub is not None else 1
                    leaves = sub['unknown_leaf_count'] if sub is not None else 1
                    # Prefer a concrete observed identity on exact metric ties.
                    score = (int(child is None), _sat(opt.quantity * child_cost), int(unknown),
                             opt.quantity, child or '')
                    viable.append((score, opt, unknown, child_cost, leaves))
                if not viable:
                    unresolved = True
                    break
                _, opt, unknown, child_cost, leaves = min(viable, key=lambda value: value[0])
                options.append(opt)
                total = _sat(total + opt.quantity)
                complexity = _sat(complexity + opt.quantity * child_cost)
                unknown_slots += int(bool(unknown))
                unknown_leaves = _sat(unknown_leaves + opt.quantity * leaves)
            if unresolved:
                continue
            tokens = {opt.token for opt in options if opt.token is not None}
            roles = Counter()
            for opt in options:
                if opt.token is None:
                    continue
                values = roles_by_token.get(opt.token, compiler.roles.get(opt.token, ()))
                if isinstance(values, dict):
                    values = values.get('roles', ())
                if isinstance(values, (tuple, list, set, frozenset)):
                    roles.update({v: opt.quantity for v in values if isinstance(v, str)})
            evidence = {'depth': level, 'breadth': len(tokens), 'ingredient_slots': len(options),
                        'ingredient_quantity': total, 'known_input_roles': sorted(roles),
                        'known_input_role_counts': dict(sorted(roles.items())),
                        'input_tokens': sorted(tokens),
                        'unknown_inputs': bool(unknown_slots), 'unknown_input_slots': unknown_slots,
                        'unknown_leaf_count': unknown_leaves, 'min_ingredient_complexity': complexity,
                        'output_amount': route.amount, 'station': route.station,
                        'station_rank': STATION_RANK.get(route.station),
                        'station_label': STATION_LABEL.get(route.station),
                        'selected_recipe_id': route.uid, 'selected_source': route.source}
            # Lowest observed-depth routes are compared by concrete evidence,
            # then expanded ingredient complexity. No opaque fallback beats a
            # route with known ingredient identities merely because it is cheap.
            direct_opaque = sum(opt.token is None for opt in options)
            rank = (direct_opaque, complexity, unknown_slots, len(options),
                    STATION_RANK.get(route.station, 99), route.source, route.uid)
            candidates.append((rank, evidence))
        if candidates:
            chosen[token] = min(candidates, key=lambda v: v[0])[1]
    return chosen


def _input_costs(compiler, price_by_token):
    # A priced complete route establishes an achievable bound. An opaque
    # alternative may be cheaper, so keep its uncertainty separate.
    prices = {}
    for token, value in (price_by_token or {}).items():
        if not isinstance(value, Mapping) or value.get('status') not in ('installed','manual','derived'):
            continue
        if value.get('incomplete') or value.get('unpriced_options'):
            continue
        price = value.get('price')
        if type(price) in (float, int) and math.isfinite(price) and price >= 0:
            prices[token] = price
    costs = {}
    for output, indices in compiler.produced.items():
        candidates, unknown = [], bool(compiler.sources[output].get('server_summary_only') or
                                       compiler.sources[output].get('opaque_scripts'))
        for index in indices:
            route = compiler.routes[index]
            cost = 0.0
            viable = True
            for cell in route.cells:
                vals = []
                for opt in cell:
                    if opt.token not in prices or opt.token == output:
                        unknown = True
                        continue
                    vals.append(opt.quantity * prices[opt.token])
                if not vals:
                    viable = False
                    break
                cost += min(vals)
            if viable and math.isfinite(cost):
                candidates.append((cost / route.amount, route.source, route.uid))
        best = min(candidates) if candidates else None
        costs[output] = {
            'input_cost_per_unit': best[0] if best else None,
            'input_cost_recipe_id': best[2] if best else None,
            'input_cost_source': best[1] if best else None,
            'input_cost_has_unknown_routes': unknown or best is None,
        }
    return costs


def build_progression_graph(catalogue, recipes: Iterable, *, server_records: Iterable = (),
                            roles_by_token: Mapping | None = None,
                            price_by_token: Mapping | None = None):
    """Return one deterministic evidence record per exact catalogue token.

    `server_records` yields validated (summary, detail or None) pairs; no
    remote calls, mutation or per-item traversals. Unknown leaf depth is null
    in the public record. A finite observed path is always a lower bound.
    """
    compiler = _Compiler(catalogue)
    for recipe in recipes:
        compiler.script(recipe)
    for summary, detail in server_records:
        compiler.server(summary, detail)
    depths = _distances(compiler.routes, compiler.produced, catalogue.items)
    cyclic, reachable = _cycle_flags(compiler.routes)
    chosen = _select_routes(compiler, depths, roles_by_token or {})
    complexity = _min_complexities(compiler.routes, compiler.produced, catalogue.items)
    costs = _input_costs(compiler, price_by_token)
    result = {}
    for token in sorted(catalogue.items):
        counts = dict(sorted(compiler.sources.get(token, {}).items()))
        selected = chosen.get(token)
        opaque = counts.get('server_summary_only', 0) + counts.get('opaque_scripts', 0)
        known_routes = len(compiler.produced.get(token, ()))
        if selected is None:
            selected = {
                'depth': None, 'breadth': None, 'ingredient_slots': None,
                'ingredient_quantity': None, 'known_input_roles': [],
                'known_input_role_counts': {}, 'input_tokens': [], 'unknown_inputs': True,
                'unknown_input_slots': None, 'unknown_leaf_count': None,
                'min_ingredient_complexity': None, 'output_amount': None,
                'station': None, 'station_rank': None, 'station_label': None, 'selected_recipe_id': None,
                'selected_source': None,
            }
        result[token] = {
            **selected, 'observed_route_complexity': selected['min_ingredient_complexity'],
            'min_ingredient_complexity': complexity.get(token),
            'complexity_is_lower_bound': token in complexity,
            **costs.get(token, {'input_cost_per_unit': None, 'input_cost_recipe_id': None,
                                           'input_cost_source': None, 'input_cost_has_unknown_routes': True}),
            'depth_is_lower_bound': selected['depth'] is not None,
            'recipe_count': counts.get('indexed_scripts', 0) + counts.get('server_details', 0) + counts.get('server_summary_only', 0),
            'documented_recipe_count': known_routes, 'source_counts': counts,
            'has_opaque_recipe': bool(opaque),
            'cycle_detected': token in cyclic,
            'cycle_dependency': token in reachable,
            'coverage': ('observed_lower_bound' if selected['depth'] is not None else
                         'cyclic_or_unresolved' if known_routes else
                         'composition_unavailable' if counts else 'not_observed'),
        }
    return result


def current_server_records(context):
    """Read validated, current snapshot rows in one read-only transaction.

    No snapshot details are modified and compressed NBT is not decoded.
    Store's read-only connection enforces persistent-volume isolation.
    """
    from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore
    store = ServerRecipeSnapshotStore(context.admin_data_dir)
    with store._db() as db:
        if db is None:
            return
        query = ('SELECT r.summary,r.detail FROM records r JOIN current_snapshots c '
                 'ON c.run_id=r.run_id ORDER BY c.source,r.row_offset')
        for row in db.execute(query):
            yield json.loads(row['summary']), json.loads(row['detail']) if row['detail'] is not None else None


def build_progression_graph_for_context(context, catalogue, roles_by_token=None, price_by_token=None):
    """Context adapter; callers can cache this immutable bulk result."""
    from app.storage.server_recipe_snapshots import SnapshotStorageError
    try:
        # Build transactionally; a read error must not publish half a graph.
        return build_progression_graph(catalogue, context.storage.list_recipes(),
                                       server_records=current_server_records(context),
                                       roles_by_token=roles_by_token, price_by_token=price_by_token)
    except SnapshotStorageError:
        # Script evidence is still useful; snapshot absence is never interpreted
        # as proof of no native recipes.
        return build_progression_graph(catalogue, context.storage.list_recipes(),
                                       roles_by_token=roles_by_token, price_by_token=price_by_token)
