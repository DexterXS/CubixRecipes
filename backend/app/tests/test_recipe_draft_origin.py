import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import PropertyMock,patch
from fastapi.testclient import TestClient
from app.api.routes import create_app
from app.auth.service import AuthService,PublicUser
from app.storage.recipe_drafts import RecipeDraftTemplateStore


class RecipeDraftOriginTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=Path(self.temp.name)
        self.environment=patch.dict(os.environ,{
            'DATABASE_URL':f'sqlite:///{self.path}/users.db',
            'AUTH_SESSION_SECRET':'test-secret',
            'CUBIXRECIPES_DATA_DIR':str(self.path),
        });self.environment.start()
        self.admin_dir=self.path/'.cubixrecipes_admin'
        self.admin_dir.mkdir()
        (self.admin_dir/'servers.json').write_text('[{"id":"hitech","name":"PC"},{"id":"mobile","name":"Mobile"}]')
        app=create_app(config_path=str(self.path/'cubixrecipes.config.json'))
        self.users={1:PublicUser(1,'one@example.com',None,None,'admin',False),2:PublicUser(2,'two@example.com',None,None,'moderator',False)}
        self.auth=patch.object(AuthService,'get_user',side_effect=self.users.get);self.auth.start()
        self.configured=patch.object(AuthService,'is_configured',new_callable=PropertyMock,return_value=True);self.configured.start()
        self.user_id=1
        self.session=patch('app.api.routes._get_request_session',side_effect=lambda request:{'user_id':self.user_id});self.session.start()
        self.client=TestClient(app,base_url='https://testserver')
        self.store_path=self.admin_dir/'servers'/'hitech'/'recipe_draft_templates.json'
        self.payload={'outputRaw':'<minecraft:stone>','sourceText':'recipes.addShaped(<minecraft:stone>, []);',
                      'recipe':{'recipe_type':'ct_shaped'},'name':'A draft'}

    def tearDown(self):
        self.client.close();self.session.stop();self.configured.stop();self.auth.stop();self.environment.stop();self.temp.cleanup()

    def post(self,payload):
        return self.client.post('/api/recipe-drafts/templates',headers={'X-Server-Id':'hitech'},json=payload)

    def test_rest_manual_origin_spoof_legacy_and_grouping(self):
        self.store_path.parent.mkdir(parents=True,exist_ok=True)
        legacy={**self.payload,'id':'legacy','createdByEmail':'one@example.com','createdAt':0,'updatedAt':0}
        self.store_path.write_text(json.dumps({'templates':[legacy]}),encoding='utf-8')
        original=self.store_path.read_bytes()
        response=self.client.get('/api/recipe-drafts/templates',headers={'X-Server-Id':'hitech'})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['templates'][0]['origin'],'unknown')
        self.assertEqual(self.store_path.read_bytes(),original)
        response=self.post({**self.payload,'origin':'mcp'})
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['template']['origin'],'manual')
        persisted=json.loads(self.store_path.read_text())['templates']
        self.assertEqual(persisted[0]['origin'],'manual')
        self.assertNotIn('origin',persisted[1])
        self.assertEqual(self.client.get('/api/recipe-drafts/templates',headers={'X-Server-Id':'mobile'}).json()['templates'],[])
        grouping=self.client.put('/api/recipe-drafts/preferences',headers={'X-Server-Id':'hitech'},json={'sortMode':'date-desc','groupMode':'origin'})
        self.assertEqual(grouping.status_code,200,grouping.text)
        self.assertEqual(self.client.get('/api/recipe-drafts/preferences',headers={'X-Server-Id':'hitech'}).json()['groupMode'],'origin')
        self.user_id=2
        self.assertEqual(self.client.get('/api/recipe-drafts/preferences',headers={'X-Server-Id':'hitech'}).json()['groupMode'],'none')
        self.assertEqual(self.client.get('/api/recipe-drafts/templates',headers={'X-Server-Id':'hitech'}).json()['templates'],[])

    def test_old_update_preserves_unknown_and_cross_origin_dedup(self):
        store=RecipeDraftTemplateStore(self.store_path)
        manual=store.create_for_user(self.payload,'one@example.com',origin='manual')
        mcp=store.create_for_user(self.payload,'one@example.com',deduplicate=True,origin='mcp')
        self.assertNotEqual(manual['id'],mcp['id'])
        self.assertEqual(store.create_for_user(self.payload,'one@example.com',deduplicate=True,origin='mcp')['id'],mcp['id'])
        changed=store.update_owned(mcp['id'],{**self.payload,'origin':'manual'},'one@example.com',mcp['updatedAt'])
        self.assertEqual(changed['origin'],'mcp')
        # Legacy origin absent stays absent after edit, not rewritten to manual.
        raw=json.loads(self.store_path.read_text())
        legacy={**self.payload,'id':'legacy','createdByEmail':'one@example.com','createdAt':5,'updatedAt':5}
        raw['templates'].append(legacy);self.store_path.write_text(json.dumps(raw))
        changed=store.update_owned('legacy',{**self.payload,'origin':'mcp'},'one@example.com',5)
        self.assertEqual(changed['origin'],'unknown')
        persisted=json.loads(self.store_path.read_text())['templates']
        self.assertNotIn('origin',next(row for row in persisted if row['id']=='legacy'))

if __name__=='__main__':unittest.main()
