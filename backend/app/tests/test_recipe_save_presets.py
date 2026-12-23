import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import PropertyMock, patch

from fastapi.testclient import TestClient

from app.api.recipe_save_presets import router
from app.api.routes import create_app
from app.auth.permissions import permission_for_request
from app.auth.service import AuthService, PublicUser


class RecipeSavePresetTests(unittest.TestCase):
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
        }
        self.auth = patch.object(AuthService, 'get_user', side_effect=self.users.get)
        self.auth.start()
        self.configured = patch.object(AuthService, 'is_configured', new_callable=PropertyMock, return_value=True)
        self.configured.start()
        # Simulate the authenticated session boundary without requiring an
        # identity database or cookie signer in an offline test environment.
        # The real create_app authentication/authorization middleware still
        # resolves the user and X-Server-Id for every HTTP request.
        self.user_id = None
        self.session = patch('app.api.routes._get_request_session', side_effect=lambda request: {'user_id': self.user_id} if self.user_id else {})
        self.session.start()
        self.client = TestClient(self.app, base_url='https://testserver')
        self.preset = {'id': 'p-123', 'name': 'Механизмы', 'filename': 'Механизмы.zs', 'emoji': '⚙️'}
        self.initial = {'revision':0, 'presets':[], 'defaultId':None}

    def tearDown(self):
        self.client.close()
        self.session.stop()
        self.configured.stop()
        self.auth.stop()
        self.environment.stop()
        self.temp.cleanup()

    def login(self, uid):
        self.user_id = uid

    def get(self, server='hitech'):
        return self.client.get('/api/recipe-save-presets', headers={'X-Server-Id': server})

    def put(self, payload, server='hitech'):
        return self.client.put('/api/recipe-save-presets', json=payload, headers={'X-Server-Id': server})

    def test_scoped_persistent_default_unpin_revision(self):
        self.login(1)
        self.assertEqual(self.get().json(), self.initial)
        # Presets are metadata only; even unpinning must leave existing .zs unchanged.
        sentinel = self.path / 'Механизмы.zs'
        sentinel.write_text('existing recipe')
        data = {'revision':0, 'presets':[self.preset], 'defaultId':'p-123'}
        response = self.put(data)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {**data,'revision':1})
        self.assertEqual(self.get().json(), response.json())
        self.assertEqual(self.put(data).status_code, 409)
        self.assertEqual(self.get('mobile').json(), self.initial)
        self.login(2)
        self.assertEqual(self.get().json(), self.initial)
        self.assertEqual(self.put({'revision':0,'presets':[self.preset],'defaultId':None}).status_code, 200)
        self.login(1)
        self.assertEqual(self.get().json()['defaultId'], 'p-123')
        self.assertEqual(self.put({**self.initial,'revision':1}).json(), {**self.initial,'revision':2})
        self.assertEqual(sentinel.read_text(), 'existing recipe')
        self.login(2)
        self.assertEqual(self.get().json()['presets'], [self.preset])

    def test_auth_permissions(self):
        self.assertEqual(permission_for_request('GET','/api/recipe-save-presets'),'view')
        self.assertEqual(permission_for_request('PUT','/api/recipe-save-presets'),'files:add')
        self.assertEqual(self.get().status_code, 401)
        self.login(3)
        self.assertEqual(self.get().status_code, 200)
        self.assertEqual(self.put(self.initial).status_code, 403)

    def test_validation_and_corruption_fail_closed(self):
        self.login(1)
        for filename in ['../bad.zs', '/bad.zs','C:\\bad.zs','..zs','AUX.zs','file.txt','a?.zs','.hidden.zs','a\u0000.zs']:
            data = {'revision':0,'presets':[{**self.preset,'filename':filename}],'defaultId':'p-123'}
            self.assertEqual(self.put(data).status_code, 422, filename)
        for bad in [
            {'revision':False,'presets':[],'defaultId':None},
            {'revision':0,'presets':[self.preset,self.preset],'defaultId':None},
            {'revision':0,'presets':[self.preset],'defaultId':'missing'},
            {'revision':0,'presets':[dict(self.preset,id=f'p-{i}') for i in range(31)],'defaultId':None},
        ]:
            self.assertEqual(self.put(bad).status_code, 422, bad)
        self.assertEqual(self.put(self.initial).status_code, 200)
        file = self.admin_dir / 'servers' / 'hitech' / 'recipe_save_presets' / '1.json'
        file.write_text('{broken')
        self.assertEqual(self.get().status_code, 503)
        self.assertEqual(self.put(self.initial).status_code, 503)
        self.assertEqual(file.read_text(), '{broken')


if __name__ == '__main__':
    unittest.main()
