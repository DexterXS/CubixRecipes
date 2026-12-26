"""Presentation-only NEI machine item references must never change exports."""
import pytest

from app.machines.adapters import adapter_catalog
from app.machines.model import MachineValidationError, validate_template
from app.machines.store import MachineCatalogStore, MachineConflict
from app.tests.test_machines_storage_domain import template, recipe, item
from app.tests.test_machines_api import client


def binding(code='IC2:blockMachine:5', **extra):
    return {'type':'item','code':code,'count':1,**extra}


def test_absent_legacy_binding_stays_absent_and_explicit_null_roundtrips(tmp_path):
    store=MachineCatalogStore(tmp_path/'catalog.json')
    data=store.change(0,'createTemplate',template())
    row=data['templates'][0]
    assert 'machineItem' not in row
    assert 'machineItem' not in MachineCatalogStore(store.path).read()['templates'][0]
    data=store.change(1,'updateTemplate',{**row,'machineItem':None})
    assert data['templates'][0]['machineItem'] is None
    assert MachineCatalogStore(store.path).read()==data
    data=store.change(2,'updateTemplate',{**data['templates'][0],'machineItem':binding(nbt='{display:{Name:"Fixture"}}')})
    assert data['templates'][0]['machineItem']==binding(nbt='{display:{Name:"Fixture"}}')
    imported={**template(machineItem=binding()),'id':'imported','revision':1}
    data=store.change(3,'importCatalog',{'templates':[imported],'recipes':[]})
    assert data['templates'][-1]['machineItem']==binding()


@pytest.mark.parametrize('bad', [
    binding('IC2:blockMachine:*'),binding('IC2:blockMachine:32767'),
    binding('IC2:blockMachine:032767'),binding('ore:compressor'),
    binding('liquid:water'),binding(count=2),binding(count=True),
    {'type':'fluid','code':'water','count':1},
    {'type':'item','code':'IC2:blockMachine','count':1,'unknown':True},
    {'type':'item','code':'invalid','count':1},
])
def test_bad_machine_binding_rejected(bad):
    with pytest.raises(MachineValidationError):
        validate_template(template(machineItem=bad),require_identity=False)


def test_presentation_change_keeps_current_recipe_valid_and_old_stale_recipe_untouched(tmp_path):
    store=MachineCatalogStore(tmp_path/'catalog.json')
    data=store.change(0,'createTemplate',template());row=data['templates'][0]
    data=store.change(1,'createRecipe',recipe(row,name='old recipe'))
    stale=data['recipes'][0]
    # A previous semantic schema change made this recipe stale.
    data=store.change(2,'updateTemplate',{**row,'name':'New layout'});row=data['templates'][0]
    data=store.change(3,'createRecipe',recipe(row,name='current recipe'))
    current=data['recipes'][-1]
    revision_before=data['revision']; row_before=row
    data=store.change(revision_before,'updateTemplate',{**row,'machineItem':binding()})
    row=data['templates'][0]
    assert row['revision']==row_before['revision']+1
    assert data['revision']==revision_before+1
    assert data['recipes'][0]==stale
    assert data['recipes'][-1]=={**current,'templateRevision':row['revision']}
    # Old versions still cannot bypass either CAS guard.
    with pytest.raises(MachineConflict):
        store.change(revision_before,'updateTemplate',{**row_before,'machineItem':None})
    with pytest.raises(MachineConflict):
        store.change(data['revision'],'updateTemplate',{**row_before,'machineItem':None})
    # Explicit clear, then return to automatic (field absent), preserve recipes.
    data=store.change(data['revision'],'updateTemplate',{**row,'machineItem':None})
    row=data['templates'][0]
    assert row['machineItem'] is None
    assert data['recipes'][-1]=={**current,'templateRevision':row['revision']}
    data=store.change(data['revision'],'updateTemplate',{k:v for k,v in row.items() if k!='machineItem'})
    row=data['templates'][0]
    assert 'machineItem' not in row
    assert data['recipes'][-1]=={**current,'templateRevision':row['revision']}
    assert data['recipes'][0]==stale
    # Actual schema edits remain stale even if an icon changes simultaneously.
    changed={**row,'machineItem':binding(),'slots':row['slots']+[{'id':'extra','type':'number','role':'parameter','x':0,'y':0,'required':False,'label':'New field'}]}
    previous=data['recipes'][-1]
    data=store.change(data['revision'],'updateTemplate',changed)
    assert data['recipes'][-1]==previous
    assert previous['templateRevision']!=data['templates'][0]['revision']


