"""Trusted adapter catalog and deterministic ZenScript export.

Visual layout can change freely; registered operation signatures and identifiers
remain authoritative. Never interpret a user-supplied template as code.
"""
from __future__ import annotations

from typing import Any

from .adapter_registry import OPERATIONS, OPERATIONS_BY_ID, REPLACE_OPERATIONS, Field, Operation
from .adapter_values import ITEM_CODE, render_value


def _slot(field: Field, x: int, y: int) -> dict[str, Any]:
    return {
        'id': field.id, 'label': field.label, 'type': field.slot_type, 'role': field.role,
        'x': x, 'y': y, 'required': field.required, 'defaultValue': None,
        'next': None, 'separator': ', ', 'options': [],
    }


def _template(operation: Operation) -> dict[str, Any]:
    roles = {'input': 0, 'parameter': 0, 'output': 0}
    slots = []
    for field in operation.fields:
        y = 55 + roles[field.role] * 85
        roles[field.role] += 1
        slots.append(_slot(field, {'input': 45, 'parameter': 275, 'output': 505}[field.role], y))
    evidence = 'Сигнатура подтверждена прежним скриптом Cubix' if operation.observed else 'Сигнатура по документации MineTweaker'
    replace_note = (' Замена по точным прежним входам доступна; отдельные версии TE могут требовать перезапуск или не поддержать удаление.'
                    if operation.id in REPLACE_OPERATIONS else ' Безопасное удаление не подтверждено.')
    return {
        'id': operation.id, 'revision': 1, 'modId': operation.mod_id, 'name': operation.name,
        'description': f'{evidence}, Minecraft 1.7.10. Текущая версия сервера не тестировалась. {operation.note}{replace_note} {operation.doc}'.strip(),
        'status': 'active', 'layout': {'width': 720, 'height': max(360, 55 + max(roles.values()) * 85)},
        'slots': slots,
        'adapter': {'kind': 'verified', 'template': operation.template, 'operationId': operation.id},
    }


def adapter_catalog() -> list[dict[str, Any]]:
    """Return fresh independent definitions suitable for storing as templates."""
    return [_template(operation) for operation in OPERATIONS]


def _operation(template: dict[str, Any]) -> Operation:
    adapter = template.get('adapter') if isinstance(template, dict) else None
    if not isinstance(adapter, dict) or adapter.get('kind') != 'verified':
        raise ValueError('Этот механизм доступен только для проектирования. Экспорт появится после проверки API.')
    op_id = adapter.get('operationId')
    op = OPERATIONS_BY_ID.get(op_id) if isinstance(op_id, str) else None
    if op is None or adapter.get('template') != op.template:
        raise ValueError('Шаблон не соответствует зарегистрированной сигнатуре. Выберите проверенный адаптер.')
    if template.get('modId') != op.mod_id:
        raise ValueError('Мод механизма не соответствует зарегистрированному адаптеру')
    slots = template.get('slots')
    if not isinstance(slots, list):
        raise ValueError('Шаблон не содержит слотов')
    by_id = {}
    for slot in slots:
        if not isinstance(slot, dict) or not isinstance(slot.get('id'), str) or slot['id'] in by_id:
            raise ValueError('Слоты имеют некорректные или повторяющиеся ID')
        by_id[slot['id']] = slot
    for field in op.fields:
        slot = by_id.get(field.id)
        if not slot or slot.get('type') != field.slot_type or slot.get('role') != field.role:
            raise ValueError(f'Отсутствует обязательный слот адаптера: {field.id}')
    from .model import validate_adapter_binding
    validate_adapter_binding(template)
    return op


def adapter_export_metadata(template: dict[str, Any]) -> dict[str, Any]:
    op = _operation(template)
    if op.format == 'xml':
        return {'format': 'xml', 'filename': 'AlloySmelterRecipes_User.xml',
                'warnings': [
                    'XML: добавьте recipeGroup в существующий config/enderio/AlloySmelterRecipes_User.xml; не перезаписывайте другие группы и не редактируйте _Core.xml.',
                    'Проверьте одинаковые рецепты на сервере и клиенте перед перезапуском. Native XML текущей сборки Cubix не тестировался.',
                ]}
    return {'format': 'zs', 'filename': op.mod_id.replace('|', '_') + '_machine.zs'}


def _arguments(op: Operation, values: dict[str, Any]) -> list[str]:
    """Validate fields; optional arguments must form a suffix."""
    if not isinstance(values, dict) or any(not isinstance(key, str) for key in values):
        raise ValueError('Некорректные значения рецепта')
    ids = {field.id for field in op.fields}
    extras = set(values) - ids
    if any(values[key] is not None for key in extras):
        raise ValueError('Есть заполненные слоты, отсутствующие в проверенном адаптере: ' + ', '.join(sorted(extras)))
    # Optional secondary and its probability are a pair. No implicit default.
    if 'chance' in ids and 'secondary' in ids and ((values.get('chance') is None) != (values.get('secondary') is None)):
        raise ValueError('Дополнительный результат и шанс должны быть указаны вместе')
    args = []
    omitted = False
    for field in op.fields:
        value = values.get(field.id)
        if value is None:
            if field.required:
                raise ValueError(f'{field.label}: обязательное значение не заполнено')
            omitted = True
            continue
        if omitted:
            raise ValueError(f'{field.label}: предыдущий необязательный аргумент не заполнен')
        args.append(render_value(field, value))
    return args


def _remove_code(op: Operation, previous: dict[str, Any]) -> str:
    reference = REPLACE_OPERATIONS.get(op.id)
    if reference is None:
        raise ValueError('Точный метод удаления для этого механизма не подтвержден.')
    # Require the complete original recipe, not only guessed removal keys.
    _arguments(op, previous)
    call, fields = reference
    args = []
    by_id = {field.id: field for field in op.fields}
    for key in fields:
        field = by_id[key]
        value = previous.get(key)
        if field.kind == 'item':
            code = value.get('code') if isinstance(value, dict) else None
            match = ITEM_CODE.fullmatch(code) if isinstance(code, str) else None
            if (not match or match[3] == '*' or match[3] is not None and int(match[3]) == 32767 or value.get('nbt')
                    or value.get('count', 1) != 1):
                raise ValueError(f'{field.label}: старый ключ удаления должен быть точным предметом, 1 шт., без wildcard и NBT.')
        args.append(render_value(field, value))
    return f'{call}({", ".join(args)});\n'


def render_machine_recipe(template: dict[str, Any], values: dict[str, Any], *,
                          mode: str = 'add', old_values: dict[str, Any] | None = None) -> str:
    """Export a reviewed addition, or keyed TE removal followed by addition.

    No game or file mutation. Replacement requires an explicitly supplied,
    complete previous recipe; no inferred wildcard or output-wide removals.
    """
    if mode not in {'add', 'replace'}:
        raise ValueError('Неизвестный режим экспорта')
    op = _operation(template)
    if op.format == 'xml':
        if mode != 'add' or old_values is not None:
            raise ValueError('Нативный XML Ender IO поддерживает только добавление; удаление не подтверждено.')
        from .native_xml import render_enderio_alloy
        return render_enderio_alloy(op, values)
    args = _arguments(op, values)
    script = f'{op.call}({", ".join(args)});\n'
    if mode == 'add':
        if old_values is not None:
            raise ValueError('Старый рецепт нужен только для замены')
        return script
    if not isinstance(old_values, dict):
        raise ValueError('Для замены нужен полный старый рецепт')
    return _remove_code(op, old_values) + script
