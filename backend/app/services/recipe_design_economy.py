"""Advisory economics of proposed recipes using curated, exact tier identities."""
from __future__ import annotations

from decimal import Decimal, InvalidOperation
from app.services.recipe_item_rules import ITEM_RAW_PATTERN


def _metas(registry, levels):
    return tuple((f'<{registry}{":" + str(meta) if meta else ""}>', label)
                 for meta, label in levels)


def _identities(registries):
    return tuple((f'<{registry}>', label) for registry, label in registries)


def _numbered(prefix, count, label):
    return _identities([(f'{prefix}{idx}', f'{label} {idx}') for idx in range(1, count + 1)])


_AE = 'appliedenergistics2:'
_STORAGE_SIZES = (1, 4, 16, 64, 256, 1024, 4096, 16384)
# Verified against HiTech PC NEI catalogue, imported minimum-price rules and
# documented progression. Special-purpose, creative, wildcard and tagged
# variants do not inherit generic rank. No prices are hardcoded.
FAMILIES = {
    'solar_panel': (
        'Солнечные панели IC2 / Advanced Solar Panels',
        (('<IC2:blockGenerator:3>', 'Солнечная панель'),)
        + _metas('AdvancedSolarPanel:BlockAdvSolarPanel', (
            (0, 'Улучшенная'), (1, 'Гибридная'), (2, 'Ультимейт гибридная'),
            (3, 'Квантовая'), (5, 'Супер квантовая')))),
    'energyadditions_solar': (
        'Энергетические солнечные панели', _numbered('energyadditions:easolartype', 10, 'Уровень')),
    'energyadditions_solar_base': (
        'Основы энергетических солнечных панелей', _numbered('energyadditions:easolarp', 6, 'Уровень')),
    'thermal_machine_frame': ('Рамки механизмов Thermal Expansion',
        _metas('ThermalExpansion:Frame', ((0, 'Основная'), (1, 'Усиленная'),
                                          (2, 'Укреплённая'), (3, 'Резонирующая')))),
    'thermal_energy_cell': ('Энергетические ячейки Thermal Expansion',
        _metas('ThermalExpansion:Cell', ((1, 'Свинцовая'), (2, 'Усиленная'),
                                         (3, 'Красная'), (4, 'Резонирующая')))),
    'thermal_tank': ('Переносные баки Thermal Expansion',
        _metas('ThermalExpansion:Tank', ((1, 'Основной'), (2, 'Усиленный'),
                                         (3, 'Укреплённый'), (4, 'Резонирующий')))),
    'thermal_strongbox': ('Сейфы Thermal Expansion',
        _metas('ThermalExpansion:Strongbox', ((1, 'Основной'), (2, 'Усиленный'),
                                              (3, 'Укреплённый'), (4, 'Резонирующий')))),
    'thermal_cache': ('Тайники Thermal Expansion',
        _metas('ThermalExpansion:Cache', ((1, 'Основной'), (2, 'Усиленный'),
                                          (3, 'Укреплённый'), (4, 'Резонирующий')))),
    'ae2_item_storage': ('МЭ предметные ячейки',
        _identities([(_AE + f'item.ItemBasicStorageCell.{n}k', f'{n}K') for n in _STORAGE_SIZES[:4]]
                    + [(_AE + f'item.ItemAdvancedStorageCell.{n}k', f'{n}K') for n in _STORAGE_SIZES[4:]])),
    'ae2_storage_component': ('МЭ компоненты хранения',
        _metas(_AE + 'item.ItemMultiMaterial',
               zip((35, 36, 37, 38, 57, 58, 59, 60), (f'{n}K' for n in _STORAGE_SIZES)))),
    'ae2_crafting_storage': ('МЭ хранилища создания',
        _metas(_AE + 'tile.BlockCraftingStorage', enumerate(f'{n}K' for n in _STORAGE_SIZES[:4]))
        + _metas(_AE + 'tile.BlockAdvancedCraftingStorage', enumerate(f'{n}K' for n in _STORAGE_SIZES[4:]))),
    'draconic_core': ('Ядра драконического развития',
        _identities([('DraconicEvolution:draconicCore', 'Дракон'),
                     ('DraconicEvolution:wyvernCore', 'Виверна'),
                     ('DraconicEvolution:awakenedCore', 'Пробуждённое'),
                     ('DraconicEvolution:chaoticCore', 'Хаос')])),
    'draconic_energy_core': ('Энергетические ядра Draconic Evolution',
        _metas('DraconicEvolution:draconiumEnergyCore', ((0, 'Виверна'), (1, 'Дракон')))),
    'ic2_transformer': ('Трансформаторы IC2',
        _metas('IC2:blockElectric', ((3, 'НН'), (4, 'СН'), (5, 'ВН'), (6, 'СВН')))),
    'ic2_energy_storage': ('Энергохранилища IC2',
        _metas('IC2:blockElectric', ((0, 'Энергохранилище'), (7, 'МЭХ'), (1, 'МФЭ'), (2, 'МФСУ')))),
    'enderio_capacitor_bank': ('Блоки конденсаторов Ender IO',
        _metas('EnderIO:blockCapBank', ((1, 'Основной'), (2, 'Обычный'), (3, 'Вибрирующий')))),
    'enderio_machine_capacitor': ('Конденсаторы механизмов Ender IO',
        _metas('EnderIO:itemBasicCapacitor', ((0, 'Основной'), (1, 'Двухслойный'), (2, 'Восьмислойный')))
        + _identities([('cubixenderio:iridium_capacitor', 'Иридиевый'),
                       ('cubixenderio:quant_capacitor', 'Квантовый'),
                       ('cubixenderio:absolute_capacitor', 'Абсолютный')])),
    'cubixenderio_item_conduit': ('Предметные трубы Cubix Ender IO',
        _identities([('cubixenderio:ender_item_conduit', 'Края'),
                     ('cubixenderio:iridium_item_conduit', 'Иридиевая')])),
    'cubixenderio_fluid_conduit': ('Жидкостные трубы Cubix Ender IO',
        _identities([('cubixenderio:iridium_liquid_conduit', 'Иридиевая'),
                     ('cubixenderio:quant_liquid_conduit', 'Квантовая')])),
    'cubixenderio_power_conduit': ('Энергетические трубы Cubix Ender IO',
        _identities([('cubixenderio:iridium_power_conduit', 'Иридиевая'),
                     ('cubixenderio:quant_power_conduit', 'Квантовая')])),
}