def test_machine_item_edit_protects_initial_legacy_from_private_cleanup(tmp_path):
    store=MachineCatalogStore(tmp_path/'catalog.json')
    original={**template(),'id':'legacy_'+'f'*24,'revision':1}
    data=store.change(0,'importCatalog',{'templates':[original],'recipes':[]})
    row=data['templates'][0]
    store.change(1,'updateTemplate',{**row,'machineItem':binding()})
    assert store.archive_initial_legacy([row['id']])=={'requested':1,'archived':0,'skipped':1}


def test_api_preview_old_and_new_machine_binding_same_code(tmp_path):
    c=client(tmp_path);h={'x-user':'editor','X-Server-Id':'pc'}
    preset=next(t for t in adapter_catalog() if t['adapter']['operationId']=='ic2.compressor')
    raw={k:v for k,v in preset.items() if k not in {'id','revision','machineItem'}}
    data=c.patch('/api/machines',headers=h,json={'revision':0,'action':'createTemplate','value':raw}).json()
    old=data['templates'][0]
    assert 'machineItem' not in old
    vals={'input':item('minecraft:stone'),'output':item('minecraft:dirt')}
    before=c.post('/api/machines/preview',headers=h,json={'template':old,'values':vals})
    assert before.status_code==200,before.text
    data=c.patch('/api/machines',headers=h,json={'revision':data['revision'],'action':'updateTemplate','value':{**old,'machineItem':binding()}}).json()
    current=data['templates'][0]
    after=c.post('/api/machines/preview',headers=h,json={'template':current,'values':vals})
    assert after.status_code==200,after.text
    assert before.json()['code']==after.json()['code']
    assert c.post('/api/machines/preview',headers=h,json={'template':old,'values':vals}).status_code==409


def test_layout_dimensions_and_slot_geometry_labels_keep_current_recipe_usable(tmp_path):
    store=MachineCatalogStore(tmp_path/'catalog.json')
    data=store.change(0,'createTemplate',template()); row=data['templates'][0]
    data=store.change(1,'createRecipe',recipe(row,name='old recipe'))
    stale=data['recipes'][0]
    # Actual default change should make existing recipe stale.
    slots=[{**s,'defaultValue':300} if s['id']=='energy' else s for s in row['slots']]
    data=store.change(2,'updateTemplate',{**row,'slots':slots});row=data['templates'][0]
    assert data['recipes'][0]==stale
    data=store.change(3,'createRecipe',recipe(row,name='current recipe')); current=data['recipes'][-1]
    # Separate edits (drag, label, resize), combined edit and icon changes.
    for changes in (
        lambda r: {'slots':[{**s,'x':s['x']+1,'y':s['y']+1} for s in r['slots']]},
        lambda r: {'slots':[{**s,'label':s['label']+' (new)'} for s in r['slots']]},
        lambda r: {'layout':{'width':500,'height':350}},
        lambda r: {'layout':{'width':600,'height':500}, 'machineItem':binding(), 'slots':[{**s,'x':s['x']+5,'label':'Renamed '+s['label']} for s in r['slots']]},
    ):
        before=data
        data=store.change(data['revision'],'updateTemplate',{**row,**changes(row)})
        previous=row;row=data['templates'][0]
        assert row['revision']==previous['revision']+1
        assert data['revision']==before['revision']+1
        assert data['recipes'][0]==stale
        assert data['recipes'][-1]=={**current,'templateRevision':row['revision']}
        with pytest.raises(MachineConflict):
            store.change(before['revision'],'updateTemplate',previous)
        with pytest.raises(MachineConflict):
            store.change(data['revision'],'updateTemplate',previous)
        assert store.read()==data
    # Current draft can continue editing with same recipe revision, only its pin updated.
    data=store.change(data['revision'],'updateRecipe',{**data['recipes'][-1],'name':'Edited recipe'})
    assert data['recipes'][-1]['revision']==current['revision']+1


