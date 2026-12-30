from __future__ import annotations

import io
import json
import sqlite3
import zipfile
from types import SimpleNamespace
from PIL import Image

from app.services.nei3d_appearance import analyze
from app.services.nei3d_appearance_index import build,get_detail,active_appearance,CACHE,_identity_rows,_summary
from app.services.nei3d_bundle import Nei3DBundleStore
from app.services.recipe_face_color_review import face_color_guidance,review_face_colors
from app.services.resource_enrichment import icon_evidence
from app.services.resource_visual_similarity import palette_signature,visual_similarity


def png(rgb):
    out=io.BytesIO();Image.new('RGBA',(16,16),rgb).save(out,format='PNG');return out.getvalue()


def fixture():
    colors={'right':(255,0,0,255),'left':(0,255,0,255),'top':(0,0,255,255),'bottom':(255,255,0,255),'front':(255,140,0,255),'back':(140,0,255,255)}
    files={'textures/'+key+'.png':png(value) for key,value in colors.items()}
    asset={'kind':'cube','faces':['textures/'+k+'.png' for k in colors]}
    return asset,files


def test_six_directions_not_isometric_and_cube_shape():
    a,f=fixture();v=analyze(a,f.__getitem__)
    expected={'right':'red','left':'green','top':'blue','bottom':'yellow','front':'orange','back':'purple'}
    assert v['geometry_type']=='cube_like' and v['dimensions']==[1,1,1]
    for key,color in expected.items():
        face=v['faces'][key];assert face['palette'][0]['color']==color,(key,face)
        assert face['palette'][0]['share']==1 and face['coverage']==1
    assert v['translucent_share']==0


def test_alpha_occlusion_and_flat_not_six_fake_faces():
    a,f=fixture();f['textures/front.png']=png((255,140,0,0));v=analyze(a,f.__getitem__)
    assert v['geometry_type']=='cube_like'
    # Transparent near surface reveals actual rear texture.
    assert v['faces']['front']['palette'][0]['color']=='purple'
    flat=analyze({'kind':'sprite','texture':'textures/back.png'},f.__getitem__)
    assert flat['geometry_type']=='flat' and flat['faces']=={} and flat['dimensions'] is None
    assert flat['palette'][0]['color']=='purple'
    f['textures/front.png']=png((255,140,0,118));glass=analyze(a,f.__getitem__)
    assert glass['faces']['front']['translucent_share']==1
    assert glass['faces']['front']['palette'][0]['color']=='orange'


def test_directional_similarity_and_search_tags():
    a,f=fixture();one=_summary(analyze(a,f.__getitem__));a['faces'][4],a['faces'][5]=a['faces'][5],a['faces'][4]
    two=_summary(analyze(a,f.__getitem__))
    assert palette_signature(one)!=palette_signature(two)
    assert visual_similarity(one,one)[0]>visual_similarity(one,two)[0]
    base={'tags':[],'provenance':{}}
    enriched=icon_evidence(base,one)
    assert 'geometry:cube_like' in enriched['tags'] and 'face_front:orange' in enriched['tags'] and 'face_top:blue' in enriched['tags']


def make_store(root,version,asset,files):
    store=Nei3DBundleStore(root/'nei3d');path=store.versions/version;path.mkdir(parents=True)
    (path/'ready.json').write_text('{}')
    (path/'published-index.json').write_text(json.dumps({'version':version,'rows':[['<test:a>',1,0,0,0,48,1],['<test:a:1>',2,0,0,0,48,2],['<test:a>.withTag({x:1})',3,0,0,0,48,1],['<test:a>.withTag({x:2})',4,0,0,0,48,2],['<test:ambiguous>',5,0,0,0,48,1],['<test:ambiguous>',6,0,0,0,48,2]]}))
    db=sqlite3.connect(path/'index.sqlite');db.execute('CREATE TABLE assets(idx INTEGER PRIMARY KEY,payload TEXT)');db.executemany('INSERT INTO assets VALUES(?,?)',[(1,json.dumps(asset)),(2,json.dumps({'kind':'sprite','texture':'textures/back.png'}))]);db.commit();db.close()
    with zipfile.ZipFile(path/'bundle.zip','w') as archive:
        for k,v in files.items():archive.writestr(k,v)
    (store.root/'active.json').write_text(json.dumps({'version':version}))
    return store,path


