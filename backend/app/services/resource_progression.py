"""Explainable seven-stage *estimates*; not game gates or price-based rarity.

Pure and bounded per item: no I/O, graph traversal, RPC, mutable cache or text
model. Graph evidence is supplied by the caller's indexed recipe projection.
"""
from __future__ import annotations

from math import isfinite
from app.services.recipe_design_economy import FAMILIES
from app.services.recipe_item_rules import ITEM_RAW_PATTERN

_LABELS = (
    ('starter', 'Starter', 'Старт'),
    ('early', 'Early', 'Ранняя игра'),
    ('early_mid', 'Early-mid', 'Раннее развитие'),
    ('mid', 'Mid', 'Мидгейм'),
    ('late_mid', 'Late-mid', 'Позднее развитие'),
    ('endgame', 'Endgame', 'Эндгейм'),
    ('ultimate', 'Ultimate', 'Финальный этап'),
)
METHOD = 'curated exact tier families + source landmarks + recipe structure + bounded economic hint; estimated, not verified unlock'

# Rank-to-stage associations explicitly curated, not computed from price or
# registry metadata order. Several adjacent ranks can belong to one stage.
_FAMILY_STAGES = {
    'solar_panel': (2, 3, 4, 5, 6, 7),
    'energyadditions_solar': (4, 4, 5, 5, 5, 6, 6, 7, 7, 7),
    'energyadditions_solar_base': (3, 3, 4, 5, 5, 6),
    'thermal_machine_frame': (2, 3, 4, 5),
    'thermal_energy_cell': (2, 3, 4, 5),
    'thermal_tank': (2, 3, 4, 5),
    'thermal_strongbox': (2, 3, 4, 5),
    'thermal_cache': (2, 3, 4, 5),
    'ae2_item_storage': (3, 3, 4, 5, 5, 6, 6, 7),
    'ae2_storage_component': (3, 3, 4, 5, 5, 6, 6, 7),
    'ae2_crafting_storage': (3, 3, 4, 5, 5, 6, 6, 7),
    'draconic_core': (4, 5, 6, 7),
    'draconic_energy_core': (5, 6),
    'ic2_transformer': (2, 3, 4, 5),
    'ic2_energy_storage': (2, 3, 4, 5),
    'enderio_capacitor_bank': (2, 3, 4),
    'enderio_machine_capacitor': (2, 3, 4, 5, 6, 7),
    'cubixenderio_item_conduit': (4, 5),
    'cubixenderio_fluid_conduit': (5, 6),
    'cubixenderio_power_conduit': (5, 6),
}
_FAMILY_SOURCES = {
    'solar_panel': ['https://www.curseforge.com/minecraft/mc-mods/advanced-solar-panels'],
    'energyadditions_solar': ['https://cubixworld.net/forum/topic/46427-gayd-po-ehnergii'],
    'draconic_core': ['https://cubixworld.net/forum/topic/37293-gayd---i-'],
    'draconic_energy_core': ['https://forums.minecraftforge.net/topic/20251-1710betadraconic-evolution/'],
    'ic2_transformer': ['https://wiki.industrial-craft.net/index.php?title=Recipes_and_Resources_(experimental)'],
    'ic2_energy_storage': ['https://wiki.industrial-craft.net/index.php?title=Recipes_and_Resources_(experimental)'],
    'enderio_capacitor_bank': ['https://github.com/GTNewHorizons/EnderIO/blob/master/ReleaseNotes.txt'],
    'enderio_machine_capacitor': ['https://cubixworld.net/spring-update-2023'],
    'cubixenderio_item_conduit': ['https://cubixworld.net/spring-update-2023'],
    'cubixenderio_fluid_conduit': ['https://cubixworld.net/spring-update-2023'],
    'cubixenderio_power_conduit': ['https://cubixworld.net/spring-update-2023'],
}
_EXACT = {raw: (st, family, i + 1, title, label)
          for family, (title, levels) in FAMILIES.items()
          if family in _FAMILY_STAGES
          for i, ((raw, label), st) in enumerate(zip(levels, _FAMILY_STAGES[family]))}