RULES = (
    'Сравнивай полную стоимость ингредиентов на один выход, а не на весь рецепт.',
    'Минимальная установленная цена предмета — экономический ориентир, не рыночная цена и не себестоимость.',
    'Незавершённый расчёт отображается как известная сумма + X; неизвестные компоненты никогда не стоят ноль.',
    'Не допускай удешевления высокого тира ниже подтверждённых минимумов предыдущих тиров; проверяй сами цены на инверсию.',
    'Стоимость выше минимума следующего тира — повод для проверки, а не автоматический запрет (типы, требования, редкость различаются).',
    'Сравнивай только явно подтверждённые семейства, точные ID и метаданные; цвет, название и стоимость не доказывают принадлежность к тиру.',
    'Не подменяй отсутствующую цену соседним тиром и не изменяй серверные цены автоматически.',
)

_MEMBER_INDEX = {raw: (family, index) for family, (_, levels) in FAMILIES.items()
                 for index, (raw, _) in enumerate(levels)}


def economy_rules():
    """Fresh, concise JSON-serializable rule catalog; ranks are ordered low to high."""
    return {'version': 1, 'advisory': True, 'rules': list(RULES),
            'families': [{'id': key, 'name': name, 'members': [
                {'raw': raw, 'label': label, 'rank': i + 1}
                for i, (raw, label) in enumerate(levels)]}
                for key, (name, levels) in FAMILIES.items()]}


def _identity(raw):
    if not isinstance(raw, str):
        return None
    match = ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not match:
        return None
    registry, meta, nbt, count = match.groups()
    if (registry.startswith('ore:') or nbt is not None or (meta is not None and not meta.isdigit())
            or meta == '32767' or count not in (None, '1')):
        return None
    n = int(meta or 0)
    return f'<{registry}{":" + str(n) if n else ""}>'


