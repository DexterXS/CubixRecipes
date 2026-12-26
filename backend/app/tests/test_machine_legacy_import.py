from app.machines.legacy_import import convert_legacy_project
import pytest


def test_import_legacy_keeps_layout_link_content_and_template_as_review_only():
    project = [{"type": "folder", "name": "Example", "children": [
        {"id": "p1", "type": "page", "name": "Processor", "template": "example.add({output},{input},{missing});",
         "slots": [{"id": "input", "type": "item", "content": {"type": "item", "code": "minecraft:stone:0", "count": 2}, "x": 20, "y": 40, "next": "output"},
                   {"id": "output", "type": "item", "label": "Выход", "x": 100, "y": 40}]}
    ]}]
    result = convert_legacy_project(project)
    assert result == convert_legacy_project(project)
    template = result[0]
    assert template["adapter"]["kind"] == "legacy"
    assert template["adapter"]["template"] == project[0]["children"][0]["template"]
    assert template["slots"][0]["defaultValue"]["count"] == 2
    assert template["slots"][0]["next"] == "output"
    assert template["slots"][1]["role"] == "output"
    assert "missing" in template["description"]
    assert template["revision"] == 1


def test_import_rejects_duplicate_slots_and_invalid_tree():
    bad = [{"type": "page", "name": "X", "id": "x", "template": "{a}",
            "slots": [{"type": "item", "id": "a"}, {"type": "item", "id": "a"}]}]
    with pytest.raises(ValueError):
        convert_legacy_project(bad)
    with pytest.raises(ValueError):
        convert_legacy_project({"pages": []})


def test_legacy_select_and_group_preserve_review_metadata():
    data = [{"type": "page", "name": "Test", "template": "{mode}",
             "slots": [{"id": "mode", "type": "pair_list", "val": "a",
                        "options": [{"label": "Label A", "value": "a"}]},
                       {"id": "group", "type": "group", "label": "A", "children": ["mode"]}]}]
    t = convert_legacy_project(data)[0]
    assert t["slots"][0]["options"] == ["a"]
    assert t["slots"][0]["defaultValue"] == "a"
    assert t["slots"][1]["role"] == "display"
    assert "Label A" in t["description"]
