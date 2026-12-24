import json
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from app.indexer.itempanel_icon_catalog import ItemPanelIconCatalog, ItemPanelIconEntry
from app.services.resource_icon_enrichment import resource_icon_observations, _states, _lock, _decode_page
from app.services.resource_icon_semantics import read_icon_semantics
from app.services.mod_icon_atlas_service import ModIconAtlasService


def entry(raw, key, meta=0, nbt=False):
    return SimpleNamespace(raw=raw, canonical_key=key, key=key.lower(), display_ru=key.split(':')[1], display_en='', meta=meta, has_nbt=nbt, nbt_raw='{}' if nbt else None)


class ResourceIconEnrichmentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.catalog = ItemPanelIconCatalog(self.root/'none.csv', self.root)
        self.context = SimpleNamespace(admin_data_dir=self.root, itempanel_icon_catalog=self.catalog)
        self.entries = [
            entry('<mod:plate>', 'mod:plate'),
            entry('<mod:plate:1>', 'mod:plate',1),
            entry('<mod:plate:2>.withTag({})','mod:plate',2,True),
            entry('<mod:bad>', 'mod:bad'),
            entry('<mod:direct>', 'mod:direct'),
            entry('<mod:unqualified>', 'mod:unqualified'),
            entry('<MOD:Collision>','MOD:Collision'),
            entry('<mod:collision>','mod:collision'),
        ]
        self.context.item_catalog_service = SimpleNamespace(entries=self.entries,last_cache_fingerprint='catalog-v1')
        self.revision = 'rev-one'
        self.store = SimpleNamespace(read_current_revision=lambda:self.revision,read_json=lambda rev,name:self.index(rev))
        self.read_page = Mock(side_effect=lambda page,revision:self.page(revision))
        self.context.atlas_revision_service = SimpleNamespace(store=self.store, read_page=self.read_page)
        # Exact and unqualified original art files (three distinct visible colors).
        image=self.catalog._encode_rgba_png(4,4,bytes([230,130,40,255]*10+[225,125,35,255]*3+[240,140,45,255]*3))
        (self.root/'icon.png').write_bytes(image)
        self.catalog.entries_by_key[('mod:direct',0)]=ItemPanelIconEntry('mod:direct',0,'Direct','icon.png')
        self.catalog.entries_by_key[('mod:unqualified',None)]=ItemPanelIconEntry('mod:unqualified',None,'Unqualified','icon.png')

    def tearDown(self):
        with _lock:
            _states.pop(str(self.root.resolve()),None)
        self.temp.cleanup()

    def page(self,revision):
        # Left 4 pixels red/green, right 4 blue.
        a = [255,0,0,255] if revision=='rev-one' else [0,255,0,255]
        pixels=bytes((a*4+[0,0,255,255]*4)*4)
        return self.catalog._encode_rgba_png(8,4,pixels)

    def index(self,rev):
        def candidate(raw,meta,x,source='primary',quality='good'):
            return {'raw':raw,'meta':meta,'x':x,'y':0,'w':4,'h':4,
                    'size':32,'source':source,'page':'page.png','quality':quality,'revision':rev}
        return {'revision':rev,'candidates':[
            candidate('<mod:plate>',0,0),
            candidate('<mod:plate:1>',1,4,'zip','good_icon'),
            candidate('<mod:plate:2>.withTag({})',2,0),
            candidate('<mod:bad>',0,0,quality='question'),
            candidate('<mod:collision>',0,0),
        ]}

    def wait(self):
        until=time.monotonic()+4
        while time.monotonic()<until:
            rows,status=resource_icon_observations(self.context)
            if status['status'] in {'complete','error'}:
                self.assertEqual(status['status'],'complete',status)
                return rows,status
            time.sleep(.01)
        self.fail('enrichment did not complete')

    def test_exact_primary_fallback_and_base_are_distinct(self):
        rows,status=self.wait()
        self.assertEqual(status['processed'],len(self.entries))
        self.assertEqual(status['observed'],2)
        self.assertEqual(status['fallback'],3)
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'red')
        self.assertEqual(rows['<mod:plate>']['source'],'nei_icon_exact')
        self.assertEqual(rows['<mod:plate:1>']['palette'][0]['color'],'blue')
        self.assertEqual(rows['<mod:plate:1>']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:direct>']['source'],'nei_icon_exact')
        self.assertEqual(rows['<mod:unqualified>']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:plate:2>.withTag({})']['source'],'nei_icon_fallback')
        self.assertNotIn('<mod:bad>',rows)
        self.assertNotIn('<MOD:Collision>',rows)
        self.assertNotIn('<mod:collision>',rows)
        self.assertEqual(self.read_page.call_count,1)

    def test_persistent_checkpoint_and_revision_change(self):
        rows,_=self.wait()
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'red')
        with _lock:
            _states.pop(str(self.root.resolve()),None)
        self.read_page.reset_mock()
        rows,_=self.wait()
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'red')
        self.read_page.assert_not_called()
        self.revision='rev-two'
        rows,_=self.wait()
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'green')
        self.read_page.assert_called_once_with('page.png','rev-two')

    def test_missing_page_does_not_finalize_and_retries(self):
        self.read_page.side_effect=lambda *args:None
        until=time.monotonic()+3
        while time.monotonic()<until:
            _,status=resource_icon_observations(self.context)
            if status['status']=='error':
                break
            time.sleep(.01)
        self.assertEqual(status['status'],'error')
        self.assertFalse((self.root/'resource_icon_observations.json').exists())
        with _lock:
            _states[str(self.root.resolve())].updated-=31
        self.read_page.side_effect=lambda page,revision:self.page(revision)
        rows,status=self.wait()
        self.assertEqual(status['status'],'complete')
        self.assertIn('<mod:plate>',rows)

    def test_failed_primary_page_is_not_reinflated_after_fallback(self):
        def index(rev):
            candidates=[]
            for raw,meta,x in (('<mod:plate>',0,0),('<mod:plate:1>',1,4)):
                for source,page in (('primary','primary.png'),('zip','fallback.png')):
                    candidates.append({'raw':raw,'meta':meta,'x':x,'y':0,'w':4,'h':4,
                                       'size':32,'source':source,'page':page,'quality':'good','revision':rev})
            return {'revision':rev,'candidates':candidates}
        self.store.read_json=lambda revision,name:index(revision)
        self.read_page.side_effect=lambda page,revision:b'not supported' if page=='primary.png' else self.page(revision)
        rows,status=self.wait()
        self.assertEqual(rows['<mod:plate>']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:plate:1>']['source'],'nei_icon_fallback')
        self.assertEqual([call.args[0] for call in self.read_page.call_args_list],['primary.png','fallback.png'])

    def test_legacy_current_manifest_fallback_and_nbt_display(self):
        # The existing active V2 revision is stale / empty. A real manifest
        # and page in the current ModIconAtlasService must still be observed.
        self.store.read_json=lambda *_:{'revision':self.revision,'candidates':[]}
        self.entries[0].display_ru='Plate'
        self.entries[2].display_ru='NBT Plate'
        atlas_dir=self.root/'mod_icon_atlases';atlas_dir.mkdir()
        page='mod-icons-x32-1.png'
        (atlas_dir/page).write_bytes(self.page('rev-one'))
        def icon(name,x):
            return {'modid':'mod','iconName':name,'key':'mod/'+name,'size':32,
                    'atlasFile':page,'page':1,'x':x,'y':0,'w':4,'h':4,
                    'quality':'good_icon','coordinateSpace':'pixel'}
        manifest={'revision':'legacy-v1','atlases':[{'file':page,'url':'/api/mod-icons/atlases/'+page,
                    'columns':2,'rows':1,'tileSize':4,'atlasWidth':8,'atlasHeight':4,'coordinateSpace':'pixel'}],
                  'entries':{'x32':{'plate':icon('Plate',0),'tagged':icon('NBT Plate',4)}}}
        (atlas_dir/'mod-icons-atlas.json').write_text(json.dumps(manifest),encoding='utf-8')
        self.context.mod_icon_atlas_service=ModIconAtlasService(self.root/'archives',atlas_dir)
        rows,status=self.wait()
        self.assertEqual(rows['<mod:plate>']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'red')
        self.assertEqual(rows['<mod:plate:2>.withTag({})']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:plate:2>.withTag({})']['palette'][0]['color'],'blue')
        self.assertEqual(rows['<mod:plate>']['icon_binding'],'legacy_display_fallback')
        self.assertGreaterEqual(status['diagnostics']['legacy_fallback_mappings'],2)
        self.assertEqual(status['diagnostics']['pages_decoded'],2)
        self.read_page.assert_not_called()
        # Current manifest revision changed without changing Atlas v2.
        manifest['revision']='legacy-v2'
        manifest['entries']['x32']['plate']['x']=4
        (atlas_dir/'mod-icons-atlas.json').write_text(json.dumps(manifest),encoding='utf-8')
        rows,status=self.wait()
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'blue')
        self.assertEqual(rows['<mod:plate>']['atlas_revision'],'legacy-v2')

    def test_old_quality_cell_geometry_and_high_meta(self):
        self.entries.append(entry('<mod:large:349525>','mod:large',349525))
        def index(rev):
            return {'revision':rev,'pages':[{'name':'page.png','coordinateSpace':'cell','tileSize':4,
                     'atlasWidth':8,'atlasHeight':4,'padding':0,'spacing':0}],
                'candidates':[
                    {'raw':'<mod:plate:0>','meta':0,'x':0,'y':0,'w':1,'h':1,
                     'size':32,'source':'zip','page':'page.png','revision':rev},
                    {'raw':'<mod:large:349525>','meta':349525,'x':1,'y':0,'w':1,'h':1,
                     'size':32,'source':'primary','page':'page.png','revision':rev,'quality':'good'}
                ]}
        self.store.read_json=lambda revision,name:index(revision)
        rows,status=self.wait()
        self.assertEqual(rows['<mod:plate>']['source'],'nei_icon_fallback')
        self.assertEqual(rows['<mod:plate>']['palette'][0]['color'],'red')
        self.assertEqual(rows['<mod:large:349525>']['source'],'nei_icon_exact')
        self.assertEqual(rows['<mod:large:349525>']['palette'][0]['color'],'blue')
        self.assertEqual(status['diagnostics']['v2_unverified_quality'],1)
        self.assertEqual(status['diagnostics']['pages_decoded'],2)

    def test_explicit_key_meta_and_registry_fallback(self):
        self.entries.extend([
            entry('<AdvancedSolarPanel:BlockAdvSolarPanel:1>','AdvancedSolarPanel:BlockAdvSolarPanel',1),
            entry('<AdvancedSolarPanel:BlockAdvSolarPanel:3>.withTag({})','AdvancedSolarPanel:BlockAdvSolarPanel',3,True),
        ])
        self.store.read_json=lambda *_:{'revision':self.revision,'candidates':[
            {'raw':'advancedsolarpanel:blockadvsolarpanel:1','key':'advancedsolarpanel:blockadvsolarpanel','meta':1,
             'quality':'good','source':'primary','size':32,'page':'page.png','x':4,'y':0,'w':4,'h':4},
            {'raw':'<advancedsolarpanel:blockadvsolarpanel>','key':'advancedsolarpanel:blockadvsolarpanel','meta':0,
             'quality':'good','source':'zip','size':32,'page':'page.png','x':0,'y':0,'w':4,'h':4},
        ]}
        rows,status=self.wait()
        one=rows['<AdvancedSolarPanel:BlockAdvSolarPanel:1>']
        self.assertEqual(one['source'],'nei_icon_fallback')
        self.assertEqual(one['icon_binding'],'display_same_meta_fallback')
        self.assertEqual(one['display_meta'],1)
        self.assertEqual(one['palette'][0]['color'],'blue')
        tagged=rows['<AdvancedSolarPanel:BlockAdvSolarPanel:3>.withTag({})']
        self.assertEqual(tagged['source'],'nei_icon_fallback')
        self.assertEqual(tagged['icon_binding'],'display_registry_fallback')
        self.assertEqual(tagged['display_meta'],1)
        self.assertEqual(tagged['palette'][0]['color'],'blue')
        self.assertEqual(status['diagnostics']['v2_explicit_key_recovered'],1)

    def test_real_bundled_display_palettes_only_when_primary_empty(self):
        # The real static atlas data is shipped compressed within backend,
        # reproducing frontend's exact fallback when current manifest empty.
        self.entries.extend([
            entry('<AdvancedSolarPanel:BlockAdvSolarPanel:1>','AdvancedSolarPanel:BlockAdvSolarPanel',1),
            entry('<cubix_crypto:mining_rig_4_core>','cubix_crypto:mining_rig_4_core')])
        self.store.read_json=lambda *_:{'revision':self.revision,'candidates':[]}
        self.catalog._atlas_manifest={'entries':{}}
        rows,status=self.wait()
        solar=rows['<AdvancedSolarPanel:BlockAdvSolarPanel:1>']
        rig=rows['<cubix_crypto:mining_rig_4_core>']
        self.assertEqual(solar['icon_binding'],'bundled_display_fallback')
        self.assertEqual(solar['source'],'nei_icon_fallback')
        self.assertEqual(solar['palette'][0],{'color':'blue','shade':'dark_blue','hex':'#3d4757','share':.595})
        self.assertEqual(solar['visible_planes']['confidence'],'approximate_medium')
        self.assertEqual(set(solar['visible_planes']['faces']),{'top','view_left','view_right'})
        self.assertEqual(solar['visible_planes']['faces']['top']['palette'][0]['shade'],'dark_blue')
        self.assertNotEqual(solar['visible_planes']['faces']['top']['palette'],
                            solar['visible_planes']['faces']['view_left']['palette'])

        self.assertEqual(rig['palette'][0],{'color':'gray','shade':'dark_gray','hex':'#4b4c4b','share':.551})
        self.assertEqual(status['diagnostics']['bundled_atlas_fallback_mappings'],11690)
        self.read_page.assert_not_called()
        # If any current primary entries exist, frontend uses only that
        # primary manifest (plus V2), not the fallback. No static item mixing.
        self.catalog._atlas_manifest=None
        self.context.item_catalog_service.last_cache_fingerprint='catalog-v2'
        rows,status=self.wait()
        self.assertNotIn('<AdvancedSolarPanel:BlockAdvSolarPanel:1>',rows)
        self.assertNotIn('<cubix_crypto:mining_rig_4_core>',rows)
        self.assertGreater(status['diagnostics']['primary_atlas_primary_mappings'],0)

    def test_bounded_page_decode_rejects_bad_dimensions(self):
        valid=self.page('rev-one')
        self.assertEqual(_decode_page(valid)[:2],(8,4))
        invalid=bytearray(valid)
        invalid[16:20]=(1000000).to_bytes(4,'big')
        self.assertIsNone(_decode_page(bytes(invalid)))


if __name__=='__main__':unittest.main()