# Starter resources are exact known vanilla IDs, not every vanilla item or
# all items with a cheap price. Direct wood variant IDs use explicit metadata.
_BASIC = {}
for r in ('dirt', 'cobblestone', 'stone', 'sand', 'gravel', 'stick', 'crafting_table',
          'torch', 'wooden_pickaxe', 'wooden_axe', 'wooden_shovel', 'wooden_sword',
          'wooden_hoe', 'stone_pickaxe', 'stone_axe', 'stone_shovel', 'stone_sword',
          'stone_hoe', 'wheat_seeds', 'wheat', 'apple', 'bread', 'furnace',
          'coal_ore', 'iron_ore', 'clay_ball', 'clay', 'sapling', 'log', 'log2', 'planks'):
    _BASIC[f'<minecraft:{r}>'] = 1
for r, metas in [('log', range(4)), ('log2', range(2)), ('planks', range(6)), ('sapling', range(6))]:
    for m in metas:
        _BASIC[f'<minecraft:{r}{":" + str(m) if m else ""}>'] = 1
for r in ('iron_ingot', 'iron_pickaxe', 'iron_axe', 'iron_shovel', 'iron_sword',
          'redstone', 'gold_ingot', 'bucket', 'glass', 'chest', 'hopper'):
    _BASIC[f'<minecraft:{r}>'] = 2
for r in ('diamond', 'diamond_pickaxe', 'diamond_axe', 'diamond_shovel',
          'diamond_sword', 'obsidian', 'blaze_rod', 'quartz', 'ender_pearl'):
    _BASIC[f'<minecraft:{r}>'] = 3
for r in ('nether_star', 'beacon'):
    _BASIC[f'<minecraft:{r}>'] = 4
_BASIC['<minecraft:dragon_egg>'] = 5

# Common exact vanilla cosmetic variants with known survival acquisition.
# Do not apply to bedrock, spawn eggs, inaccessible blocks or wildcard metadata.
for registry,metas,stage in [
    ('sand',range(2),1),('dirt',range(3),1),('leaves',range(4),1),('leaves2',range(2),1),
    ('tallgrass',range(1,3),1),('red_flower',range(9),1),('yellow_flower',range(1),1),
    ('wool',range(16),2),('stained_glass',range(16),2),('stained_glass_pane',range(16),2),
    ('stained_hardened_clay',range(16),2),('carpet',range(16),2),
    ('wooden_slab',range(6),1),('stone_slab',range(8),2),('stonebrick',range(4),2),
    ('sandstone',range(3),1),
]:
    for meta in metas:
        _BASIC[f'<minecraft:{registry}{":" + str(meta) if meta else ""}>']=stage


_ROLE_STAGE = {
    'ore_processing': 2, 'smelting': 2, 'compression': 2, 'extraction': 2,
    'wood_processing': 2, 'power_transfer': 2, 'redstone_control': 2,
    'agriculture': 2, 'farming': 2, 'woodcutting': 2, 'digging': 2,
    'item_transfer': 3, 'fluid_transfer': 3, 'power_generation': 3,
    'power_storage': 3, 'resource_processing': 3, 'machine': 3,
    'crafting_machine': 3, 'machine_config': 3, 'crafting_station': 3,
    'storage': 3, 'data_storage': 3, 'measurement': 3,
    'bee_breeding': 3, 'beekeeping': 3, 'animal_farming': 3,
    'equipment_upgrade': 4, 'machine_upgrade': 4, 'resource_generation': 4,
    'enchanting': 3, 'teleportation': 4, 'wireless_transfer': 4,
    'reactor_fuel': 4, 'mob_farming': 4, 'player_upgrade': 4,
}
_FORM_STAGE = {
    'circuit': 2, 'casing': 2, 'coil': 2, 'engine': 2, 'battery': 2,
    'solar_panel': 3, 'generator': 3, 'machine': 3, 'processor': 3,
    'energy_core': 4, 'upgrade': 4, 'portal': 4,
}
# Common material/form combinations are deliberately weak. Never infer all
# ores, decorations or food to be early: a magical seed or reactor casing can
# share these broad names and forms.
_RAW_BASIC = frozenset({'wood', 'stone', 'sand', 'dirt', 'clay', 'plant', 'coal'})
_BUILD_BASIC = _RAW_BASIC | frozenset({'glass', 'wool', 'cloth', 'paper', 'leather', 'brick', 'ceramic', 'ice', 'snow', 'sandstone'})
_METAL_BASIC = frozenset({'iron', 'copper', 'tin', 'lead', 'silver', 'nickel', 'aluminium', 'gold', 'zinc', 'osmium'})
_ALLOY_BASIC = frozenset({'steel', 'bronze', 'electrum', 'invar', 'constantan', 'brass'})
_BUILD_FORMS = frozenset({'block', 'slab', 'brick', 'stairs', 'fence', 'gate', 'door', 'pane', 'wall',
                          'roof', 'pillar', 'tile', 'microblock', 'carpet', 'furniture', 'decorative_block',
                          'sign', 'trapdoor', 'cover', 'shelf'})
