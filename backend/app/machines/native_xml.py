"""Generate additive Ender IO 1.7.10 AlloySmelter user XML.

The known GTNH 1.7.10 core file documents the native format. Do not edit Core
or overwrite an existing user file; merge/verify its recipe group manually.
No assumption that the current custom Cubix fork supports this exact format.
"""
from __future__ import annotations

import hashlib
import json
from typing import Any
from xml.etree import ElementTree as ET

from .adapter_registry import Operation
from .adapter_values import ITEM_CODE, render_value


def render_enderio_alloy(op: Operation, values: dict[str, Any]) -> str:
    fields = {f.id: f for f in op.fields}
    if not isinstance(values, dict) or set(values) - fields.keys():
        raise ValueError('Некорректные поля XML-рецепта')
    for field in op.fields:
        if field.required and values.get(field.id) is None:
            raise ValueError(f'{field.label}: обязательное значение не заполнено')
    energy = render_value(fields['energy'], values['energy'])
    xp = (render_value(fields['xp'], values['xp'])
          if values.get('xp') is not None else None)

    def item_attrs(key: str) -> dict[str, str]:
        value = values[key]
        # Check the typed item with the shared serializer, then only use
        # exact registry values. Native XML has no verified NBT encoding here.
        render_value(fields[key], value)
        match = ITEM_CODE.fullmatch(value['code'])
        if not match:
            raise ValueError('Некорректный registry ID')
        mod, name, meta = match.groups()
        if value.get('nbt') or meta == '*' or meta is not None and int(meta) == 32767:
            raise ValueError(f'{fields[key].label}: XML принимает только точные предметы без NBT и wildcard')
        return {'modID': mod, 'itemName': name, 'itemMeta': str(int(meta or '0')),
                'number': str(value.get('count', 1))}

    inputs = [item_attrs(key) for key in ('input', 'input2', 'input3') if values.get(key) is not None]
    keys = {(a['modID'].lower(), a['itemName'].lower(), a['itemMeta']) for a in inputs}
    if len(keys) != len(inputs):
        raise ValueError('Повторяющийся вход XML-рецепта: объедините количество в одном слоте.')
    output = item_attrs('output')
    if xp is not None:
        output['exp'] = xp
    canonical = json.dumps({'energy': energy, 'inputs': inputs, 'output': output},
                           sort_keys=True, separators=(',', ':'), ensure_ascii=False)
    suffix = hashlib.sha256(canonical.encode()).hexdigest()[:16]
    name = 'CubixRecipes_' + suffix
    root = ET.Element('AlloySmelterRecipes')
    root.append(ET.Comment(' Merge this recipeGroup into an existing AlloySmelterRecipes_User.xml. Do not overwrite other groups. '))
    group = ET.SubElement(root, 'recipeGroup', {'name': name})
    recipe = ET.SubElement(group, 'recipe', {'name': name, 'energyCost': energy})
    input_node = ET.SubElement(recipe, 'input')
    for attrs in inputs:
        ET.SubElement(input_node, 'itemStack', attrs)
    ET.SubElement(ET.SubElement(recipe, 'output'), 'itemStack', output)
    ET.indent(root, space='  ')
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding='unicode') + '\n'
