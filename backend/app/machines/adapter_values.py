"""Strict, non-executing value serializer for reviewed machine operations."""
from __future__ import annotations

import json
import math
import re
from typing import Any

from app.services.recipe_item_rules import MUTABLE_ENERGY_KEYS, normalize_recipe_script_item

from .adapter_registry import Field, INT_MAX

ITEM_CODE = re.compile(r'([A-Za-z0-9_|.\-]+):([A-Za-z0-9_./\-]+)(?::([0-9]+|\*))?\Z')
FLUID_CODE = re.compile(r'[A-Za-z0-9_.\-]+(?:[ :/][A-Za-z0-9_.\-]+)*\Z')
NBT_TOKEN = re.compile(
    r'\s*(?:(?P<string>"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*")'
    r'|(?P<number>[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?[bBsSlLfFdD]?)(?![A-Za-z0-9_])'
    r'|(?P<ident>[A-Za-z_][A-Za-z0-9_./\-]*)|(?P<punc>[{}\[\],:]))'
)


class _SafeTag:
    """Parse only literal compound/list data, with no executable expressions.

    Preserve literal token types, but remove live energy at any map depth.
    The existing common script normalizer is then applied as a second check.
    """
    def __init__(self, source: str):
        if not isinstance(source, str) or not source or len(source) > 16000:
            raise ValueError('Некорректный или слишком длинный NBT')
        self.source = source.strip()
        self.tokens: list[tuple[str, str]] = []
        self.i = 0
        self.removed_energy = False
        pos = 0
        while pos < len(self.source):
            match = NBT_TOKEN.match(self.source, pos)
            if not match:
                raise ValueError('NBT должен содержать только литеральные данные')
            kind = match.lastgroup
            assert kind is not None
            self.tokens.append((kind, match.group(kind)))
            pos = match.end()
            if len(self.tokens) > 4096:
                raise ValueError('Слишком много NBT-элементов')

    def peek(self) -> str:
        return self.tokens[self.i][1] if self.i < len(self.tokens) else ''

    def pop(self) -> tuple[str, str]:
        if self.i >= len(self.tokens):
            raise ValueError('Неполный NBT')
        result = self.tokens[self.i]
        self.i += 1
        return result

    def expect(self, token: str) -> None:
        if self.pop()[1] != token:
            raise ValueError('Некорректная структура NBT')

    def value(self, depth: int) -> str:
        if depth > 16:
            raise ValueError('Слишком глубокий NBT')
        kind, token = self.pop()
        if token == '{':
            fields: list[str] = []
            seen: set[str] = set()
            if self.peek() != '}':
                while True:
                    key_kind, key = self.pop()
                    if key_kind not in {'ident', 'string'}:
                        raise ValueError('Некорректный ключ NBT')
                    decoded = json.loads(key) if key_kind == 'string' else key
                    if decoded in seen:
                        raise ValueError('Дублированный ключ NBT')
                    seen.add(decoded)
                    self.expect(':')
                    value = self.value(depth + 1)
                    if decoded.lower() in MUTABLE_ENERGY_KEYS:
                        self.removed_energy = True
                    else:
                        fields.append((key if key_kind == 'string' or re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', key) else json.dumps(decoded, ensure_ascii=False)) + ': ' + value)
                    if self.peek() != ',':
                        break
                    self.expect(',')
            self.expect('}')
            return '{' + ', '.join(fields) + '}'
        if token == '[':
            values = []
            if self.peek() != ']':
                while True:
                    values.append(self.value(depth + 1))
                    if self.peek() != ',':
                        break
                    self.expect(',')
            self.expect(']')
            return '[' + ', '.join(values) + ']'
        if kind in {'string', 'number'} or token in {'true', 'false', 'null'}:
            return token
        raise ValueError('Недопустимое значение NBT')

    def clean(self) -> tuple[str, bool]:
        if self.peek() != '{':
            raise ValueError('NBT должен начинаться с объекта')
        result = self.value(0)
        if self.i != len(self.tokens):
            raise ValueError('Лишние символы после NBT')
        return result, self.removed_energy


def _integer(value: Any, label: str, minimum: int, maximum: int) -> int:
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f'{label}: ожидается целое число от {minimum} до {maximum}')
    return value


def _item(value: Any, field: Field) -> str:
    if not isinstance(value, dict) or value.get('type') != 'item':
        raise ValueError(f'{field.label}: укажите предмет из каталога')
    if set(value) - {'type', 'code', 'count', 'nbt'}:
        raise ValueError(f'{field.label}: неизвестные свойства предмета')
    code = value.get('code')
    match = ITEM_CODE.fullmatch(code) if isinstance(code, str) and len(code) <= 256 else None
    if not match or match[1].lower() in {'liquid', 'gas', 'ore'}:
        raise ValueError(f'{field.label}: нужен точный registry ID предмета')
    mod, item, meta = match.groups()
    if meta and meta != '*':
        number_meta = int(meta)
        if number_meta > 32767:
            raise ValueError(f'{field.label}: некорректное metadata')
        meta = str(number_meta)
    if field.role == 'output' and meta in {'*', '32767'}:
        raise ValueError(f'{field.label}: результат должен иметь точное metadata')
    count = _integer(value.get('count', 1), field.label + ' — количество', 1, min(64, int(field.maximum)))
    tag = value.get('nbt')
    safe_tag = ''
    if tag is not None and tag != '':
        safe_tag, removed = _SafeTag(tag).clean()
        if removed:
            if field.role == 'output':
                raise ValueError(f'{field.label}: результат с живой energy NBT не экспортируется; выберите точный предмет без заряда')
            meta = '*'
        if safe_tag == '{}':
            safe_tag = ''
    base = f'<{mod}:{item}{":" + meta if meta is not None else ""}>'
    if safe_tag:
        base += f'.withTag({safe_tag})'
    if count > 1:
        base += f' * {count}'
    return normalize_recipe_script_item(base, preserve_other_tags=True) or base


def _fluid(value: Any, field: Field) -> str:
    if not isinstance(value, dict) or value.get('type') != 'fluid':
        raise ValueError(f'{field.label}: укажите жидкость')
    if set(value) - {'type', 'code', 'count'}:
        raise ValueError(f'{field.label}: неизвестные свойства жидкости')
    code = value.get('code')
    if not isinstance(code, str) or len(code) > 128 or not FLUID_CODE.fullmatch(code) or code.lower().startswith(('liquid:', 'gas:')):
        raise ValueError(f'{field.label}: некорректное имя жидкости')
    amount = _integer(value.get('count'), field.label + ' — mB', 1, INT_MAX)
    return f'<liquid:{code}> * {amount}'


def render_value(field: Field, value: Any) -> str:
    if field.kind == 'item':
        return _item(value, field)
    if field.kind == 'fluid':
        return _fluid(value, field)
    if field.kind == 'int':
        return str(_integer(value, field.label, int(field.minimum), int(field.maximum)))
    if field.kind == 'float':
        if type(value) not in {int, float} or not field.minimum <= value <= field.maximum or not math.isfinite(value):
            raise ValueError(f'{field.label}: ожидается число от {field.minimum} до {field.maximum}')
        # Plain decimal notation, not arbitrary supplied text.
        if type(value) is int:
            return str(value) + '.0'
        return repr(value)
    if field.kind in {'item_list', 'fluid_list'}:
        if not isinstance(value, list) or not 1 <= len(value) <= (3 if field.id == 'outputs' else 64):
            raise ValueError(f'{field.label}: укажите допустимый непустой список')
        serializer = _item if field.kind == 'item_list' else _fluid
        return '[' + ', '.join(serializer(v, field) for v in value) + ']'
    raise ValueError(f'{field.label}: этот тип не поддерживает экспорт')
