import json
from pathlib import Path

import pytest

from app.storage.recipe_tasks import (
    MAX_RECIPE_TASKS,
    RecipeTaskConflict,
    RecipeTaskStale,
    RecipeTaskStorageError,
    RecipeTaskStore,
)


def _store(tmp_path: Path) -> RecipeTaskStore:
    return RecipeTaskStore(tmp_path / 'recipe_tasks.json')


def test_legacy_task_migrates_with_new_fields_and_audit_is_not_client_spoofable(tmp_path: Path):
    path = tmp_path / 'recipe_tasks.json'
    path.write_text(json.dumps({'schemaVersion': 1, 'tasks': [{
        'id': 'legacy', 'itemRaw': '', 'title': 'Legacy', 'createdByEmail': 'owner@example.com',
        'createdAt': 1, 'updatedAt': 2, 'status': 'planned',
    }]}), encoding='utf-8')
    task = _store(tmp_path).update('legacy', {
        'submittedByEmail': 'spoof@example.com', 'approvedAt': 99,
        'checklistGroups': [{'id': 'g', 'title': 'Checks', 'emoji': '✅', 'items': [{'id': 'i', 'text': 'One'}]}],
    }, 'editor@example.com')
    assert task['submittedByEmail'] == ''
    assert task['approvedAt'] == 0
    assert task['checklistGroups'][0]['items'][0]['checked'] is False
    assert task['emoji'] == '' and task['parentId'] == ''


def test_tree_depth_cycles_and_parent_delete_are_rejected(tmp_path: Path):
    store = _store(tmp_path)
    root = store.create({'title': 'Root'}, 'a@example.com')
    child = store.create({'title': 'Child', 'parentId': root['id']}, 'a@example.com')
    with pytest.raises(RecipeTaskConflict, match='children'):
        store.delete(root['id'])
    with pytest.raises(RecipeTaskConflict, match='cycles'):
        store.update(child['id'], {'parentId': child['id']}, 'a@example.com')
    parent = root['id']
    for index in range(2, 12):
        parent = store.create({'title': f'L{index}', 'parentId': parent}, 'a@example.com')['id']
    with pytest.raises(RecipeTaskConflict, match='levels'):
        store.create({'title': 'Too deep', 'parentId': parent}, 'a@example.com')


def test_missing_parent_and_same_millisecond_creates_are_safe(tmp_path: Path, monkeypatch):
    store = _store(tmp_path)
    monkeypatch.setattr(store, '_now_ms', lambda: 1000)
    with pytest.raises(RecipeTaskConflict, match='does not exist'):
        store.create({'title': 'Orphan', 'parentId': 'missing'}, 'a@example.com')
    first = store.create({'title': 'Same'}, 'a@example.com')
    second = store.create({'title': 'Same'}, 'a@example.com')
    assert first['id'] != second['id']
    assert second['updatedAt'] > first['updatedAt']


def test_unchanged_reorder_does_not_change_updated_at(tmp_path: Path):
    store = _store(tmp_path)
    task = store.create({'title': 'Stable'}, 'a@example.com')
    before = task['updatedAt']
    result = store.reorder([{'id': task['id'], 'status': task['status'], 'sortOrder': task['sortOrder']}], 'a@example.com')
    assert result[0]['updatedAt'] == before


def test_stale_update_and_task_cap_do_not_destroy_records(tmp_path: Path):
    store = _store(tmp_path)
    task = store.create({'title': 'One'}, 'a@example.com')
    with pytest.raises(RecipeTaskStale):
        store.update(task['id'], {'expectedUpdatedAt': 0, 'title': 'Stale'}, 'a@example.com')
    assert store.list_board()['tasks'][0]['title'] == 'One'
    path = tmp_path / 'recipe_tasks.json'
    payload = {'schemaVersion': 1, 'tasks': [
        {'id': str(index), 'title': str(index), 'itemRaw': '', 'createdAt': 1, 'updatedAt': index, 'status': 'planned'}
        for index in range(MAX_RECIPE_TASKS)
    ]}
    path.write_text(json.dumps(payload), encoding='utf-8')
    with pytest.raises(RecipeTaskConflict, match='Maximum'):
        store.create({'title': 'Overflow'}, 'a@example.com')
    assert len(json.loads(path.read_text(encoding='utf-8'))['tasks']) == MAX_RECIPE_TASKS


def test_corrupt_storage_fails_closed(tmp_path: Path):
    path = tmp_path / 'recipe_tasks.json'
    path.write_text('{broken', encoding='utf-8')
    with pytest.raises(RecipeTaskStorageError):
        _store(tmp_path).list_board()
    assert path.read_text(encoding='utf-8') == '{broken'
