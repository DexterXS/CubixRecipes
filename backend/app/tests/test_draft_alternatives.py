import json
from pathlib import Path
from types import SimpleNamespace
import pytest
from app.parsers.recipe_parser import RecipeParser
from app.services.recipe_service import RecipeService
from app.services.draft_alternatives import alternatives,validate_choices,export_drafts,_safe_source
from app.storage.zs_storage import ZsStorage
from app.storage.recipe_drafts import RecipeDraftTemplateStore
from app.storage.server_recipe_snapshots import ServerRecipeSnapshotStore

OUT='<cubixcollectors:neutorniumCollectorX9:3>'
PREV='<cubixcollectors:neutorniumCollectorX8:3>'
OLD=f'recipes.addShaped({OUT}, '+str([[PREV]*3]*3).replace("'",'')+');'


def make_context(tmp_path,source=OLD):
    p=tmp_path/'scripts';p.mkdir();(p/'old.zs').write_text(source,encoding='utf-8')
    storage=ZsStorage(str(p));storage.scan()
    return SimpleNamespace(storage=storage,admin_data_dir=tmp_path,server_id='hitech',recipe_draft_store=RecipeDraftTemplateStore(tmp_path/'drafts.json'))


def draft(ctx,name='new',source=None,output=OUT,email='one@example.com'):
    parser=RecipeParser();new=parser.build_recipe_from_matrix(recipe_type='hypercube',output_raw=output,matrix=[['<minecraft:stone>']*3]*18)
    source=source or RecipeService(None,parser).render_recipe(new)
    return ctx.recipe_draft_store.create_for_user({'outputRaw':output,'recipe':{},'sourceText':source,'name':name},email)


def choose(ctx,d,id):
    return ctx.recipe_draft_store.set_alternative_exclusions(d['id'],d['createdByEmail'],d['updatedAt'],[id],lambda row,ids:validate_choices(ctx,row,ids))


def native(store):
    result={'delegate':'cubixcollectors:neutorniumCollectorX9','damage':3,'count':1}
    common={'source':'minecraft:crafting','type':'crafting','outputs':[{'stack':result,'chance':1.0}],'result':result}
    opaque={**common,'id':'opaque','layout':'custom','handlerClass':'minetweaker.mc1710.recipes.ShapedRecipeBasic','detailsAvailable':False}
    known={**common,'id':'known','layout':'shaped','handlerClass':'net.minecraft.item.crafting.ShapedRecipes','detailsAvailable':True,'station':'minecraft:crafting_table'}
    detail={**known,'sourceIndex':1,'width':3,'height':3,'mirrored':True,'conditions':{},'ingredients':[{'alternatives':[{'delegate':'cubixcollectors:neutorniumCollectorX8','damage':3,'count':1}],'fluidAlternatives':[],'consumed':True}]*9}
    store.append_batch('current','minecraft:crafting','2026-12-24T00:00:00Z',2,0,[opaque,known]);store.append_details('current',[detail]);store.finalize('current')


