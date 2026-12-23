"""Read-only semantic design assistance for recipe authors."""
from app.services.recipe_item_rules import split_recipe_expression
from app.services.derived_recipe_prices import item_token
from app.services.recipe_design_geometry import design_templates, review_geometry
from app.services.recipe_design_economy import economy_rules, review_economy


def semantic_for(catalog, raw):
    token = item_token(raw if raw.startswith('<') else '<' + raw + '>')
    if token is None:
        return None
    try:
        key, data = catalog._find(token)
    except KeyError:
        return None
    return catalog._effective(key, data)[0]


def output_kind(semantic):
    if not semantic:
        return None
    form = semantic.get('form')
    roles = set(semantic.get('roles') or [])
    category = semantic.get('category')
    if form == 'solar_panel':
        return 'solar'
    if form == 'apiary' or ('bee_breeding' in roles and category == 'machine'):
        return 'bee_machine'
    if form == 'energy_core':
        return 'energy_core'
    if form in ('handle', 'blade'):
        return form
    if roles & {'storage', 'data_storage', 'power_storage'} or category == 'storage':
        return 'storage'
    if roles & {'machine', 'crafting_machine', 'power_generation'} or category == 'machine':
        return 'machine'
    if category in ('tool', 'weapon'):
        return 'tool'
    if category == 'decoration' or 'decorative' in roles:
        return 'decor'
    return None


def roles_for_matrix(catalog, matrix):
    """Only roles shared by all known alternatives are definitive for a cell."""
    result = {}
    unknown = []
    for row in matrix:
        for cell in row:
            if not cell or cell in result:
                continue
            alternatives = []
            for raw in split_recipe_expression(cell):
                semantic = semantic_for(catalog, raw)
                if semantic is None:
                    unknown.append(raw)
                    alternatives.append(set())
                else:
                    values = set(semantic.get('roles') or [])
                    if semantic.get('form'):
                        values.add('form:' + semantic['form'])
                    if semantic.get('category'):
                        values.add('category:' + semantic['category'])
                    alternatives.append(values)
            result[cell] = sorted(set.intersection(*alternatives)) if alternatives else []
    return result, sorted(set(unknown))


def get_design_rules(catalog, station=None, raw=None, kind=None):
    semantic = semantic_for(catalog, raw) if raw else None
    inferred = output_kind(semantic)
    result = design_templates(station, kind or inferred)
    result.update({'output_raw': raw, 'inferred_output_kind': inferred,
                   'output_semantic_known': semantic is not None,
                   'economy': economy_rules(),
                   'policy': 'draft_only'})
    return result


def review_indexed_peer_costs(storage, prices, derived, economy):
    """Compare only complete indexed recipes for the nearest priced peer per side.

    Cost of a known indexed recipe is not evidence that native recipes are absent.
    """
    peers = []
    for side, peer in (('lower', economy['previous_peer']), ('higher', economy['next_peer'])):
        if peer is None:
            continue
        token = item_token(peer['raw'])
        candidates = [r for r in storage.search_by_output(peer['raw'])
                      if item_token(r.output.raw) == token]
        complete = []
        for recipe in candidates[:30]:
            evaluation = prices.recipe_cost(recipe, derived)
            if evaluation['complete'] and recipe.output.quantity > 0:
                complete.append((evaluation['input_min'] / recipe.output.quantity, recipe.recipe_uid))
        peer_result = {'side': side, 'raw': peer['raw'], 'indexed_count': len(candidates),
                       'checked': min(len(candidates),30), 'complete_count':len(complete),
                       'known_min_unit_cost': None, 'recipe_id':None}
        if complete:
            value, recipe_id = min(complete)
            peer_result.update(known_min_unit_cost=value, recipe_id=recipe_id)
            own = economy['unit_cost']
            if own is not None and ((side == 'lower' and own < value) or (side == 'higher' and own > value)):
                economy['warnings'].append({'code':'indexed_recipe_tier_inversion','severity':'advisory',
                    'message':'Проверь прогрессию: цена кандидата нарушает порядок известных полных крафтов соседнего тира. Это не сравнение всех игровых рецептов.',
                    'peer_raw':peer['raw'],'peer_unit_cost':value,'side':side})
        peers.append(peer_result)
    economy['indexed_peer_costs'] = peers
    economy['indexed_peer_scope'] = 'Known exact indexed recipes only, at most 30 per nearest priced tier; no inference about native recipes.'
    return economy


def review_design(catalog, spec, cost, prices, storage=None, derived=None):
    semantic = semantic_for(catalog, spec.output_raw)
    kind = output_kind(semantic)
    roles, unknown = roles_for_matrix(catalog, spec.matrix)
    geometry = review_geometry(spec.recipe_type, spec.matrix, roles, kind)
    if spec.recipe_type == 'hypercube':
        geometry['cube_rotatable'] = spec.cube_rotatable
    economy = review_economy(spec.output_raw, spec.output_amount, cost, prices)
    if storage is not None:
        review_indexed_peer_costs(storage, prices, derived, economy)
    return {'advisory': True, 'output_raw': spec.output_raw,
            'output_kind': kind, 'unknown_semantic_ingredients': unknown,
            'geometry': geometry, 'economy': economy,
            'policy': 'draft_only'}