_INGREDIENT_FORMS = frozenset({'ore', 'ingot', 'dust', 'powder', 'nugget', 'sheet'})
_INDUSTRIAL_FORMS = frozenset({'plate', 'gear', 'rod', 'wire', 'cable', 'foil', 'coil', 'bolt', 'screw',
                               'spring', 'fitting', 'machine_part'})
_BASIC_EQUIPMENT_FORMS = frozenset({'pickaxe', 'axe', 'shovel', 'hoe', 'sword', 'helmet', 'chestplate',
                                   'leggings', 'boots', 'shield', 'tool_component', 'tool_head', 'blade', 'guard',
                                   'binding', 'bow_limb', 'handle', 'armor_piece', 'ammo_part'})
_PLANT_FORMS = frozenset({'sapling', 'seed', 'flower', 'leaves', 'crop', 'fruit', 'root', 'moss', 'fungus',
                          'log', 'plank', 'plant'})
_MUNDANE_FOOD_DOMAINS = frozenset({'vanilla', 'agriculture', 'exploration'})
_ADVANCED_ROLE = frozenset({'power_generation', 'power_storage', 'machine', 'data_storage', 'magic_component',
                             'resource_generation', 'equipment_upgrade', 'machine_upgrade', 'upgrade',
                             'player_upgrade', 'reactor_fuel', 'wireless_transfer', 'crypto_mining'})
# These declared materials are only usable as clues for advanced components
# if a source documents the material/role: lexical names do not prove tiers.
_SPECIAL_MATERIALS = frozenset({'iridium', 'titanium', 'tungsten', 'cobalt', 'ardite', 'manyullyn', 'draconium'})
_SOURCE_STAGE = {'progression:starter': 1, 'progression:early_game': 2,
                 'progression:early_mid_game': 3, 'progression:mid_game': 4,
                 'progression:late_game': 6, 'progression:endgame': 6,
                 'progression:ultimate': 7}


def stages():
    """Fresh labels ordered by stage; unknown is represented by stage=None."""
    return [{'stage': idx, 'id': ident, 'label': ru, 'label_ru': ru, 'label_en': en}
            for idx, (ident, en, ru) in enumerate(_LABELS, 1)]


def _numeric(value):
    if isinstance(value, bool):
        return None
    try:
        n = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return n if isfinite(n) and n >= 0 else None


def _stage(value):
    n = _numeric(value)
    return int(n) if n is not None and n == int(n) and 1 <= n <= 7 else None


def _count(v):
    if isinstance(v, (list, tuple, set, dict)):
        return len(v)
    return _numeric(v) or 0


def _identity(info):
    raw = info.get('raw')
    if not isinstance(raw, str):
        return None
    m = ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not m:
        return None
    registry, meta, nbt, count = m.groups()
    if nbt is not None or (meta is not None and not meta.isdigit()) or meta == '32767' or count not in (None, '1'):
        return None
    return f'<{registry}{":" + str(int(meta)) if meta and int(meta) else ""}>'


def _price_stage(value):
    # Broad economic bands are heuristic for this pack, not probabilities,
    # availability, a game rule, or a claim that high price means late access.
    for i, threshold in enumerate((.15, 1, 5, 25, 150, 1000), 1):
        if value <= threshold:
            return i
    return 7


def _depth_stage(depth):
    # A shallow recipe graph is especially weak evidence for a complex item
    # because unregistered recipes may be missing.
    return min(7, 1 + int(depth))


