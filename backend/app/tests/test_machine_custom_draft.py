from copy import deepcopy

import pytest

from app.machines.custom_draft import render_custom_draft


def slot(key, kind, role='parameter', required=True):
    return {'id': key, 'label': key, 'type': kind, 'role': role, 'required': required}


def template():
    return {
        'adapter': {'kind': 'custom', 'template': 'mods.example.Processor.addRecipe({output}, {input}, {amount}, {note}, {liquids});'},
        'slots': [slot('output', 'item', 'output'), slot('input', 'item', 'input'),
                  slot('amount', 'number'), slot('note', 'text'), slot('liquids', 'list', 'input')],
    }


def values():
    return {
        'output': {'type': 'item', 'code': 'example:result', 'count': 1},
        'input': {'type': 'item', 'code': 'IC2:itemBatCrystal:1', 'count': 2, 'nbt': '{charge: 100, marker: "kept"}'},
        'amount': 100, 'note': '"; print("unsafe");\n',
        'liquids': [{'type': 'fluid', 'code': 'water', 'count': 1000}, 'hello'],
    }


def test_custom_draft_is_inert_and_type_safe():
    script = render_custom_draft(template(), values())
    assert script.startswith('// ЧЕРНОВИК:')
    assert 'mods.example.Processor.addRecipe(<example:result>, <IC2:itemBatCrystal:*>.withTag({marker: "kept"}) * 2, 100, ' in script
    assert '[<liquid:water> * 1000, "hello"]);' in script
    assert script.count('\n') == 2  # escaped text has no physical newline
    assert '\\"; print(\\"unsafe\\");\\n' in script


@pytest.mark.parametrize('bad', [
    'mods.example.Processor.addRecipe({output}); foo();',
    'mods.example.Processor.addRecipe({output}, <minecraft:stone>);',
    'mods.example.Processor.addRecipe({output}, {unknown});',
    'mods.example.Processor.removeRecipe({output});',
    'mods.example.Processor.addRecipe({output});\n',
    'mods.example.Processor.addRecipe({output}); // comment',
])
def test_custom_draft_refuses_untrusted_structure(bad):
    t = template()
    t['adapter']['template'] = bad
    with pytest.raises(ValueError):
        render_custom_draft(t, values())


def test_custom_draft_refuses_legacy_missing_and_unbound_values():
    t = template()
    v = values()
    with pytest.raises(ValueError):
        render_custom_draft({**t, 'adapter': {**t['adapter'], 'kind': 'legacy'}}, v)
    v['unbound'] = 1
    with pytest.raises(ValueError):
        render_custom_draft(t, v)
    v.pop('unbound')
    v.pop('input')
    with pytest.raises(ValueError):
        render_custom_draft(t, v)
