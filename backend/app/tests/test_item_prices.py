import json
from pathlib import Path

import pytest
from fastapi import HTTPException

from app.api.item_prices import get_item_prices, import_item_prices, preview_item_prices
from app.auth.permissions import permission_for_request, role_has_permission


class _Context:
    def __init__(self, path: Path):
        self.admin_data_dir = path


class _State:
    def __init__(self, path: Path, user=None):
        self.server_context = _Context(path)
        self.auth_user = user or {}


class _Request:
    def __init__(self, path: Path, user=None):
        self.state = _State(path, user)


ADMIN = {'email': 'admin@example.com', 'role': 'admin'}


def _row(registry='minecraft:stone', price=1.5, *, rule='a', nbt=None, flags=None, meta=0):
    return {
        'registryName': registry,
        'modId': registry.split(':', 1)[0],
        'ruleId': rule,
        'meta': meta,
        'nbt': nbt,
        'flags': flags or [],
        'price': price,
    }


def test_price_permissions_are_admin_only():
    assert permission_for_request('POST', '/api/admin/item-prices/import') == 'prices:manage'
    assert role_has_permission('admin', 'prices:manage')
    assert not role_has_permission('moderator', 'prices:manage')


def test_price_admin_routes_reject_non_admin_without_writing(tmp_path: Path):
    request = _Request(tmp_path, {'email': 'player@example.com', 'role': 'default'})
    with pytest.raises(HTTPException) as error:
        preview_item_prices(request, {'mode': 'merge', 'data': [_row()]})
    assert error.value.status_code == 403
    assert not (tmp_path / 'item_prices.json').exists()


def test_preview_is_read_only_and_merge_replace_counts(tmp_path: Path):
    request = _Request(tmp_path, ADMIN)
    one = _row()
    two = _row('IC2:cell', 2, rule='b', flags=['META'])
    preview = preview_item_prices(request, {'mode': 'replace', 'data': {'prices': [one, two]}})
    assert preview == {
        'revision': 0, 'current_count': 0, 'incoming_count': 2,
        'added': 2, 'updated': 0, 'unchanged': 0, 'removed': 0, 'final_count': 2,
    }
    assert not (tmp_path / 'item_prices.json').exists()
    imported = import_item_prices(request, {'mode': 'replace', 'expected_revision': 0, 'data': {'prices': [one, two]}})
    assert imported['revision'] == 1
    assert imported['final_count'] == 2
    assert len(imported['prices']) == 2

    changed = _row(price=3.0)
    merged = import_item_prices(request, {'mode': 'merge', 'expected_revision': 1, 'data': [changed]})
    assert merged['revision'] == 2
    assert merged['updated'] == 1
    assert merged['removed'] == 0
    assert merged['final_count'] == 2
    public = get_item_prices(request)
    assert public['prices'][0]['price'] == 3.0

    replacement = import_item_prices(request, {'mode': 'replace', 'expected_revision': 2, 'data': [changed]})
    assert replacement['removed'] == 1
    assert replacement['final_count'] == 1


def test_price_import_cas_corruption_and_validation_fail_closed(tmp_path: Path):
    request = _Request(tmp_path, ADMIN)
    with pytest.raises(HTTPException) as bad:
        import_item_prices(request, {'mode': 'replace', 'expected_revision': 0, 'data': []})
    assert bad.value.status_code == 422

    initial = import_item_prices(request, {'mode': 'replace', 'expected_revision': 0, 'data': [_row()]})
    assert initial['revision'] == 1
    with pytest.raises(HTTPException) as conflict:
        import_item_prices(request, {'mode': 'merge', 'expected_revision': 0, 'data': [_row(price=2)]})
    assert conflict.value.status_code == 409

    with pytest.raises(HTTPException) as duplicate:
        preview_item_prices(request, {'mode': 'merge', 'data': [_row(), _row(rule='different')]})
    assert duplicate.value.status_code == 422

    (tmp_path / 'item_prices.json').write_text('{broken', encoding='utf-8')
    with pytest.raises(HTTPException) as corrupt:
        get_item_prices(request)
    assert corrupt.value.status_code == 503
    with pytest.raises(HTTPException) as blocked:
        import_item_prices(request, {'mode': 'merge', 'expected_revision': 1, 'data': [_row(price=2)]})
    assert blocked.value.status_code == 503
    assert (tmp_path / 'item_prices.json').read_text(encoding='utf-8') == '{broken'


def test_mcp_envelope_keeps_distinct_rules_with_reused_rule_id(tmp_path: Path):
    request = _Request(tmp_path, ADMIN)
    rows = [
        _row('ProjRed|Core:part', 1.25, rule='same', flags=['META'], meta=0),
        _row('ProjRed|Core:part', 2500, rule='same', meta=349525),
        _row('cubix_crypto:crypto_disk', 999999, rule='other', flags=['NBT'], nbt='{uid:"ETH",}'),
    ]
    wrapper = {'successful': True, 'data': {'prices': rows}, 'messages': []}
    preview = preview_item_prices(request, {'mode': 'replace', 'data': wrapper})
    assert preview['incoming_count'] == 3
    result = import_item_prices(request, {'mode': 'replace', 'expected_revision': preview['revision'], 'data': wrapper})
    assert len(result['prices']) == 3
    assert result['prices'][1]['meta'] == 349525
    assert result['prices'][2]['price'] == 999999
    assert get_item_prices(request)['prices'][2]['nbt'] == '{uid:"ETH",}'



def test_price_storage_isolated_and_persists_on_reopen(tmp_path: Path, monkeypatch):
    mount = tmp_path / 'data'
    mount.mkdir()
    monkeypatch.setenv('RAILWAY_PROJECT_ID', 'test-project')
    monkeypatch.setenv('RAILWAY_VOLUME_MOUNT_PATH', str(mount))
    pc = mount / 'servers' / 'hitech'
    mobile = mount / 'servers' / 'hitech-mobile'
    imported = import_item_prices(_Request(pc, ADMIN), {'mode': 'replace', 'expected_revision': 0, 'data': [_row(price=2.5)]})
    assert imported['revision'] == 1
    # Each call creates a new store after a simulated restart.
    assert get_item_prices(_Request(pc))['prices'][0]['price'] == 2.5
    assert get_item_prices(_Request(mobile))['prices'] == []
    with pytest.raises(HTTPException) as unavailable:
        import_item_prices(_Request(tmp_path / 'ephemeral', ADMIN), {'mode': 'replace', 'expected_revision': 0, 'data': [_row()]})
    assert unavailable.value.status_code == 503
    assert not (tmp_path / 'ephemeral' / 'item_prices.json').exists()
