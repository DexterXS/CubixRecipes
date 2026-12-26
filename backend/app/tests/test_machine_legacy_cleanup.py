"""Private cleanup archives only explicitly selected, unused original layouts."""
import json

import pytest

from app.machines.adapters import adapter_catalog
from app.machines.cleanup import archive_legacy_from_environment
from app.machines.legacy_import import convert_legacy_project
from app.machines.store import MachineCatalogStore

ENV='CUBIX_MACHINE_ARCHIVE_LEGACY'


def project():
    return convert_legacy_project([
        {'type':'page','id':f'page-{i}','name':f'Fixture {i}','slots':[], 'template':''}
        for i in range(5)
    ])


def make_catalog(admin_dir,server='hitech'):
    store=MachineCatalogStore(admin_dir/'servers'/server/'machine_catalog.json')
    known=project()
    verified={**adapter_catalog()[0], 'id':'legacy_'+'a'*24}
    custom={**known[0], 'id':'legacy_'+'b'*24,
            'adapter':{'kind':'custom','template':''}}
    state=store.change(0,'importCatalog',{'templates':known+[verified,custom],'recipes':[]})
    return store, state, [x['id'] for x in known], [verified['id'],custom['id']]


def env(monkeypatch, ids, server='hitech'):
    monkeypatch.setenv(ENV,json.dumps({'serverId':server,'ids':ids}))


def test_atomic_cleanup_skips_edits_and_both_active_archived_recipes(tmp_path,monkeypatch):
    s, data, ids, others=make_catalog(tmp_path)
    by_id={t['id']:t for t in data['templates']}
    data=s.change(data['revision'],'updateTemplate',{**by_id[ids[2]],'name':'Edited layout'})
    data=s.change(data['revision'],'createRecipe',{'name':'Use active','templateId':ids[3],
                  'templateRevision':1,'values':{},'status':'active'})
    data=s.change(data['revision'],'createRecipe',{'name':'Use archived','templateId':ids[4],
                  'templateRevision':1,'values':{},'status':'active'})
    r=data['recipes'][-1]
    data=s.change(data['revision'],'archiveRecipe',{'id':r['id'],'revision':r['revision']})
    before=s.read();by_id={t['id']:t for t in before['templates']}
    env(monkeypatch,ids+others)
    result=archive_legacy_from_environment(tmp_path,{'hitech','hitech-mobile'})
    assert result=={'requested':7,'archived':2,'skipped':5}
    after=s.read()
    assert after['revision']==before['revision']+1
    assert after['recipes']==before['recipes']
    assert len(after['templates'])==len(before['templates'])
    for row in after['templates']:
        prior=by_id[row['id']]
        if row['id'] in ids[:2]:
            assert row=={**prior,'revision':2,'status':'archived'}
        else:
            assert row==prior
    exact_bytes=s.path.read_bytes()
    assert archive_legacy_from_environment(tmp_path,{'hitech','hitech-mobile'})=={'requested':7,'archived':0,'skipped':7}
    assert s.path.read_bytes()==exact_bytes
    # Explicit restoration increments record revision; stale environment can't
    # archive it a second time.
    restored=next(t for t in after['templates'] if t['id']==ids[0])
    data=s.change(after['revision'],'updateTemplate',{**restored,'status':'active'})
    unchanged=s.path.read_bytes()
    assert archive_legacy_from_environment(tmp_path,{'hitech','hitech-mobile'})['archived']==0
    assert s.path.read_bytes()==unchanged


def test_server_isolation_and_unselected_layouts(tmp_path,monkeypatch):
    pc, _, ids, _=make_catalog(tmp_path)
    mobile, _, _, _=make_catalog(tmp_path,'hitech-mobile')
    unchanged=mobile.path.read_bytes()
    env(monkeypatch,ids[:1])
    assert archive_legacy_from_environment(tmp_path,{'hitech','hitech-mobile'})['archived']==1
    assert mobile.path.read_bytes()==unchanged
    assert [t['id'] for t in pc.read()['templates'] if t['status']=='archived']==ids[:1]


