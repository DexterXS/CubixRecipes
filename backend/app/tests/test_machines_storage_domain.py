"""Mechanism catalog shape, atomic mutations, revisions and server isolation."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
import json

import pytest

from app.machines.model import MachineValidationError, validate_template
from app.machines.store import MachineCatalogStore, MachineConflict, MachineStoreError, store_for_context


def template(**changes):
    return {
        'name':'Compressor', 'modId':'IC2', 'description':'', 'status':'active',
        'layout':{'width':320,'height':220},
        'slots': [
            {'id':'in','label':'Input','type':'item','role':'input','x':30,'y':70,'required':True},
            {'id':'out','label':'Output','type':'item','role':'output','x':220,'y':70,'required':True},
            {'id':'energy','label':'Energy','type':'number','role':'parameter','x':120,'y':130,'required':False,'defaultValue':100},
        ],
        'adapter':{'kind':'legacy','template':'mods.ic2.Compressor.addRecipe({out}, {in});'},
        **changes,
    }


def item(code='minecraft:obsidian', count=1):
    return {'type':'item','code':code,'count':count}


def recipe(t, **changes):
    return {'name':'Example','templateId':t['id'],'templateRevision':t['revision'],
            'status':'active','values':{'in':item(), 'out':item('IC2:itemPartAlloy')},**changes}


def test_persistence_cas_stale_recipes_and_rebind(tmp_path):
    store = MachineCatalogStore(tmp_path/'machines.json')
    assert store.read()['revision']==0
    data = store.change(0,'createTemplate',template())
    t=data['templates'][0]
    assert t['revision']==1 and data['revision']==1
    data=store.change(1,'createRecipe',recipe(t))
    r=data['recipes'][0]
    assert r['templateRevision']==1 and r['revision']==1
    assert MachineCatalogStore(store.path).read()==data
    old=store.path.read_bytes()
    with pytest.raises(MachineConflict):
        store.change(1,'updateTemplate',{**t,'name':'Old update'})
    assert store.path.read_bytes()==old
    data=store.change(2,'updateTemplate',{**t,'name':'Compressor v2'})
    assert data['templates'][0]['revision']==2
    assert data['recipes'][0]==r
    with pytest.raises(MachineConflict):
        store.change(3,'updateRecipe',{**r,'name':'Stale'})
    data=store.change(3,'updateRecipe',{**r,'templateRevision':2})
    assert data['recipes'][0]['revision']==2
    data=store.change(4,'archiveTemplate',{'id':t['id'],'revision':2})
    assert data['templates'][0]['status']=='archived'
    with pytest.raises(MachineConflict):
        store.change(5,'createRecipe',recipe(data['templates'][0]))
    assert len(store.read()['recipes'])==1


def test_import_collision_is_atomic_and_legacy_review_only(tmp_path):
    store=MachineCatalogStore(tmp_path/'machines.json')
    t={**template(),'id':'old','revision':1}
    data=store.change(0,'importCatalog',{'templates':[t],'recipes':[]})
    before=store.path.read_bytes()
    with pytest.raises(MachineConflict):
        store.change(1,'importCatalog',{'templates':[t,{**t,'id':'new'}],'recipes':[]})
    assert store.path.read_bytes()==before
    assert data['templates'][0]['adapter']['kind']=='legacy'


def test_validation_rejects_bad_slots_values_and_links(tmp_path):
    t=template()
    with pytest.raises(MachineValidationError):
        validate_template({**t,'slots':[t['slots'][0],t['slots'][0]]}, require_identity=False)
    with pytest.raises(MachineValidationError):
        validate_template({**t,'slots':[{**t['slots'][0],'next':'out'},{**t['slots'][1],'next':'in'}]}, require_identity=False)
    with pytest.raises(MachineValidationError):
        validate_template({**t,'slots':[{**t['slots'][0],'x':float('nan')}]}, require_identity=False)
    store=MachineCatalogStore(tmp_path/'machines.json')
    row=store.change(0,'createTemplate',t)['templates'][0]
    for values in ({'bad':item()},{'energy':True},{'out':item('IC2:item:*')},{'out':item('bad;command')},{'out':item(count=0)}):
        with pytest.raises(MachineValidationError):
            store.change(1,'createRecipe',recipe(row,values=values))
    data=store.change(1,'createRecipe',recipe(row,values={}))
    assert data['recipes'][0]['values']=={}  # incomplete draft may be saved
    assert data['revision']==2


def test_cross_process_revision_race_and_corrupt_file(tmp_path):
    path=tmp_path/'machines.json'
    store=MachineCatalogStore(path)
    def create(i):
        try:return MachineCatalogStore(path).change(0,'createTemplate',template(name=str(i)))
        except MachineConflict:return None
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(create,range(2)))
    assert sum(x is not None for x in results)==1
    path.write_text('{broken')
    before=path.read_bytes()
    with pytest.raises(MachineStoreError): store.change(1,'createTemplate',template())
    assert path.read_bytes()==before


def test_context_server_separation_and_unavailable_volume(tmp_path,monkeypatch):
    pc=store_for_context(SimpleNamespace(admin_data_dir=tmp_path/'servers'/'hitech'))
    mobile=store_for_context(SimpleNamespace(admin_data_dir=tmp_path/'servers'/'hitech-mobile'))
    pc.change(0,'createTemplate',template())
    assert len(pc.read()['templates'])==1 and mobile.read()['templates']==[]
    monkeypatch.setenv('RAILWAY_PROJECT_ID','test')
    monkeypatch.setenv('RAILWAY_VOLUME_MOUNT_PATH',str(tmp_path/'missing'))
    with pytest.raises(MachineStoreError): store_for_context(SimpleNamespace(admin_data_dir=tmp_path/'servers'/'hitech'))


def test_verified_binding_cannot_be_forged(tmp_path):
    from app.machines.adapters import adapter_catalog
    verified=next(t for t in adapter_catalog() if t['adapter']['operationId']=='ic2.compressor')
    raw={k:v for k,v in verified.items() if k not in {'id','revision'}}
    store=MachineCatalogStore(tmp_path/'machines.json')
    for bad in (
        {**raw,'modId':'different-mod'},
        {**raw,'adapter':{**raw['adapter'],'template':'print("injected");'}},
        {**raw,'slots':[{**raw['slots'][0],'required':False},*raw['slots'][1:]]},
    ):
        with pytest.raises(MachineValidationError):
            store.change(0,'createTemplate',bad)
        assert not store.path.exists()
    saved=store.change(0,'createTemplate',raw)
    assert saved['templates'][0]['adapter']['kind']=='verified'
