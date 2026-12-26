"""Cloud draft persistence, lossless text and real middleware authorization."""
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import PropertyMock, patch

from fastapi.testclient import TestClient

from app.api.bestiary_drafts import router
from app.api.routes import create_app
from app.auth.permissions import permission_for_request
from app.auth.service import AuthService, PublicUser
from app.storage.bestiary_drafts import BestiaryDraftStore, DraftConflict, MAX_DRAFTS, MAX_SOURCE_BYTES


SOURCE = (
    '\ufeff// Russian & emoji 🧟\r\n'
    'import mods.cubixbestiary.Bestiary;\r\n'
    'Bestiary.addItem(<minecraft:paper>.withTag({display:{Name:"A, B"}}), "Текст \\"кавычки\\"");  // preserve\r\n'
    '// Bestiary.remove("mob/Zombie");\r\n'
    'unrecognisedFutureAPI("unknown");\n\n'
)


class BestiaryDraftApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name)
        self.environment = patch.dict(os.environ, {
            'DATABASE_URL': f'sqlite:///{self.path}/users.db',
            'AUTH_SESSION_SECRET': 'test-secret',
            'CUBIXRECIPES_DATA_DIR': str(self.path),
        })
        self.environment.start()
        self.admin_dir = self.path / '.cubixrecipes_admin'
        self.admin_dir.mkdir()
        (self.admin_dir / 'servers.json').write_text('[{"id": "hitech", "name": "PC"},{"id":"mobile","name":"Mobile"}]')
        self.app = create_app(config_path=str(self.path / 'cubixrecipes.config.json'))
        self.app.include_router(router)
        self.users = {
            1: PublicUser(1, 'one@example.com', None, None, 'admin', False),
            2: PublicUser(2, 'two@example.com', None, None, 'admin', False),
            3: PublicUser(3, 'three@example.com', None, None, 'moderator', False),
            4: PublicUser(4, 'four@example.com', None, None, 'default', False),
        }
        self.auth = patch.object(AuthService, 'get_user', side_effect=self.users.get)
        self.auth.start()
        self.configured = patch.object(AuthService, 'is_configured', new_callable=PropertyMock, return_value=True)
        self.configured.start()
        self.user_id = None
        self.session = patch('app.api.routes._get_request_session', side_effect=lambda request: {'user_id': self.user_id} if self.user_id else {})
        self.session.start()
        self.client = TestClient(self.app, base_url='https://testserver')
        self.payload = {'filename': 'Бестиарий 🧟.zs', 'source': SOURCE}

    def tearDown(self):
        self.client.close()
        self.session.stop()
        self.configured.stop()
        self.auth.stop()
        self.environment.stop()
        self.temp.cleanup()

    def request(self, method='GET', draft_id='', server='hitech', **kwargs):
        return self.client.request(
            method, '/api/bestiary-drafts' + ('/' + draft_id if draft_id else ''),
            headers={'X-Server-Id': server}, **kwargs
        )

    def test_lossless_roundtrip_persisted_bytes_and_revision(self):
        self.user_id = 1
        self.assertEqual(self.request().json(), {'drafts': []})
        original = self.path / 'cubixbestiary.zs'
        original.write_bytes(b'untouched')
        result = self.request('POST', json=self.payload)
        self.assertEqual(result.status_code, 201, result.text)
        self.assertEqual(result.headers.get('Cache-Control'), 'no-store')
        draft = result.json()
        self.assertEqual(draft['source'].encode('utf-8'), SOURCE.encode('utf-8'))
        self.assertEqual(draft['size_bytes'], len(SOURCE.encode('utf-8')))
        self.assertEqual(draft['revision'], 1)
        self.assertEqual(self.request(draft_id=draft['id']).json(), draft)
        listed = self.request().json()['drafts']
        self.assertEqual(listed, [{key: value for key, value in draft.items() if key != 'source'}])
        # Fresh storage object is independent of request and verifies durable roundtrip.
        reopened = BestiaryDraftStore(self.admin_dir / 'servers' / 'hitech', 1)
        self.assertEqual(reopened.get(draft['id']), draft)
        changed = {'filename': 'renamed.zs', 'source': SOURCE + '  ', 'revision': 1}
        new_draft = self.request('PUT', draft_id=draft['id'], json=changed).json()
        self.assertEqual(new_draft['revision'], 2)
        self.assertEqual(new_draft['source'], SOURCE + '  ')
        self.assertEqual(new_draft['created_at'], draft['created_at'])
        self.assertEqual(self.request('PUT', draft_id=draft['id'], json=changed).status_code, 409)
        self.assertEqual(reopened.get(draft['id']), new_draft)
        self.assertEqual(original.read_bytes(), b'untouched')

    def test_auth_permission_owner_server_isolation(self):
        self.assertEqual(self.request().status_code, 401)
        self.assertEqual(self.request('POST', json=self.payload).status_code, 401)
        for method in ('GET', 'POST', 'PUT', 'DELETE'):
            self.assertEqual(permission_for_request(method, '/api/bestiary-drafts'), 'tab:bestiary' if method=='GET' else 'bestiary:edit')
        self.user_id = 4
        self.assertEqual(self.request().status_code, 403)
        self.assertEqual(self.request('POST', json=self.payload).status_code, 403)
        self.user_id = 3
        draft = self.request('POST', json=self.payload).json()
        self.assertIn('id', draft)
        for server, user in [('mobile', 3), ('hitech', 1), ('hitech', 2)]:
            self.user_id = user
            self.assertEqual(self.request(server=server).json(), {'drafts': []})
            self.assertEqual(self.request(draft_id=draft['id'], server=server).status_code, 404)
            self.assertEqual(self.request('PUT', draft_id=draft['id'], server=server, json={**self.payload, 'revision': 1}).status_code, 404)
        self.user_id = 3
        self.assertEqual(self.request(draft_id=draft['id']).json(), draft)
        self.assertEqual(self.request(server='nonexistent').status_code, 404)

    def test_only_explicit_owner_scoped_revision_can_delete(self):
        self.user_id = 1
        first = self.request('POST', json=self.payload).json()
        sibling = self.request('POST', json=self.payload).json()
        original = self.path / 'cubixbestiary.zs'
        original.write_bytes(b'leave game file alone')
        def delete(revision=None, server='hitech'):
            params = {'revision': revision} if revision is not None else {}
            return self.request('DELETE', draft_id=first['id'], server=server, params=params)
        self.assertEqual(delete().status_code, 422)
        self.assertEqual(delete(0).status_code, 422)
        self.assertEqual(delete('true').status_code, 422)
        self.assertEqual(delete(1, 'mobile').status_code, 404)
        self.user_id = 2
        self.assertEqual(delete(1).status_code, 404)
        self.user_id = 4
        self.assertEqual(delete(1).status_code, 403)
        self.user_id = None
        self.assertEqual(delete(1).status_code, 401)
        self.user_id = 1
        updated = self.request('PUT', draft_id=first['id'], json={**self.payload,'revision':1}).json()
        self.assertEqual(delete(1).status_code, 409)
        self.assertEqual(self.request(draft_id=first['id']).json(), updated)
        removed = delete(updated['revision'])
        self.assertEqual(removed.status_code, 204)
        self.assertEqual(removed.content, b'')
        self.assertEqual(removed.headers.get('Cache-Control'), 'no-store')
        self.assertEqual(delete(2).status_code, 404)
        self.assertEqual(self.request(draft_id=first['id']).status_code, 404)
        self.assertEqual(self.request(draft_id=sibling['id']).json(), sibling)
        self.assertEqual(len(self.request().json()['drafts']), 1)
        self.assertEqual(original.read_bytes(), b'leave game file alone')

    def test_invalid_filenames_source_and_revision(self):
        self.user_id = 1
        for filename in ['../bad.zs', 'bad.json', 'AUX.zs', 'abc\\def.zs', 'bad?.zs', 'file.zs ', 'bad\x00.zs']:
            with self.subTest(filename=filename):
                self.assertEqual(self.request('POST', json={**self.payload, 'filename': filename}).status_code, 422)
        for payload in [
            {**self.payload, 'source': ['not text']},
            {**self.payload, 'source': 'я' * (MAX_SOURCE_BYTES // 2 + 1)},
            {**self.payload, 'owner': 2},
            {'filename': 'file.zs'},
        ]:
            self.assertEqual(self.request('POST', json=payload).status_code, 422)
        draft = self.request('POST', json=self.payload).json()
        for revision in [True, 0, '1', -1]:
            self.assertEqual(self.request('PUT', draft_id=draft['id'], json={**self.payload,'revision':revision}).status_code, 422)
        self.assertEqual(self.request(draft_id='invalid-id').status_code, 404)

    def test_railway_volume_guard_refuses_ephemeral_storage(self):
        self.user_id = 1
        with patch.dict(os.environ, {'RAILWAY_PROJECT_ID': 'testing', 'RAILWAY_VOLUME_MOUNT_PATH': str(self.path / 'not-mounted')}):
            self.assertEqual(self.request().status_code, 503)
            self.assertEqual(self.request('POST', json=self.payload).status_code, 503)
        self.assertFalse((self.admin_dir / 'servers' / 'hitech' / 'bestiary_drafts').exists())
        with patch.dict(os.environ, {'RAILWAY_PROJECT_ID': 'testing', 'RAILWAY_VOLUME_MOUNT_PATH': str(self.path)}):
            self.assertEqual(self.request('POST', json=self.payload).status_code, 201)

    def test_corrupted_document_refuses_overwrite(self):
        self.user_id = 1
        draft = self.request('POST', json=self.payload).json()
        file = self.admin_dir / 'servers' / 'hitech' / 'bestiary_drafts' / '1' / (draft['id'] + '.json')
        file.write_text('{broken')
        self.assertEqual(self.request(draft_id=draft['id']).status_code, 503)
        self.assertEqual(self.request('PUT', draft_id=draft['id'], json={**self.payload, 'revision': 1}).status_code, 503)
        self.assertEqual(self.request().status_code, 503)
        self.assertEqual(file.read_text(), '{broken')


class BestiaryDraftStorageTests(unittest.TestCase):
    def test_capacity_limit_and_non_destructive_saves(self):
        with tempfile.TemporaryDirectory() as temporary:
            store = BestiaryDraftStore(Path(temporary), 1)
            drafts = [store.create({'filename': 'same.zs', 'source': str(i)}) for i in range(MAX_DRAFTS)]
            self.assertEqual(len(store.list()), MAX_DRAFTS)
            self.assertEqual(len({draft['id'] for draft in drafts}), MAX_DRAFTS)
            with self.assertRaises(DraftConflict):
                store.create({'filename': 'another.zs', 'source': 'new'})
            self.assertEqual([store.get(d['id']) for d in drafts], drafts)
            store.delete(drafts[0]['id'], 1)
            store.create({'filename': 'new.zs', 'source': 'new'})
            self.assertEqual(len(store.list()), MAX_DRAFTS)

    def test_atomic_revision_allows_one_concurrent_update(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary)
            store = BestiaryDraftStore(path, 1)
            draft = store.create({'filename': 'file.zs', 'source': SOURCE})
            def update(i):
                try:
                    return BestiaryDraftStore(path, 1).update(draft['id'], {'filename':'file.zs','source':str(i),'revision':1})
                except DraftConflict:
                    return None
            with ThreadPoolExecutor(max_workers=8) as executor:
                winners = [value for value in executor.map(update, range(16)) if value is not None]
            self.assertEqual(len(winners), 1)
            self.assertEqual(store.get(draft['id']), winners[0])
            self.assertEqual(winners[0]['revision'], 2)


if __name__ == '__main__':
    unittest.main()