def test_active_index_exact_nbt_ambiguity_resume_and_server_isolation(tmp_path):
    a,f=fixture();version='a'*24;store,path=make_store(tmp_path/'hitech',version,a,f)
    state={'records':{},'identity':{},'meta':{}};build(store,version,state)
    assert state['meta']['status']=='complete' and state['meta']['total']==4
    assert state['meta']['observed']==4 and state['meta']['six_faces']==2
    assert '<test:ambiguous>' not in state['records']
    assert get_detail(state,'<test:a>.withTag({x:1})')['geometry_type']=='cube_like'
    assert get_detail(state,'<test:a>.withTag({x:2})')['geometry_type']=='flat'
    assert get_detail(state,'<test:a>.withTag({x:3})') is None
    assert get_detail(state,'<test:a:1>')['faces']=={}
    stamp=(path/CACHE).stat().st_mtime_ns
    second={'records':{},'identity':{},'meta':{}};build(store,version,second)
    assert second['records']==state['records'] and (path/CACHE).stat().st_mtime_ns==stamp
    assert active_appearance(SimpleNamespace(admin_data_dir=tmp_path/'mobile')) is None
    # Staged/another archive is not read even with a known version name.
    assert store.active_version()==version
    try:store.require_active('b'*24)
    except KeyError:pass
    else:raise AssertionError('staged version accepted')


def test_hypercube_checks_all_six_corresponding_sides():
    a,f=fixture();detail=analyze(a,f.__getitem__)
    class Catalog:
        enrichment={'status':'complete'}
        def _find(self,raw):return raw,(SimpleNamespace(has_nbt=False),{'raw':raw})
        def appearance_detail(self,raw):return detail
    c=Catalog();g=face_color_guidance(c,'<test:a>',{'form':'block'},'block')
    assert g['status']=='observed_model' and g['unobserved']==[]
    spec=SimpleNamespace(output_raw='<test:a>',recipe_type='hypercube',matrix=[['<test:b>']*3 for _ in range(18)])
    report=review_face_colors(c,spec,{'form':'block'},'block')
    assert all(v['basis']=='corresponding_model_direction' and v['compared_cells']==9 and v['low_overlap_cells']==0 for v in report['face_reviews'].values())


def test_resource_catalog_uses_active_model_for_profile_and_filter(tmp_path):
    from app.items.item_catalog import ItemCatalogEntry
    from app.services.resource_catalog import ResourceCatalog
    from app.storage.zs_storage import ZsStorage
    import time
    a,f=fixture();root=tmp_path/'hitech';store,_=make_store(root,'c'*24,a,f)
    scripts=root/'scripts';scripts.mkdir();storage=ZsStorage(scripts);storage.scan()
    entry=lambda raw,meta:ItemCatalogEntry('test:a','test:a',None,meta,False,'Test',raw=raw)
    ctx=SimpleNamespace(server_id='hitech',admin_data_dir=root,storage=storage,item_catalog_service=SimpleNamespace(entries=[entry('<test:a>',0),entry('<test:a:1>',1)]))
    for _ in range(100):
        _,meta,_=active_appearance(ctx)
        if meta['status']=='complete':break
        time.sleep(.02)
    assert meta['status']=='complete',meta
    catalog=ResourceCatalog(ctx)
    assert catalog.profile('<test:a>')['global']['appearance']['faces']['front']['palette'][0]['color']=='orange'
    assert catalog.profile('<test:a:1>')['global']['appearance']['geometry_type']=='flat'
    assert catalog.search(tag='face_top:blue')['total']==1
    assert catalog.search(tag='geometry:flat')['total']==1
    assert catalog.search()['coverage']['enrichment']['source']=='nei3d'
