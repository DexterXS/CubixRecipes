import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore
from app.services.server_recipe_lookup import lookup_server_output,lookup_server_output_counts
from app.tests.test_server_recipe_snapshots import summary,detail

class ServerLookupTests(unittest.TestCase):
    def test_batch_and_single_only_current_snapshot_safe_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            ctx=SimpleNamespace(admin_data_dir=Path(tmp))
            store=ServerRecipeSnapshotStore(ctx.admin_data_dir)
            raws=['<minecraft:stone>','<minecraft:iron>','<minecraft:stone:1>','<minecraft:stone:*>','<minecraft:stone>.withTag({foo:1})']
            self.assertTrue(all(v is None for v in lookup_server_output_counts(ctx,raws).values()))
            row=summary();another=summary('two',damage=1)
            store.append_batch('run-1','minecraft:crafting','2026-12-23T07:00:00Z',2,0,[row,another])
            self.assertIsNone(lookup_server_output(ctx,raws[0])['server_total'])
            store.append_details('run-1',[detail(row,0)])
            store.finalize('run-1')
            self.assertEqual(list(lookup_server_output_counts(ctx,raws).values()),[1,0,1,None,None])
            result=lookup_server_output(ctx,raws[0]);self.assertEqual(result['server_total'],1);self.assertEqual(result['server_matches'][0]['run_id'],'run-1');self.assertTrue(result['server_matches'][0]['has_detail'])
            self.assertEqual(lookup_server_output(ctx,raws[4]),{'server_total':None,'server_matches':[]})
            self.assertIsNone(lookup_server_output(ctx,'<minecraft:stone:99999999999999999999>')['server_total'])
            self.assertIsNone(lookup_server_output(SimpleNamespace(admin_data_dir=Path(tmp)/'mobile'),raws[0])['server_total'])


class ServerLookupRouteTests(unittest.TestCase):
    def test_existing_search_returns_separate_server_evidence(self):
        import os
        from unittest.mock import PropertyMock,patch
        from fastapi.testclient import TestClient
        from app.api.routes import create_app
        from app.auth.service import AuthService,PublicUser
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp); admin=path/'.cubixrecipes_admin';admin.mkdir()
            (admin/'servers.json').write_text('[{"id":"hitech","name":"PC"},{"id":"mobile","name":"Mobile"}]')
            env={'DATABASE_URL':f'sqlite:///{path}/users.db','AUTH_SESSION_SECRET':'test-secret','CUBIXRECIPES_DATA_DIR':str(path)}
            with patch.dict(os.environ,env):
                app=create_app(config_path=str(path/'cubixrecipes.config.json'))
                store=ServerRecipeSnapshotStore(admin/'servers'/'hitech')
                row=summary('ender','minecraft:ender_chest');store.append_batch('run','minecraft:crafting','2026-12-23T07:00:00Z',1,0,[row]);store.finalize('run')
                user=PublicUser(1,'one@example.com',None,None,'admin',False)
                with patch.object(AuthService,'get_user',return_value=user),patch.object(AuthService,'is_configured',new_callable=PropertyMock,return_value=True),patch('app.api.routes._get_request_session',return_value={'user_id':1}),TestClient(app,base_url='https://testserver') as client:
                    p={'output_item_raw':'<minecraft:ender_chest>'};h={'X-Server-Id':'hitech'}
                    result=client.post('/api/recipes/search',json=p,headers=h)
                    self.assertEqual(result.status_code,200,result.text)
                    self.assertEqual(result.json()['matches'],[])
                    self.assertEqual(result.json()['server_total'],1)
                    self.assertEqual(result.json()['server_matches'][0]['id'],'ender')
                    batch=client.post('/api/recipes/search-batch',json={'output_item_raws':[p['output_item_raw'],'<minecraft:iron>']},headers=h).json()
                    self.assertEqual(batch['matches'][p['output_item_raw']],0)
                    self.assertEqual(batch['server_matches'],{p['output_item_raw']:1,'<minecraft:iron>':0})
                    other=client.post('/api/recipes/search',json=p,headers={'X-Server-Id':'mobile'}).json()
                    self.assertIsNone(other['server_total'])
                    self.assertEqual(other['server_matches'],[])