def _common_combination(semantic, info, roles, research):
    material = semantic.get('material')
    form = semantic.get('form')
    category = semantic.get('category')
    if not isinstance(material, str):
        material = None
    if not isinstance(form, str):
        return None
    mod_profile = info.get('mod_profile') or {}
    domain = mod_profile.get('domain') if isinstance(mod_profile, dict) else None
    mod = info.get('mod', '')
    # Avoid magical crop and special-effect food guesses without documented
    # identity. A role-only crop signal for these remains explicitly weak.
    mundane_domain = domain in _MUNDANE_FOOD_DOMAINS and str(mod).casefold() not in {
        'magicalcrops', 'cubix_crops', 'botania', 'thaumcraft'}
    docs = research.get('sources') or []
    tags = research.get('tags') or []
    advanced = bool(roles & _ADVANCED_ROLE)
    if material in _RAW_BASIC and form in ('log', 'plank', 'soil', 'ore') and not advanced:
        return (1, 'Обычный базовый материал и простая форма ресурса.', .9)
    if form in _PLANT_FORMS and not advanced and mundane_domain and (
            material in {'plant','wood'} or roles & {'plant_growth','plant_resource','agriculture','wood_resource'}):
        return (1, 'Обычное растительное сырьё или посадочный материал.', .8)
    if form in ('food', 'fruit', 'drink', 'treat') and category == 'food' and 'food' in roles and mundane_domain and not advanced:
        return (2, 'Обычный пищевой продукт; доступность оценивается по типу, не по цене.', .8)
    if form in _BUILD_FORMS and material in _BUILD_BASIC and not advanced and (
            category in ('building','decoration','block') or roles & {'building_material','decorative','decoration'}):
        return (1 if material in _RAW_BASIC and form == 'block' else 2,
                'Строительная или декоративная форма из обычного материала.', .9)
    if form in _BUILD_FORMS and material in {'quartz','obsidian'} and not advanced and (
            category in ('building','decoration','block') or roles & {'building_material','decorative','decoration'}):
        return (3, 'Декоративная форма из материала, обычно получаемого позднее базовых блоков.', .8)
    if 'bee_product' in roles and material in {'honey','wax'} and not advanced:
        return (3, 'Обычный продукт пчеловодства, а не указание на генетический тир.', .8)
    if form in _INGREDIENT_FORMS and material in _METAL_BASIC and not advanced:
        return (2, 'Обычный металл в исходной или переработанной форме.', .9)
    if form in _INGREDIENT_FORMS and material in _ALLOY_BASIC and not advanced:
        return (3, 'Обычный технический сплав в материальной форме.', .9)
    if form in _INDUSTRIAL_FORMS and material in _METAL_BASIC | _ALLOY_BASIC and (
            category in ('component','material','technology') or roles & {'crafting_component','crafting_material','machine_component','power_transfer'}):
        return (3, 'Промышленная деталь из обычного металла или сплава.', .9)
    if form in _BASIC_EQUIPMENT_FORMS and not advanced and (
            category in ('tool','weapon','armor','component') or roles & {'tool','weapon','armor','tool_component'}):
        if material in ('wood','stone'):
            return (1, 'Обычный инструмент или его часть из дерева или камня.', .9)
        if material in _METAL_BASIC | _ALLOY_BASIC:
            return (2 if material in _METAL_BASIC else 3, 'Инструмент или его часть из обычного металла.', .8)
    if (material in _SPECIAL_MATERIALS and form in _INGREDIENT_FORMS | _INDUSTRIAL_FORMS
            and docs and 'material:'+material in tags and
            any('role:'+r in tags for r in roles & {'crafting_component','crafting_material','machine_component'})):
        return (4, 'Документированный специализированный материал или компонент; этап приблизителен.', 1.2)
    return None