def test_exact_old_x9_matrix_not_new_cube_and_native_provenance(tmp_path):
    ctx=make_context(tmp_path,OLD+'\n'+OLD.replace('CollectorX9:3','CollectorX9:2'))
    native(ServerRecipeSnapshotStore(tmp_path))
    d=draft(ctx);before=(tmp_path/'scripts'/'old.zs').read_bytes()
    report=alternatives(ctx,d)
    assert report['excluded_ids']==[] and len(report['rows'])==2
    exact=next(row for row in report['rows'] if row['removable'])
    assert exact['station']=='crafting' and exact['scope']=='exact_matrix'
    assert exact['statement'].startswith('recipes.removeShaped('+OUT+',')
    assert exact['statement'].count(PREV)==9
    assert {s['kind'] for s in exact['sources']}=={'indexed','native'}
    assert len(exact['members'])==2
    assert all(member['matrix']==[[PREV]*3]*3 for member in exact['members'])
    assert all(member['output_raw']==OUT and member['grid_w']==member['grid_h']==3 for member in exact['members'])
    opaque=next(row for row in report['rows'] if not row['removable'])
    assert opaque['sources'][0]['id']=='opaque' and opaque['statement'] is None
    assert opaque['members'][0]['matrix'] is None and opaque['members'][0]['reason']
    assert ':2>' not in exact['statement']
    assert 'remove' not in export_drafts(ctx,[d])['sourceText']
    changed=choose(ctx,d,exact['id']);assert changed['sourceText']==d['sourceText']
    assert changed['updatedAt']>d['updatedAt']
    exported=export_drafts(ctx,[changed]);assert exported['removal_count']==1
    assert exported['sourceText'].index('recipes.removeShaped')<exported['sourceText'].index('CubeWorkbench.addRecipe')
    assert 'CubeWorkbench.remove(' not in exported['sourceText']
    assert (tmp_path/'scripts'/'old.zs').read_bytes()==before
    assert alternatives(ctx,changed)['excluded_ids']==[exact['id']]
    with pytest.raises(ValueError):choose(ctx,d,exact['id']) # stale revision
    with pytest.raises(ValueError):validate_choices(ctx,changed,[opaque['id']])
    with pytest.raises(PermissionError):ctx.recipe_draft_store.set_alternative_exclusions(d['id'],'other@example.com',changed['updatedAt'],[],lambda *_:None)


def test_conflicting_same_output_choices_and_dedup_before_all_additions(tmp_path):
    ctx=make_context(tmp_path);d1=draft(ctx,'one');d2=draft(ctx,'two')
    row=alternatives(ctx,d1)['rows'][0];d1=choose(ctx,d1,row['id'])
    with pytest.raises(ValueError,match='разные правила'):export_drafts(ctx,[d1,d2])
    d2=choose(ctx,d2,row['id']);out=export_drafts(ctx,[d1,d2]);text=out['sourceText']
    assert text.count('recipes.removeShaped(')==1 and text.count('CubeWorkbench.addRecipe')==2
    assert text.index('recipes.removeShaped')<text.index('CubeWorkbench.addRecipe')
    # Existing manual removal text is never stripped, silently reordered or duplicated.
    legacy=draft(ctx,'legacy','recipes.remove('+OUT+');\n'+d1['sourceText'])
    assert alternatives(ctx,legacy)['legacy_removal']
    assert not any(row['removable'] for row in alternatives(ctx,legacy)['rows'])
    assert export_drafts(ctx,[legacy])['sourceText']==legacy['sourceText']+'\n'
    assert export_drafts(ctx,[legacy])['requires_new_file']
    with pytest.raises(ValueError,match='другой новый рецепт'):export_drafts(ctx,[draft(ctx,'keep'),legacy])
    other_legacy=draft(ctx,'other','recipes.remove(<minecraft:dirt>);\nrecipes.addShaped(<minecraft:dirt>, [[<minecraft:stone>]]);',output='<minecraft:dirt>')
    with pytest.raises(ValueError,match='ручными'):export_drafts(ctx,[d1,other_legacy])


def test_grouped_station_apis_and_stale_group_when_members_change(tmp_path):
    parser=RecipeParser();service=RecipeService(None,parser)
    cube=service.render_recipe(parser.build_recipe_from_matrix('hypercube',OUT, [['<minecraft:stone>']*3]*18))
    av=f'mods.avaritia.ExtremeCrafting.addShaped({OUT}, [[<minecraft:iron_ingot>]]);'
    loose=f'recipes.addShapeless({OUT}, [<minecraft:stone>, <minecraft:iron_ingot>]);'
    astral=service.render_recipe(parser.build_recipe_from_matrix('cubixcraft_shaped',OUT,[['<minecraft:stone>']*9]*9))
    ctx=make_context(tmp_path,'\n'.join([cube,av,loose,astral]));d=draft(ctx)
    report=alternatives(ctx,d);groups={row['station']:row for row in report['rows']}
    assert groups['avaritia']['statement']==f'mods.avaritia.ExtremeCrafting.remove({OUT});'
    assert groups['hypercube']['statement']==f'mods.cubixhypercube.CubeWorkbench.remove({OUT});'
    assert groups['crafting']['statement']==f'recipes.removeShapeless({OUT});'
    assert not groups['cubixcraft']['removable']
    assert groups['cubixcraft']['members'][0]['matrix']==[['<minecraft:stone>']*9]*9
    assert groups['hypercube']['members'][0]['matrix']==[['<minecraft:stone>']*3]*18
    assert groups['avaritia']['members'][0]['matrix'][0][0]=='<minecraft:iron_ingot>'
    assert groups['avaritia']['members'][0]['grid_w']==groups['avaritia']['members'][0]['grid_h']==9
    assert sum(v is not None for r in groups['avaritia']['members'][0]['matrix'] for v in r)==1
    d=choose(ctx,d,groups['avaritia']['id'])
    (tmp_path/'scripts'/'extra.zs').write_text(av.replace('iron_ingot','gold_ingot'));ctx.storage.scan()
    assert alternatives(ctx,d)['stale_ids']==[d['alternativeExclusions'][0]]
    with pytest.raises(ValueError,match='устарел'):export_drafts(ctx,[d])


