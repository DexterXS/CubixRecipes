from __future__ import annotations

import time
from pathlib import Path

from app.atlas.revision_service import AtlasRevisionService


PNG = b'\x89PNG\r\n\x1a\nrevision-test'


class FakeItemPanelCatalog:
    def get_atlas_manifest(self) -> dict:
        return {
            'revision': 'primary-source',
            'tile_size': 32,
            'columns': 1,
            'rows': 1,
            'entries': {
                '<example:item>': {
                    'item_key': 'example:item',
                    'meta': 0,
                    'display_name': 'Example',
                    'quality': 'good',
                    'x': 0,
                    'y': 0,
                    'w': 32,
                    'h': 32,
                }
            },
        }

    def read_atlas_png(self) -> bytes:
        return PNG


class FakeModIconService:
    def read_manifest(self) -> None:
        return None

    def read_atlas_png(self, filename: str) -> None:
        return None


def wait_for_status(service: AtlasRevisionService, revision: str, expected: str, active: bool = False) -> dict:
    for _ in range(100):
        status = service.build_status(revision)
        if status.get('status') == expected and (not active or status.get('active')):
            return status
        time.sleep(0.01)
    return service.build_status(revision)


def test_first_ready_build_becomes_active_and_keeps_revisioned_page(tmp_path: Path):
    service = AtlasRevisionService(tmp_path / 'atlas', 'test-server', FakeItemPanelCatalog(), FakeModIconService())

    started = service.start_build()
    revision = started['revision']
    ready = wait_for_status(service, revision, 'ready', active=True)

    assert ready['status'] == 'ready'
    assert service.read_active_meta()['activeRevision'] == revision
    assert service.read_candidates('<example:item>')[0]['source'] == 'primary'
    assert service.read_page('itempanel-atlas.png', revision) == PNG
    assert service.read_active_index()['candidates'][0]['columns'] == 1


def test_pages_are_not_served_before_ready_marker(tmp_path: Path):
    service = AtlasRevisionService(tmp_path / 'atlas', 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    revision = 'rev-building'
    service.store.write_state(revision, {'revision': revision, 'status': 'building'})
    page_path = service.store.revision_path(revision) / 'pages'
    page_path.mkdir(parents=True)
    (page_path / 'itempanel-atlas.png').write_bytes(PNG)

    assert service.read_page('itempanel-atlas.png', revision) is None


def test_prune_keeps_active_and_recent_revisions(tmp_path: Path):
    service = AtlasRevisionService(tmp_path / 'atlas', 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    for revision in ('rev-active', 'rev-old'):
        service.store.write_revision(
            revision,
            {'revision': revision, 'status': 'ready', 'builtAt': '2020-01-01T00:00:00+00:00'},
            {'schemaVersion': 2, 'revision': revision, 'candidates': [], 'pages': []},
            [],
            {},
        )
    service.activate('rev-active')

    result = service.prune_revisions(keep=1, min_age_hours=0)

    assert result['removed'] == ['rev-old']
    assert service.store.read_current_revision() == 'rev-active'
    assert service.store.revision_path('rev-old').exists() is False


def _finish_build(service: AtlasRevisionService, started: dict) -> str:
    revision = started['revision']
    worker = service._worker
    if worker is not None:
        worker.join(timeout=5)
        assert not worker.is_alive()
    assert service.build_status(revision)['status'] == 'ready'
    return revision


def test_sleep_wake_reuses_persisted_atlas_without_new_snapshot(tmp_path: Path):
    root = tmp_path / 'atlas'
    service = AtlasRevisionService(root, 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    active = _finish_build(service, service.ensure_initial_revision())
    standby = _finish_build(service, service.start_build())
    expected = {active, standby}
    for _ in range(10):
        restarted = AtlasRevisionService(root, 'test-server', FakeItemPanelCatalog(), FakeModIconService())
        assert restarted.ensure_initial_revision()['revision'] == active
        assert restarted._worker is None
        assert {p.name for p in restarted.store.revisions_dir.iterdir()} == expected
        assert restarted.read_page('itempanel-atlas.png') == PNG
    assert restarted.store.read_current_revision() == active


def test_explicit_rebuilds_have_bounded_history_and_preserve_active(tmp_path: Path):
    service = AtlasRevisionService(tmp_path / 'atlas', 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    active = _finish_build(service, service.ensure_initial_revision())
    revisions = [_finish_build(service, service.start_build()) for _ in range(7)]
    assert {p.name for p in service.store.revisions_dir.iterdir()} == {active, *revisions[-3:]}
    assert service.store.read_current_revision() == active
    assert service.read_page('itempanel-atlas.png', active) == PNG
    for revision in revisions[-3:]:
        assert service.read_page('itempanel-atlas.png', revision) == PNG
    assert service.read_page('itempanel-atlas.png', revisions[0]) is None
    service.activate(revisions[-1])
    assert service.store.read_current_revision() == revisions[-1]


def test_stale_failed_builds_pruned_without_touching_recent_or_active(tmp_path: Path):
    service = AtlasRevisionService(tmp_path / 'atlas', 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    active = _finish_build(service, service.ensure_initial_revision())
    for day in range(1, 7):
        revision = f'rev-failed-{day}'
        service.store.write_state(revision, {'status': 'error', 'updated_at': f'2020-01-0{day}T00:00:00+00:00'})
    service.store.write_state('rev-building-current', {'status': 'building', 'started_at': '2020-01-01T00:00:00+00:00'})
    removed = service.store.prune_stale_incomplete(active, in_progress='rev-building-current')
    assert set(removed) == {'rev-failed-1', 'rev-failed-2', 'rev-failed-3'}
    assert service.store.revision_path('rev-building-current').is_dir()
    assert service.store.read_current_revision() == active


def test_missing_active_index_recovers_when_bootstrapping(tmp_path: Path):
    root = tmp_path / 'atlas'
    service = AtlasRevisionService(root, 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    original = _finish_build(service, service.ensure_initial_revision())
    (service.store.revision_path(original) / 'index.json').unlink()
    restarted = AtlasRevisionService(root, 'test-server', FakeItemPanelCatalog(), FakeModIconService())
    recovered = _finish_build(restarted, restarted.ensure_initial_revision())
    assert recovered != original
    assert restarted.store.read_current_revision() == recovered
    assert restarted.read_active_index()['candidates']
