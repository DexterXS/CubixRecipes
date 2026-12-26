"""Generate inert, explicitly unverified recipe draft text for custom layouts.

No evaluation, user-supplied executable scripts, removal operations, or live
writes. Custom output is a review aid, never a verified .zs export.
"""
from __future__ import annotations

import json
import re
from typing import Any

from .adapter_registry import Field, INT_MAX
from .adapter_values import render_value

_ID = r'[A-Za-z_][A-Za-z0-9_]*'
_SLOT = r'[A-Za-z0-9_.-]{1,64}'
_METHOD = r'(?:addRecipe|add[A-Z][A-Za-z0-9_]*Recipe|addShaped|addShapeless|add)'
_CALL = re.compile(
    r'[ \t]*(mods\.' + _ID + r'(?:\.' + _ID + r'){1,4}\.' + _METHOD + r')'
    r'[ \t]*\([ \t]*(\{' + _SLOT + r'\}(?:[ \t]*,[ \t]*\{' + _SLOT
    + r'\})*)[ \t]*\)[ \t]*;[ \t]*\Z'
)
_PLACEHOLDER = re.compile(r'\{(' + _SLOT + r')\}')


def _value(slot: dict[str, Any], value: Any) -> str:
    label = slot['label']
    role = slot['role']
    kind = slot['type']
    if kind in {'item', 'fluid'}:
        return render_value(Field(slot['id'], label, kind, role), value)
    if kind == 'number':
        if type(value) not in {int, float}:
            raise ValueError(f'{label}: ожидается число')
        numeric_kind = 'int' if type(value) is int else 'float'
        return render_value(Field(slot['id'], label, numeric_kind, role,
                                  minimum=-INT_MAX, maximum=INT_MAX), value)
    if kind in {'text', 'research', 'select'}:
        if not isinstance(value, str) or len(value) > 4096:
            raise ValueError(f'{label}: недопустимое текстовое значение')
        return json.dumps(value, ensure_ascii=False)
    if kind == 'list':
        if not isinstance(value, list) or not 1 <= len(value) <= 64:
            raise ValueError(f'{label}: укажите допустимый список')
        parts = []
        for element in value:
            if isinstance(element, dict) and element.get('type') in {'item', 'fluid'}:
                child_kind = element['type']
            elif isinstance(element, str):
                child_kind = 'text'
            elif type(element) in {int, float}:
                child_kind = 'number'
            else:
                raise ValueError(f'{label}: неподдерживаемый тип элемента списка')
            parts.append(_value({**slot, 'type': child_kind}, element))
        return '[' + ', '.join(parts) + ']'
    raise ValueError(f'{label}: этот тип слота не поддерживается в черновом коде')


def render_custom_draft(template: dict[str, Any], values: dict[str, Any]) -> str:
    """Render one declarative namespaced recipe call from typed placeholders."""
    adapter = template.get('adapter') if isinstance(template, dict) else None
    if not isinstance(adapter, dict) or adapter.get('kind') != 'custom':
        raise ValueError('Черновой код доступен только для собственного механизма.')
    source = adapter.get('template')
    match = _CALL.fullmatch(source) if isinstance(source, str) and len(source) <= 4096 else None
    if not match:
        raise ValueError('Разрешен только один вызов mods.Мод.Класс.addRecipe({слот1}, {слот2}); без другого кода.')
    placeholders = _PLACEHOLDER.findall(match[2])
    slots = template.get('slots')
    if not isinstance(slots, list) or not isinstance(values, dict):
        raise ValueError('Нет корректных слотов/значений')
    by_id = {}
    for slot in slots:
        if not isinstance(slot, dict) or not isinstance(slot.get('id'), str) or slot['id'] in by_id:
            raise ValueError('Некорректные или повторяющиеся ID слотов')
        by_id[slot['id']] = slot
    invalid = set(placeholders) - set(by_id)
    if invalid:
        raise ValueError('Не найдены слоты: ' + ', '.join(sorted(invalid)))
    for slot in slots:
        if slot.get('required') and slot['id'] not in placeholders:
            raise ValueError(f'Обязательный слот не привязан к аргументу: {slot["id"]}')
    extras = set(values) - set(placeholders)
    if any(values[k] is not None for k in extras):
        raise ValueError('Заполненные значения не привязаны к аргументам шаблона.')
    args = []
    for key in placeholders:
        slot = by_id[key]
        if slot.get('role') == 'display' or slot.get('type') == 'group':
            raise ValueError('Декоративный слот не может быть аргументом')
        value = values.get(key)
        if value is None:
            raise ValueError(f'Аргумент не заполнен: {key}')
        args.append(_value(slot, value))
    return '// ЧЕРНОВИК: сигнатура не проверена. Не устанавливать на сервер без проверки.\n' + f'{match[1]}({", ".join(args)});\n'