def test_ambiguous_shape_and_nbt_output_disabled(tmp_path):
    ctx=make_context(tmp_path,OLD+'\n'+OLD.replace(PREV,'<ore:ingotIron>'))
    d=draft(ctx)
    assert not any(row['removable'] for row in alternatives(ctx,d)['rows'])
    tagged=draft(ctx,output=OUT+'.withTag({foo:1})')
    assert alternatives(ctx,tagged)['rows']==[]
    assert alternatives(ctx,tagged)['complete'] is False
    assert alternatives(ctx,tagged)['notes']


def test_raw_source_preserved_except_energy_and_never_broaden_legacy_remove():
    text='// <a:b>.withTag({energy:100})\nrecipes.addShaped(<demo:out>, [[<a:b:2>.withTag({energy:100,keep:1}), <minecraft:stone>]]);'
    got=_safe_source(text)
    assert '// <a:b>.withTag({energy:100})' in got
    assert '<a:b:*>.withTag({keep:1})' in got
    assert '<minecraft:stone>' in got
    with pytest.raises(ValueError):_safe_source('recipes.remove(<a:b:2>.withTag({energy:100}));')


def test_removal_cloud_new_file_exclusive_create_never_overwrites_race(tmp_path,monkeypatch):
    ctx=make_context(tmp_path);target=tmp_path/'scripts'/'old.zs';original=target.read_bytes()
    exists=Path.exists
    monkeypatch.setattr(ctx.storage,'resolve_cloud_file_target',lambda _:target)
    monkeypatch.setattr(Path,'exists',lambda self:False if self==target else exists(self))
    with pytest.raises(FileExistsError):ctx.storage.upload_cloud_file('old.zs','new removals',mode='fail')
    assert target.read_bytes()==original


def test_group_has_individual_member_matrices_and_bounded_preview_without_changing_removal(tmp_path,monkeypatch):
    from app.services import draft_alternatives as service
    av=f'mods.avaritia.ExtremeCrafting.addShaped({OUT}, [[<minecraft:iron_ingot>]]);'
    second=av.replace('iron_ingot','gold_ingot')
    ctx=make_context(tmp_path,av+'\n'+second);d=draft(ctx)
    report=alternatives(ctx,d);row=report['rows'][0]
    assert row['scope']=='station_group' and row['matrix'] is None and len(row['members'])==2
    assert {m['matrix'][0][0] for m in row['members']}=={'<minecraft:iron_ingot>','<minecraft:gold_ingot>'}
    assert {m['source']['id'] for m in row['members']}=={p['id'] for p in row['sources']}
    monkeypatch.setattr(service,'MAX_PREVIEW_BYTES',1)
    limited=alternatives(ctx,d);new=limited['rows'][0]
    assert limited['preview_limited'] and any('лимит' in n for n in limited['notes'])
    assert all(m['matrix'] is None and m['reason'] for m in new['members'])
    assert new['id']==row['id'] and new['removable']==row['removable'] and new['statement']==row['statement']
    internal=alternatives(ctx,d,include_preview=False)['rows'][0]
    assert 'members' not in internal and internal['id']==row['id']