@pytest.mark.parametrize('semantic_changes',[
    lambda r:{'modId':'OtherMod'},
    lambda r:{'adapter':{'kind':'legacy','template':'opaque();'}},
    lambda r:{'slots':[{**s,'required':False} if s['id']=='in' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'role':'parameter'} if s['id']=='in' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'id':'new_input'} if s['id']=='in' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'type':'text','defaultValue':None} if s['id']=='energy' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'defaultValue':200} if s['id']=='energy' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'next':'out'} if s['id']=='in' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'separator':';'} if s['id']=='in' else s for s in r['slots']]},
    lambda r:{'slots':[{**s,'options':['b']} if s['id']=='choice' else s for s in r['slots']]},
])
def test_semantic_edits_with_geometry_change_still_need_rebind(tmp_path,semantic_changes):
    store=MachineCatalogStore(tmp_path/'catalog.json')
    base=template()
    base['slots'].append({'id':'choice','label':'Choice','type':'select','role':'parameter','x':30,'y':170,'required':False,'options':['a']})
    data=store.change(0,'createTemplate',base);row=data['templates'][0]
    data=store.change(1,'createRecipe',recipe(row));previous=data['recipes'][0]
    geom={**row,'layout':{'width':640,'height':480},'machineItem':binding()}
    data=store.change(2,'updateTemplate',{**geom,**semantic_changes(geom)})
    assert data['recipes'][0]==previous
    assert data['templates'][0]['revision']==row['revision']+1
    with pytest.raises(MachineConflict):
        store.change(3,'updateRecipe',previous)


def test_api_layout_label_change_preserves_verified_export_and_recipe_pin(tmp_path):
    c=client(tmp_path);h={'x-user':'editor','X-Server-Id':'pc'}
    preset=next(t for t in adapter_catalog() if t['adapter']['operationId']=='ic2.compressor')
    raw={k:v for k,v in preset.items() if k not in {'id','revision','machineItem'}}
    data=c.patch('/api/machines',headers=h,json={'revision':0,'action':'createTemplate','value':raw}).json()
    old=data['templates'][0]
    vals={'input':item('minecraft:stone'),'output':item('minecraft:dirt')}
    before=c.post('/api/machines/preview',headers=h,json={'template':old,'values':vals})
    assert before.status_code==200,before.text
    data=c.patch('/api/machines',headers=h,json={'revision':data['revision'],'action':'createRecipe','value':recipe(old,values=vals)}).json()
    saved=data['recipes'][0]
    edited={**old,'layout':{'width':900,'height':700},'slots':[{**s,'x':s['x']+5,'y':s['y']+5,'label':'New '+s['label']} for s in old['slots']]}
    result=c.patch('/api/machines',headers=h,json={'revision':data['revision'],'action':'updateTemplate','value':edited})
    assert result.status_code==200,result.text
    data=result.json(); current=data['templates'][0]
    assert data['recipes'][0]=={**saved,'templateRevision':current['revision']}
    after=c.post('/api/machines/preview',headers=h,json={'template':current,'values':vals})
    assert after.status_code==200,after.text
    assert before.json()['code']==after.json()['code']
    assert c.post('/api/machines/preview',headers=h,json={'template':old,'values':vals}).status_code==409
