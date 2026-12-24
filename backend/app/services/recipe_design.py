"""Read-only semantic design assistance for recipe authors."""
from app.services.recipe_item_rules import split_recipe_expression
from app.services.derived_recipe_prices import item_token
from app.services.recipe_design_geometry import design_templates, review_geometry
from app.services.recipe_design_economy import economy_rules, review_economy
from app.services.recipe_generation_policy import generation_rules, review_generation_policy
from app.services.recipe_face_color_review import face_color_guidance, review_face_colors


def semantic_for(catalog, raw):
    token = item_token(raw if raw.startswith('<') else '<' + raw + '>')
    if token is None:
        return None
    try:
        key, data = catalog._find(token)
    except KeyError:
        return None
    semantic = catalog._effective(key, data)[0]
    # The 1.7.10 NEI numeric ID is a useful shape hint, never a proof of
    # actual block model or placeability. Keep it local to recipe design.
    entry = data[0] if isinstance(data, (tuple, list)) and data else None
    legacy_id = getattr(entry, 'legacy_id', None)
    if type(legacy_id) is int and legacy_id >= 0:
        semantic = {**semantic, 'recipe_shape_legacy_id': legacy_id}
    return semantic


def output_kind(semantic):
    if not semantic:
        return None
    form = semantic.get('form')
    roles = set(semantic.get('roles') or [])
    category = semantic.get('category')
    if category == 'armor' or form in ('armor_piece', 'helmet', 'chestplate', 'leggings', 'boots', 'shield') or 'armor' in roles:
        return 'armor'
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
    if category in ('tool', 'weapon') or form in ('tool','tool_head','tool_component'):
        return 'tool'
    if form in ('block','decorative_block') or 'placeable_block' in roles:
        return 'block'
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


_STAGE_GUIDANCE = {
    1: 'Базовые доступные ресурсы, простые формы, минимум промежуточных изделий.',
    2: 'Обычные материалы и первые механизмы, начальные источники энергии.',
    3: 'Обработка материалов, платы/компоненты, базовые сети и автоматизация.',
    4: 'Модульные машины, несколько технологических подсистем и средние тиры.',
    5: 'Улучшенная автоматизация, сложные межмодовые компоненты и поздние материалы.',
    6: 'Продвинутые машины, дорогие ядра и многоступенчатые связи; уважай подтвержденные тировые ограничения.',
    7: 'Финальные технологические цепочки, особые материалы, дорогие и осмысленные компоненты. Не повышай цену случайным заполнением.',
}

def _resource_stage(catalog, raw):
    token=item_token(raw if raw.startswith('<') else '<' + raw + '>')
    if token is None:
        return None
    try:
        key,_=catalog._find(token)
    except KeyError:
        return None
    return catalog.progression['items'].get(key)


def get_design_rules(catalog, station=None, raw=None, kind=None, stage=None):
    semantic = semantic_for(catalog, raw) if raw else None
    inferred = output_kind(semantic)
    result = design_templates(station, kind or inferred)
    output_progression=_resource_stage(catalog,raw) if raw else None
    requested=stage or (output_progression or {}).get('stage')
    result.update({'output_raw': raw, 'inferred_output_kind': inferred,
                   'output_progression':output_progression, 'target_stage':requested,
                   'stage_guidance':_STAGE_GUIDANCE.get(requested),
                   'output_semantic_known': semantic is not None,
                   'economy': economy_rules(),
                   'generation': generation_rules(semantic, kind or inferred),
                   'face_colors': face_color_guidance(catalog, raw, semantic, kind or inferred),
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


def review_progression(catalog, spec):
    output=_resource_stage(catalog, spec.output_raw)
    target=getattr(spec,'target_stage',None) or (output or {}).get('stage')
    stages_by_ingredient=[]
    warnings=[]
    seen=set()
    for row in spec.matrix:
        for cell in row:
            if not cell or cell in seen:
                continue
            seen.add(cell)
            options=[]
            for raw in split_recipe_expression(cell):
                stage=_resource_stage(catalog,raw)
                options.append({'raw':raw, 'stage':(stage or {}).get('stage'),
                                'confidence':(stage or {}).get('confidence','unknown'),
                                'stage_band':(stage or {}).get('stage_band')})
            stages_by_ingredient.append({'expression':cell,'alternatives':options})
            known=[option for option in options if option['stage'] is not None]
            if target and options and len(known)!=len(options):
                warnings.append({'code':'unknown_stage_ingredient','expression':cell,
                                 'message':'У одной или нескольких альтернатив нет достаточной информации об этапе; проверь доступность.'})
            elif target and options and len(known)==len(options) and all(option['stage']>target for option in known):
                warnings.append({'code':'higher_stage_ingredient','expression':cell,
                                 'message':'Все известные варианты этой ячейки оценены выше целевого этапа; проверь доступность.'})
            elif target and options and all((option.get('stage_band') or [0,option['stage'] or 0])[-1]>target for option in options):
                warnings.append({'code':'ingredient_stage_range_above_target','expression':cell,
                                 'message':'Типичные диапазоны всех вариантов допускают более поздний этап; доступность до целевого этапа не установлена.'})
    if target and output and output.get('stage') and output['stage']!=target:
        warnings.append({'code':'output_stage_mismatch','message':'Оценка этапа выходного предмета отличается от целевого; проверь намеренное изменение прогрессии.'})
    return {'target_stage':target, 'output':output, 'ingredients':stages_by_ingredient,
            'warnings':warnings, 'advisory':True,
            'guidance':_STAGE_GUIDANCE.get(target),
            'scope':'Estimated stages, not verified in-game unlocks; alternative and unknown data remain explicit.'}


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
    generation = review_generation_policy(spec.recipe_type, spec.matrix, semantic, kind,
                                          getattr(spec,'generation_mode','generated'),
                                          [o.model_dump() for o in getattr(spec,'functional_openings',())])
    return {'advisory': True, 'output_raw': spec.output_raw,
            'output_kind': kind, 'unknown_semantic_ingredients': unknown,
            'geometry': geometry, 'generation': generation, 'face_colors': review_face_colors(catalog, spec, semantic, kind), 'economy': economy, 'progression': review_progression(catalog,spec),
            'policy': 'draft_only'}
