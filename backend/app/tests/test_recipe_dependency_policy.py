from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from types import SimpleNamespace
import pytest

from app.services.recipe_dependency_graph import build_dependency_graph
from app.services.recipe_dependency_policy import review_dependencies, add_dependency_report
from app.services.recipe_generation_policy import enforce_generation_policy
from app.storage.recipe_drafts import RecipeDraftTemplateStore
from app.tests.test_progression_graph import Catalogue, recipe, server_record, stack

A,B,C,D='<test:a>','<test:b>','<test:c>','<test:d>'


def spec(output,matrix,kind='ct_shaped'):
    return SimpleNamespace(output_raw=output,matrix=matrix,recipe_type=kind)


def draft(id,output,matrix,kind='ct_shaped'):
    return {'id':id,'outputRaw':output,'recipe':{'recipe_type':kind,'output':{'raw':output},
            'matrix':[[{'raw':v} for v in row] for row in matrix]},
            'sourceText':'fixture','name':id}


def test_direct_indirect_exact_variants_and_unrelated_cycles():
    catalogue=Catalogue([A,B,C,D,'<test:a:1>','<test:a>.withTag({value:1})'])
    base=build_dependency_graph(catalogue,[recipe('bc',B,[[C]]),recipe('ca',C,[[A]])])
    direct=review_dependencies(base,spec(A,[[A]]))
    assert direct['cycles'][0]['items']==[A,A]
    assert direct['cycles'][0]['dependency']=='mandatory_in_documented_routes'
    assert review_dependencies(base,spec(A,[['<test:a:*>']]))['status']=='confirmed_cycle'
    indirect=review_dependencies(base,spec(A,[[B]]))
    assert indirect['cycles'][0]['items']==[A,B,C,A]
    assert [edge['recipe_id'] for edge in indirect['cycles'][0]['edges']]==[None,'bc','ca']
    assert indirect['affected_cells'][0]['status']=='mandatory_in_documented_routes'
    # Same registry but different meta/NBT is not the same token.
    assert review_dependencies(base,spec(A,[['<test:a:1>']]))['status']=='no_confirmed_cycle'
    assert review_dependencies(base,spec(A,[['<test:a>.withTag({value:1})']]))['status']=='no_confirmed_cycle'
    assert review_dependencies(base,spec('<test:a>.withTag({value:2})',[['<test:a>.withTag({value:2})']]))['status']=='confirmed_cycle'
    unrelated=build_dependency_graph(catalogue,[recipe('bc',B,[[C]]),recipe('cb',C,[[B]])])
    assert review_dependencies(unrelated,spec(A,[[B]]))['status']=='no_confirmed_cycle'


def test_mandatory_vs_optional_and_unknown_graph_coverage():
    catalogue=Catalogue([A,B,C,D])
    base=build_dependency_graph(catalogue,[recipe('ba',B,[[A]]),recipe('bd',B,[[D]])])
    report=review_dependencies(base,spec(A,[[B]]))
    assert report['status']=='confirmed_cycle'
    assert report['cycles'][0]['dependency']=='known_avoiding_route'
    assert report['affected_cells'][0]['status']=='optional_known_avoiding_choice'
    alternative=review_dependencies(base,spec(A,[[A+' | '+C]],'hypercube'))
    assert alternative['status']=='confirmed_cycle'
    assert alternative['affected_cells'][0]['status']=='optional_known_avoiding_choice'
    unresolved=build_dependency_graph(catalogue,[recipe('ba',B,[[A]]),recipe('opaque',B,[[D]],kind='unsupported')])
    report=review_dependencies(unresolved,spec(A,[[B]]))
    assert report['cycles'][0]['dependency']=='possible_unresolved'
    assert report['coverage']['opaque_reachable_outputs']==1
    empty=build_dependency_graph(catalogue,[])
    report=review_dependencies(empty,spec(A,[[D]]))
    assert report['status']=='no_confirmed_cycle' and report['coverage']['uncertain']
    assert report['coverage']['unobserved_leaves']>=1
    assert not report['coverage']['game_coverage_complete']
    assert review_dependencies(empty,spec(A,[[A+' | <test:missing>']],'hypercube'))['affected_cells'][0]['status']=='possible_unresolved_alternatives'


def test_server_snapshot_exact_details_and_draft_overlay():
    catalogue=Catalogue([A,B,C,D,'<test:a:1>'])
    base=build_dependency_graph(catalogue,[],[
        server_record('game-detail',stack('test:b'),stack('test:a')),
        server_record('summary',stack('test:d'),unavailable=True)])
    candidate=spec(A,[[C]])
    owned=[draft('later',C,[[B]])]
    report=review_dependencies(base,candidate,owned)
    assert report['cycles'][0]['items']==[A,C,B,A]
    assert [edge['source'] for edge in report['cycles'][0]['edges']]==['candidate','owned_drafts','server_details']
    assert report['cycles'][0]['edges'][1]['recipe_id']=='later'
    assert review_dependencies(base,candidate,owned,exclude_draft_id='later')['status']=='no_confirmed_cycle'
    assert review_dependencies(base,spec('<test:a:1>',[[B]]),owned)['status']=='no_confirmed_cycle'
    report=review_dependencies(base,spec(A,[[D]]))
    assert report['status']=='no_confirmed_cycle'
    assert report['coverage']['opaque_reachable_outputs']==1


def test_generated_store_validation_is_atomic_and_owner_scoped(tmp_path):
    store=RecipeDraftTemplateStore(tmp_path/'drafts.json')
    base=build_dependency_graph(Catalogue([A,B,C,D]),[])
    gate=Barrier(2)
    def create(output,ingredient):
        candidate=spec(output,[[ingredient]])
        def validate(owned):
            generation={'mode':'generated','issues':[],'advice':[],'passes_generation_constraints':True}
            add_dependency_report(generation,review_dependencies(base,candidate,owned))
            enforce_generation_policy(generation)
        gate.wait(timeout=5)
        try:
            return store.create_for_user(draft('temporary',output,[[ingredient]]),'user@example.com',
                                         origin='mcp',validate_owned=validate)
        except ValueError:
            return None
    with ThreadPoolExecutor(max_workers=2) as pool:
        first=pool.submit(create,A,B);second=pool.submit(create,B,A)
        assert sum(x.result() is not None for x in (first,second))==1
    def validate_other(owned):
        assert not owned
    store.create_for_user(draft('other',A,[[B]]),'other@example.com',origin='manual',validate_owned=validate_other)
    assert len(store.list_for_user('user@example.com',False))==1