def estimate_stage(semantic, info, price, graph_evidence, tier_hint=None):
    """Estimate a stage from independent signals, expose conflicting evidence.

    Inputs are ordinary mappings. price is ResourceCatalog._price (price per
    item, status installed/manual/derived/derived_partial/unknown).
    graph_evidence is bounded per-item evidence including depth, breadth,
    ingredient_quantity, recipe_count/source_counts, unknown_inputs, cycle
    and depth_is_lower_bound. Counts/width/quantity do not imply progression.
    Optional mod_landmark(stage_min,stage_max,confidence,reason,sources)
    belongs in graph_evidence. tier_hint is a caller-provided equivalent
    structured hint (not an override and not itself proof).
    """
    semantic = semantic if isinstance(semantic, dict) else {}
    info = info if isinstance(info, dict) else {}
    price = price if isinstance(price, dict) else {}
    graph = graph_evidence if isinstance(graph_evidence, dict) else {}
    evidence, limitations = [], []
    signals = []
    anchor = None
    anchor_interval = None
    documented_band = None

    def add(source, st, reason, weight=0, confidence='low', **details):
        entry = {'source': source, 'stage': st, 'reason': reason,
                 'weight': weight, 'confidence': confidence, **details}
        evidence.append(entry)
        if st is not None and weight > 0:
            signals.append((source, st, weight))

    identity = _identity(info)
    known = _EXACT.get(identity)
    if known:
        st, family, rank, title, label = known
        anchor = st
        add('curated_tier_family', st, f'Подтверждённое семейство: {title}, уровень {rank} ({label}).',
            6, 'high', family=family, rank=rank, raw=identity,
            scope='curated HiTech 1.7.10 catalogue tier progression',
            sources=list(_FAMILY_SOURCES.get(family, [])))
    elif identity in _BASIC:
        anchor = _BASIC[identity]
        add('curated_vanilla_progression', anchor,
            'Известная типовая последовательность базовых ресурсов и инструментов Minecraft.',
            5, 'high', raw=identity)

    research = semantic.get('research') if isinstance(semantic.get('research'), dict) else {}
    research_sources = research.get('sources') if isinstance(research.get('sources'), list) else []
    # Only a progression tag actually supplied by research, not a generic
    # role or a name containing "super"/"ultra", can anchor late progression.
    researched_stages = [_SOURCE_STAGE[tag] for tag in (research.get('tags') or [])
                         if isinstance(tag, str) and tag in _SOURCE_STAGE]
    if researched_stages and research_sources:
        rs = max(researched_stages)
        add('source_progression', rs, 'Проверенная документация явно указывает этап развития.',
            4, 'medium', sources=research_sources[:8], scope=research.get('scope'))
    else:
        rs = None

    for source, hint in [('mod_landmark', graph.get('mod_landmark')), ('tier_hint', tier_hint)]:
        if not isinstance(hint, dict):
            continue
        lo = _stage(hint.get('stage_min', hint.get('stage')))
        hi = _stage(hint.get('stage_max', hint.get('stage')))
        if lo is None or hi is None or lo > hi:
            continue
        conf = hint.get('confidence')
        sources = hint.get('sources')
        has_source = isinstance(sources, (list, tuple)) and bool(sources)
        st = (lo + hi + 1) // 2
        weight = 3 if has_source and conf == 'high' else 2 if has_source and conf == 'medium' else 1
        add(source, st, str(hint.get('reason') or 'Ориентир места предмета в цепочке мода.'),
            weight, conf if has_source and conf in ('medium', 'high') else 'low',
            stage_min=lo, stage_max=hi, sources=list(sources)[:8] if has_source else [], scope=hint.get('scope'))
        if has_source and documented_band is None:
            documented_band=(lo,hi)
        if has_source and conf == 'high' and hi - lo <= 2:
            anchor_interval = (lo, hi) if anchor_interval is None else anchor_interval

    role_values = semantic.get('roles') or []
    roles = set(v for v in role_values if isinstance(v, str))
    form = semantic.get('form')
    relevant_roles = sorted(role for role in roles if role in _ROLE_STAGE)
    role_stages = [_ROLE_STAGE[r] for r in relevant_roles]
    if isinstance(form, str) and form in _FORM_STAGE:
        role_stages.append(_FORM_STAGE[form])
    documented_function = bool(research_sources) and any(
        tag in (research.get('tags') or []) for tag in
        ['role:' + r for r in relevant_roles] + (['form:' + form] if isinstance(form, str) else []))
    if role_stages:
        # Form/function are not tiers. A common machine can be endgame, and
        # a late component can be cheap; this weak baseline is corroboration.
        s = max(role_stages)
        add('semantic_function', s, 'Оценка по функции и форме, а не по стоимости.',
            1.5 if documented_function else 1, 'low', roles=relevant_roles, form=form,
            category=semantic.get('category'), source_documented=documented_function,
            sources=list(research_sources[:8]) if documented_function else [])
    elif semantic.get('category') in ('machine', 'technology', 'storage'):
        add('semantic_category', 3, 'Широкая техническая категория не задаёт точный уровень.',
            .65, 'low', category=semantic.get('category'))
    elif semantic.get('form') in ('ingot', 'dust', 'ore', 'nugget', 'crystal', 'gem', 'plate', 'block'):
        add('semantic_material', None, 'Форма материала не доказывает стадию доступа.', form=form)

    combination = _common_combination(semantic, info, roles, research)
    if combination:
        st, reason, weight = combination
        add('semantic_material_form', st, reason, weight, 'low',
            material=semantic.get('material'), form=form, category=semantic.get('category'))

    mod_profile = info.get('mod_profile') if isinstance(info.get('mod_profile'), dict) else {}
    if mod_profile:
        add('mod_context', None, 'Семейство мода описывает контекст, но само по себе не задаёт этап.',
            domain=mod_profile.get('domain'), family=mod_profile.get('family'), relation=mod_profile.get('relation'))

    depth = _numeric(graph.get('depth', graph.get('graph_depth')))
    cycle = bool(graph.get('cycle_detected'))
    unknown_inputs = _count(graph.get('unknown_inputs'))
    lower_bound = bool(graph.get('depth_is_lower_bound')) or bool(unknown_inputs)
    recipe_count = _count(graph.get('recipe_count', graph.get('produced_count')))
    if cycle:
        limitations.append('Цикл рецептов обнаружен; глубина не используется для классификации.')
    elif depth is not None and (depth > 0 or recipe_count > 0):
        st = _depth_stage(depth)
        # With incomplete graph, depth <= 1 is uninformative. Nontrivial
        # lower-bound depth may corroborate (not cap) a late stage.
        weight = 2.5 if not lower_bound else 1.5 if depth >= 2 else 0
        add('recipe_depth', st,
            'Наблюдаемая глубина цепочки рецептов; не доказательство полного дерева доступа.',
            weight, 'medium' if weight == 2.5 else 'low', depth=depth, lower_bound=lower_bound)
    if lower_bound:
        limitations.append('Граф рецептов неполный: глубина и сложность могут быть нижними оценками.')
    prereq = _stage(graph.get('max_input_stage'))
    if prereq is not None and not cycle:
        add('recipe_prerequisite', prereq,
            'Предоставленная оценка стадии обязательных входных компонентов.',
            2 if not lower_bound else 1, 'medium' if not lower_bound else 'low')

    breadth = _numeric(graph.get('breadth'))
    quantity = _numeric(graph.get('ingredient_quantity'))
    complexity = graph.get('min_ingredient_complexity')
    if breadth is not None or quantity is not None or recipe_count:
        add('recipe_structure', None,
            'Число рецептов, разных ингредиентов и их количество — контекст, не самостоятельный уровень.',
            breadth=breadth, ingredient_quantity=quantity, recipe_count=recipe_count,
            source_counts=graph.get('source_counts'), unknown_inputs=unknown_inputs,
            min_ingredient_complexity=complexity)

    unit = _numeric(price.get('price', price.get('unit_price')))
    pstatus = price.get('status', 'unknown')
    pstage = None
    if unit is not None and unit >= 999999 and pstatus in ('installed', 'manual', 'exact', 'configured_minimum', 'derived'):
        add('unit_price_high', None, 'Запредельно высокая минимальная цена может быть ограничительной или служебной; не используется для оценки этапа.',
            unit_price=unit, price_status=pstatus)
        limitations.append('Высокая цена может быть служебным ограничением, а не мерой стадии развития.')
    elif unit is not None and pstatus in ('installed', 'manual', 'exact', 'configured_minimum', 'derived'):
        pstage = _price_stage(unit)
        add('unit_price', pstage, 'Цена за один предмет — только слабый экономический ориентир.',
            0, 'low', unit_price=unit, price_status=pstatus)
    elif unit is not None and pstatus == 'derived_partial':
        add('unit_price_partial', None, 'Частичная расчётная цена является нижней оценкой + X.',
            unit_price=unit, price_status=pstatus)
    else:
        limitations.append('Нет достоверной цены за единицу; цена не используется как признак этапа.')

    input_cost = _numeric(graph.get('input_cost_per_unit'))
    if input_cost is not None:
        add('recipe_input_cost', None, 'Стоимость входов за единицу учитывается как экономический контекст, не как самостоятельная стадия.',
            unit_cost=input_cost, incomplete=lower_bound or graph.get('complete') is False)

    # A priced item with an observed recipe and an identified function is
    # supported by more than price alone. It still has low confidence, for
    # example an opaque registered mod recipe without its ingredient details.
    if not signals and recipe_count and not cycle and (
            semantic.get('category') or roles or form):
        fallback=pstage if pstage is not None else (
            _price_stage(input_cost) if input_cost is not None and input_cost < 999999 else None)
        if fallback is not None:
            add('observed_recipe_economy', fallback,
                'Есть наблюдаемый рецепт и экономический ориентир; без полной цепочки оценка предварительная.',
                .7, 'low', recipe_count=recipe_count, unit_cost=input_cost, unit_price=unit)
            limitations.append('Оценка по цене и наличию рецепта, без подтверждения всей прогрессии.')

    if anchor is not None:
        result = anchor
        conflict = any(abs(st - result) >= 3 for src, st, w in signals
                       if src in ('source_progression', 'recipe_depth', 'mod_landmark', 'tier_hint', 'recipe_prerequisite') and w >= 2)
        confidence = 'medium' if conflict else 'high'
        score = .75 if conflict else .9
        if conflict:
            limitations.append('Часть независимых признаков конфликтует с известным типовым уровнем; проверь реальную цепочку сервера.')
    elif signals:
        # Use the independent evidence first. An expensive, simple item must
        # not become Ultimate solely because of a configured floor. A very
        # cheap advanced prerequisite must not pull progression to Starter.
        total_weight = sum(w for _, _, w in signals)
        mean = sum(st * w for _, st, w in signals) / total_weight
        independent = round(mean)
        if anchor_interval:
            independent = min(anchor_interval[1], max(anchor_interval[0], independent))
        result = independent
        # Price only breaks a near tie between adjacent candidate stages;
        # it cannot shift a result by more than one stage, and never lowers
        # graph/prerequisite evidence.
        if pstage is not None and abs(mean - independent) >= .35:
            direction = 1 if pstage > independent else -1
            if direction == 1 and mean > independent:
                result += 1
            elif direction == -1 and mean < independent and not any(
                    src in ('recipe_depth', 'recipe_prerequisite', 'source_progression') and st >= independent
                    for src, st, w in signals):
                result -= 1
        if anchor_interval:
            result = min(anchor_interval[1], max(anchor_interval[0], result))
        # A supplied complete mandatory-prerequisite stage is a conservative
        # floor; never let a cheap output reduce it. This is still estimated.
        if prereq is not None and not cycle and not lower_bound:
            result = max(result, prereq)
        result = min(7, max(1, result))
        source_count = len({src for src, _, w in signals if w >= 1})
        has_strong = any(w >= 2.5 for _, _, w in signals)
        conflicting = max(st for _, st, _ in signals) - min(st for _, st, _ in signals) >= 3
        confidence = 'medium' if has_strong and source_count >= 2 and not conflicting else 'low'
        score = .67 if confidence == 'medium' else .4 if has_strong else .3
        if conflicting:
            limitations.append('Признаки расходятся по этапам, результат имеет низкую уверенность.')
    else:
        result, confidence, score = None, 'unknown', 0
        if pstage is not None:
            limitations.append('Одной цены недостаточно для оценки этапа развития.')
        else:
            limitations.append('Недостаточно независимых данных для оценки этапа развития.')

    display=' '.join(str(info.get(k) or '') for k in ('name','display_ru','display_en')).casefold()
    if any(v in display for v in ('creative mode','creative-only','творческий режим','режим творчества','debug item','предмет отладки','admin only','только для администраторов')):
        result,confidence,score=None,'unknown',0
        limitations.append('Явно служебный или творческий вариант: игровой этап не назначается.')
    if result is None:
        ident, en, ru = 'unknown', 'Unknown', 'Неизвестно'
    else:
        ident, en, ru = _LABELS[result - 1]
    limitations.append('Это оценка типичного развития, не проверенное условие разблокировки и не редкость предмета.')
    return {'version': 2, 'stage': result, 'stage_id': ident, 'label': ru,
            'stage_band':list(documented_band) if documented_band and result is not None else None,
            'label_ru': ru, 'label_en': en, 'confidence': confidence,
            'confidence_score': score, 'verified': False, 'estimated': result is not None,
            'reasons': [e['reason'] for e in evidence], 'evidence': evidence,
            'limitations': limitations, 'method': METHOD}