def _decimal(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        value = Decimal(str(value))
    except (ValueError, InvalidOperation):
        return None
    return value if value.is_finite() and value >= 0 else None


def _floor(raw, price_lookup):
    try:
        match = price_lookup.match(raw)
    except (ValueError, TypeError, AttributeError):
        match = {'status': 'unknown', 'reason': 'Unsupported item identity'}
    value = _decimal(match.get('unit_price')) if match.get('status') == 'exact' else None
    if value is None:
        return {'raw': raw, 'price': None, 'status': match.get('status', 'unknown'),
                'reason': match.get('reason') or 'No unambiguous exact configured minimum'}
    return {'raw': raw, 'price': float(value), 'status': 'configured_minimum'}


def _display(value, partial):
    if value is None:
        return 'X'
    number = format(value.normalize(), 'f')
    return f'{number} + X' if partial else number


def review_economy(output_raw: str, output_amount: int, cost: dict, price_lookup):
    """Assess one proposed recipe without changing it or pricing data.

    cost is the dict returned by PriceLookup.recipe_cost.
    price_lookup must refer to the current effective price snapshot
    (including any manual overrides); derived prices are input estimates only.
    All warnings compare per output item, not aggregate quantities.
    """
    if isinstance(output_amount, bool) or not isinstance(output_amount, int) or output_amount < 1:
        raise ValueError('output_amount must be a positive integer')
    if not isinstance(cost, dict):
        raise ValueError('cost must be recipe_cost result')

    warnings = []
    def warn(code, severity, message, **extra):
        warnings.append({'code': code, 'severity': severity, 'message': message, **extra})

    exact_input_min = _decimal(cost.get('input_min'))
    exact_input_max = _decimal(cost.get('input_max'))
    complete = bool(cost.get('complete') is True and exact_input_min is not None
                    and exact_input_max is not None and exact_input_min <= exact_input_max)
    known_input = exact_input_min if complete else _decimal(cost.get('known_cells_subtotal_min'))
    unit_cost = exact_input_min / output_amount if complete else None
    unit_max = exact_input_max / output_amount if complete else None
    known_unit = known_input / output_amount if known_input is not None else None
    target = _floor(output_raw, price_lookup)
    target_price = _decimal(target['price'])
    if not complete:
        warn('partial_cost', 'advisory', 'Оценка неполная: неизвестные компоненты обозначены + X.')
    if target_price is None:
        warn('unknown_output_floor', 'advisory', 'Не подтверждён установленный минимум выходного предмета.')
    elif complete and unit_cost < target_price:
        warn('below_output_floor', 'warning',
             'Минимальная стоимость ингредиентов на единицу ниже установленного минимума выхода.',
             threshold=float(target_price))
    elif not complete and known_unit is not None and known_unit < target_price:
        warn('output_floor_unverified', 'advisory',
             'Известная часть ниже минимума выхода, итог с неизвестными ингредиентами ещё не определён.',
             threshold=float(target_price))

    family = _MEMBER_INDEX.get(_identity(output_raw))
    family_id, rank, previous_peer, next_peer, peers = None, None, None, None, []
    if family:
        family_id, pos = family
        rank = pos + 1
        _, members = FAMILIES[family_id]
        for i, (raw, label) in enumerate(members):
            row = _floor(raw, price_lookup)
            peers.append({**row, 'rank': i + 1, 'label': label})
        lower = [r for r in peers[:pos] if r['price'] is not None]
        higher = [r for r in peers[pos + 1:] if r['price'] is not None]
        previous_peer = lower[-1] if lower else None
        next_peer = higher[0] if higher else None
        priced = [r for r in peers if r['price'] is not None]
        for a, b in zip(priced, priced[1:]):
            if a['price'] > b['price']:
                warn('configured_tier_inversion', 'warning',
                     'Установленные минимумы семейства инвертированы; проверь цены соседних известных уровней отдельно.',
                     lower_raw=a['raw'], higher_raw=b['raw'], lower_price=a['price'], higher_price=b['price'])
        if lower:
            lower_bound = max(lower, key=lambda row: row['price'])
            threshold = _decimal(lower_bound['price'])
            if complete and unit_cost < threshold:
                warn('below_lower_tier_floor', 'warning',
                     'Минимальная стоимость на единицу ниже подтверждённого минимума более низкого тира.',
                     peer_raw=lower_bound['raw'], threshold=lower_bound['price'])
            elif not complete and known_unit is not None and known_unit < threshold:
                warn('lower_tier_comparison_unverified', 'advisory',
                     'Известная часть ниже минимума более низкого тира; окончательный вывод невозможен.',
                     peer_raw=lower_bound['raw'], threshold=lower_bound['price'])
        if next_peer:
            threshold = _decimal(next_peer['price'])
            if (complete and unit_max > threshold) or (not complete and known_unit is not None and known_unit > threshold):
                warn('above_next_tier_floor', 'advisory',
                     'Стоимость одного из рассчитанных вариантов или известная часть превышает минимум следующего тира; проверь экономический смысл.',
                     peer_raw=next_peer['raw'], threshold=next_peer['price'])

    return {'version': 1, 'advisory': True, 'currency': 'куб', 'family': family_id, 'rank': rank,
            'output_floor': target, 'previous_peer': previous_peer, 'next_peer': next_peer,
            'peer_floors': peers, 'complete': complete, 'output_amount': output_amount,
            'unit_cost': float(unit_cost) if unit_cost is not None else None,
            'unit_cost_max': float(unit_max) if unit_max is not None else None,
            'known_unit_cost': float(known_unit) if known_unit is not None else None,
            'display': _display(known_unit, not complete), 'warnings': warnings,
            'rules': list(RULES)}
