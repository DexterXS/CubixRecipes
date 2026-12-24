import pytest
from app.services.recipe_generation_policy import (
    enforce_generation_policy, generation_rules, review_generation_policy, station_fit,
)


def grid():
    return [['ingredient'] * 3 for _ in range(18)]


def opening(face, purpose, row=1, column=1):
    return {'face': face, 'row': row, 'column': column, 'purpose': purpose,
            'reason': 'Conceptual inlet or outlet for the working mechanism.'}


def test_default_full_dense_policy_and_station_fit():
    rules = generation_rules({'form': 'machine'}, 'machine')
    assert rules['hypercube']['default_occupied'] == 54
    assert rules['hypercube']['min_occupied'] == 50
    assert rules['hypercube']['max_empty'] == 4
    r = review_generation_policy('hypercube', grid(), {'form':'machine'}, 'machine')
    assert r['policy_applies']
    assert r['passes_generation_constraints']
    assert r['density']['occupied'] == 54
    assert r['density']['fill_percent'] == 100
    assert not r['issues']
    assert r['station_suitability']['fit'] == 'prefer_hypercube'
    assert station_fit({'form':'armor_piece'}, 'armor')['recommended_stations'][0] == 'crafting'
    assert station_fit({'form':'solar_panel'}, 'solar')['recommended_stations'][0] == 'hypercube'
    assert station_fit({'form':'machine','recipe_shape_legacy_id':6196}, 'machine')['fit'] == 'prefer_2d'
    assert station_fit({'recipe_shape_legacy_id':1234}, None)['fit'] == 'candidate'
    assert station_fit({'form':'ingot','recipe_shape_legacy_id':265}, None)['fit'] == 'prefer_2d'
    assert station_fit(None, None)['fit'] == 'unknown'
    assert station_fit({'form':'machine','recipe_shape_legacy_id':6196}, 'machine')['shape_evidence']['legacy_id_hint'] == 'likely_item'


def test_four_functional_openings_allowed_and_five_rejected():
    m = grid()
    purposes = [('front','access'),('back','vent'),('top','input'),('bottom','output')]
    for index in (1,4,13,16):
        m[index][1] = None
    ports = [opening(f,p) for f,p in purposes]
    r = review_generation_policy('hypercube',m,{'form':'machine'},'machine',openings=ports)
    assert r['density']['occupied'] == 50
    assert r['density']['empty'] == 4
    assert r['density']['fill_percent'] == 92.59
    assert r['passes_generation_constraints']
    enforce_generation_policy(r)
    m[7][1] = None
    fail = review_generation_policy('hypercube',m,{'form':'machine'},'machine',openings=ports)
    assert 'hypercube_too_sparse' in {x['code'] for x in fail['issues']}
    with pytest.raises(ValueError,match='49/54'):
        enforce_generation_policy(fail)


def test_one_missing_reason_corner_duplicate_filled_and_invalid_face_rejected():
    m = grid(); m[13][1] = None
    for ports in ([], [opening('top','input',column=0)], [opening('top','output')],
                  [opening('bottom','output')], [opening('top','input'),opening('top','input')]):
        r = review_generation_policy('hypercube',m,{},'machine',openings=ports)
        assert not r['passes_generation_constraints']
        with pytest.raises(ValueError):
            enforce_generation_policy(r)
    # A solar collector surface cannot be an empty top-center aperture.
    assert not review_generation_policy('hypercube',m,{'form':'solar_panel'},'solar',
                                        openings=[opening('top','input')])['passes_generation_constraints']


def test_legacy_sparse_and_flat_2d_are_not_broken():
    m = [[None]*3 for _ in range(18)]
    m[0][0] = 'ingredient'
    r = review_generation_policy('hypercube',m,{'form':'armor_piece'},'armor',mode='preserve')
    assert not r['policy_applies']
    assert not r['passes_generation_constraints']
    assert r['density']['occupied'] == 1
    assert r['advice'][0]['code'] == 'station_shape_review'
    enforce_generation_policy(r)
    r = review_generation_policy('avaritia_extreme_shaped',[[None]*9 for _ in range(9)],
                                 {'form':'armor_piece'},'armor')
    assert not r['issues']
    assert r['density'] is None


def test_side_edge_vent_only_when_explicit_and_never_corner():
    m = grid(); m[6][1] = None  # left face top edge
    port = opening('left','vent',row=0)
    assert review_generation_policy('hypercube',m,{'form':'machine'},'machine',
                                     openings=[port])['passes_generation_constraints']
    assert not review_generation_policy('hypercube',m,{'form':'machine'},'machine',
                                         openings=[{**port,'purpose':'input'}])['passes_generation_constraints']
    m[6][1] = 'ingredient'; m[6][0] = None
    assert not review_generation_policy('hypercube',m,{'form':'machine'},'machine',
                                         openings=[{**port,'column':0}])['passes_generation_constraints']
