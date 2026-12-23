import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.manual_item_prices import router
from app.services.item_price_store import ItemPriceStore, validate_rows
from app.services.manual_item_prices import ManualItemPriceStore, merge_effective_item_prices


class ManualPricesTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = Path(self.temp.name)
        app = FastAPI()
        app.include_router(router)

        @app.middleware('http')
        async def auth(request: Request, call_next):
            role = request.headers.get('X-Test-Role')
            request.state.auth_user = {'role': role, 'email': 'test@example.com'} if role else None
            request.state.server_context = SimpleNamespace(admin_data_dir=self.path / request.headers.get('X-Server-Id', 'pc'))
            return await call_next(request)

        self.client = TestClient(app, headers={'X-Test-Role': 'admin', 'X-Server-Id': 'pc'})
        self.base = dict(registryName='IC2:cell', meta=3, flags=['META'], nbt=None, price=17, expected_revision=0)

    def tearDown(self):
        self.temp.cleanup()

    def save(self, payload=None):
        return self.client.post('/api/admin/manual-item-prices', json=payload or self.base)

    def test_api_durable_server_scoped_pending_exact_and_revoke(self):
        imported = ItemPriceStore(self.path / 'pc')
        rows = validate_rows([
            {'registryName': 'IC2:cell', 'meta': 0, 'flags': [], 'price': 2},
            {'registryName': 'IC2:cell', 'meta': 3, 'flags': ['META'], 'price': 3},
            {'registryName': 'IC2:cell', 'meta': 4, 'flags': ['META'], 'price': 4},
        ])
        imported.import_rows(rows, 'replace', 0)
        first = self.save()
        self.assertEqual(first.status_code, 200, first.text)
        data = first.json()
        change = data['changes'][0]
        self.assertEqual(change['basePrice'], 3)
        self.assertNotIn('email', str(data))
        self.assertEqual(data['revision'], 1)
        self.assertEqual(ManualItemPriceStore(self.path / 'pc').read(), data)
        self.assertEqual(imported.read()['prices'], rows)
        merged = merge_effective_item_prices(imported.read(), data)
        self.assertEqual([x['price'] for x in merged['prices']], [2, 4, 17])
        mobile = self.client.get('/api/manual-item-prices', headers={'X-Server-Id':'mobile'}).json()
        self.assertEqual(mobile['prices'], [])
        self.assertEqual(self.save().status_code, 409)
        updated = self.save({**self.base, 'price': 21, 'expected_revision': 1}).json()
        self.assertEqual(updated['changes'][0]['id'], change['id'])
        self.assertEqual(updated['changes'][0]['basePrice'], 3)
        revoked = self.client.delete(f'/api/admin/manual-item-prices/{change["id"]}?expected_revision=2')
        self.assertEqual(revoked.status_code, 200, revoked.text)
        self.assertEqual(revoked.json()['prices'], [])
        self.assertEqual(imported.read()['prices'], rows)

    def test_invalid_and_unauthorized_requests_do_not_write(self):
        self.assertEqual(self.client.get('/api/manual-item-prices', headers={'X-Test-Role': ''}).status_code, 401)
        self.assertEqual(self.client.post('/api/admin/manual-item-prices', headers={'X-Test-Role': 'moderator'}, json=self.base).status_code, 403)
        for override in ({'flags': []}, {'price': 0}, {'price': True}, {'meta': -1}, {'meta': '*'}, {'nbt': '{x:1}'}, {'flags': ['META', 'NBT']}):
            self.assertEqual(self.save({**self.base, **override}).status_code, 422, override)
        self.assertFalse((self.path / 'pc' / 'manual_item_prices.json').exists())

    def test_normalized_nbt_identity_does_not_replace_other_variants(self):
        imported = ItemPriceStore(self.path / 'pc')
        rows = validate_rows([
            {'registryName': 'IC2:cell', 'meta': 3, 'flags': ['META', 'NBT'], 'nbt': '{text: "A B",}', 'price': 3},
            {'registryName': 'IC2:cell', 'meta': 3, 'flags': ['META', 'NBT'], 'nbt': '{text:"AB"}', 'price': 8},
        ])
        imported.import_rows(rows, 'replace', 0)
        data = self.save({**self.base, 'flags': ['NBT','META'], 'nbt': '{text:"A B"}'}).json()
        self.assertEqual(data['changes'][0]['basePrice'], 3)
        self.assertEqual([x['price'] for x in merge_effective_item_prices(imported.read(), data)['prices']], [8, 17])


if __name__ == '__main__':
    unittest.main()