@pytest.mark.parametrize('bad_raw',[
    '{broken',
    '[]',
    '{"serverId":"hitech","ids":[]}',
    '{"serverId":"hitech","ids":["ic2.compressor"]}',
    '{"serverId":"../hitech","ids":["legacy_aaaaaaaaaaaaaaaaaaaaaaaa"]}',
    '{"serverId":"hitech-mobile","ids":["legacy_aaaaaaaaaaaaaaaaaaaaaaaa"]}',
    '{"serverId":"hitech","ids":["legacy_aaaaaaaaaaaaaaaaaaaaaaaa","legacy_aaaaaaaaaaaaaaaaaaaaaaaa"]}',
    '{"serverId":"hitech","serverId":"hitech","ids":["legacy_aaaaaaaaaaaaaaaaaaaaaaaa"]}',
    '{"serverId":"hitech","ids":["legacy_aaaaaaaaaaaaaaaaaaaaaaaa"],"other":true}',
])
def test_bad_payload_never_mutates(tmp_path,monkeypatch,bad_raw):
    s,*_=make_catalog(tmp_path)
    before=s.path.read_bytes()
    monkeypatch.setenv(ENV,bad_raw)
    with pytest.raises(ValueError):
        archive_legacy_from_environment(tmp_path,{'hitech'})
    assert s.path.read_bytes()==before


def test_missing_selected_id_rejects_all_and_unset_is_noop(tmp_path,monkeypatch):
    s,_,ids,_=make_catalog(tmp_path)
    before=s.path.read_bytes()
    monkeypatch.delenv(ENV,raising=False)
    assert archive_legacy_from_environment(tmp_path,{'hitech'}) is None
    env(monkeypatch,[ids[0],'legacy_'+'c'*24])
    with pytest.raises(ValueError):
        archive_legacy_from_environment(tmp_path,{'hitech'})
    assert s.path.read_bytes()==before


def test_startup_hook_logs_counts_and_changes_only_selected(tmp_path,monkeypatch,capsys):
    from app.api.routes import create_app
    monkeypatch.setenv('CUBIXRECIPES_DATA_DIR',str(tmp_path))
    monkeypatch.setenv('DATABASE_URL',f'sqlite:///{tmp_path}/users.db')
    monkeypatch.setenv('AUTH_SESSION_SECRET','fixture-test-secret')
    monkeypatch.delenv('CUBIX_MACHINE_LEGACY_SEED',raising=False)
    admin_dir=tmp_path/'.cubixrecipes_admin'
    s,_,ids,_=make_catalog(admin_dir)
    (admin_dir/'servers.json').write_text('[{"id":"hitech","name":"PC"},{"id":"hitech-mobile","name":"Mobile"}]')
    env(monkeypatch,ids[:2])
    create_app(config_path=str(tmp_path/'fixture.json'))
    assert [t['id'] for t in s.read()['templates'] if t['status']=='archived']==ids[:2]
    logs=capsys.readouterr().out
    assert 'Machines: archived 2' in logs
    assert all(record_id not in logs for record_id in ids)


def test_cleanup_and_recipe_create_cannot_race_into_invalid_reference(tmp_path):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from app.machines.store import MachineConflict
    s,data,ids,_=make_catalog(tmp_path)
    barrier=Barrier(2)
    def create():
        barrier.wait()
        try:
            s.change(data['revision'],'createRecipe',{'name':'Race','templateId':ids[0],
                     'templateRevision':1,'values':{},'status':'active'})
        except MachineConflict:
            pass
    def clean():
        barrier.wait()
        s.archive_initial_legacy([ids[0]])
    with ThreadPoolExecutor(max_workers=2) as pool:
        a=pool.submit(create);b=pool.submit(clean);a.result();b.result()
    current=s.read()
    record=next(t for t in current['templates'] if t['id']==ids[0])
    assert (record['status']=='archived') != bool(current['recipes'])


def test_cleanup_refuses_server_alias_symlink(tmp_path,monkeypatch):
    s,_,ids,_=make_catalog(tmp_path,'hitech-mobile')
    unchanged=s.path.read_bytes()
    (tmp_path/'servers/hitech').symlink_to(tmp_path/'servers/hitech-mobile',target_is_directory=True)
    env(monkeypatch,ids[:1],server='hitech')
    with pytest.raises(ValueError):
        archive_legacy_from_environment(tmp_path,{'hitech','hitech-mobile'})
    assert s.path.read_bytes()==unchanged
