from app.services.recipe_design_geometry import design_templates, review_geometry


def test_templates_have_station_rules_and_functional_roles():
    rules = design_templates('hypercube', 'solar')
    assert rules['stations'][0]['faces'] == ['front', 'back', 'left', 'right', 'top', 'bottom']
    assert rules['templates'][0]['output_kind'] == 'solar'
    assert 'top' in rules['templates'][0]['cube_faces']
    assert rules['stations'][0]['hidden_cells'] == 0
    assert {t['output_kind'] for t in design_templates()['templates']} >= {'tool','handle','blade','bee_machine','storage','machine','energy_core','decor'}


def test_exact_and_occupied_symmetry_distinct_and_zones():
    r = review_geometry('ct_shaped', [['a',None,'b'], [None,'core',None], ['a',None,'b']], {'core':['role:machine_component']})
    assert r['valid_shape']
    assert r['occupied'] == 5
    assert r['zones']['corner']['occupied'] == 4
    assert r['zones']['center']['occupied'] == 1
    assert r['symmetry']['horizontal']['occupied'] == 1
    assert r['symmetry']['horizontal']['identity'] < 1
    assert r['symmetry']['vertical']['identity'] == 1
    assert r['roles']['role:machine_component'] == 1


def test_cube_review_reports_faces_and_warnings_only_when_complex():
    matrix = [[None]*3 for _ in range(18)]
    matrix[1][1] = 'core'
    r = review_geometry('hypercube', matrix, {'core': ['role:core']})
    assert r['faces']['front']['zones']['center']['occupied'] == 1
    assert r['faces']['back']['occupied'] == 0
    assert not r['warnings']
    for row in range(3):
        for col in range(3):
            matrix[row][col] = 'core'
    r = review_geometry('hypercube', matrix, {'core': ['role:core']}, 'machine')
    assert any(w['code'] == 'complex_empty_faces' for w in r['warnings'])
    assert r['opposing_faces'][0]['a'] == 'front'
    assert r['opposing_faces'][0]['b'] == 'back'
    assert r['opposing_faces'][0]['roles_a'] == {'role:core': 9}


def test_shapeless_and_inventory_semantics_and_bad_shape():
    assert review_geometry('ct_shapeless',[['a',None],[None,'a']])['symmetry'] == {}
    r = review_geometry('ct_shaped',[['a','b'],['c','d']])
    assert r['zones']['corner']['occupied'] == 4
    assert r['zones']['center']['capacity'] == 0
    bad = review_geometry('hypercube', [['a']])
    assert not bad['valid_shape']
    assert bad['warnings'][0]['code'] == 'invalid_shape'


def test_9x9_has_shell_internal_and_adjacent_edges():
    grid = [[None]*9 for _ in range(9)]
    grid[0][0] = 'wall'; grid[0][1] = 'wall'; grid[4][4] = 'core'; grid[4][5] = 'memory'
    r = review_geometry('avaritia_extreme_shaped', grid, {'wall':['shell'], 'core':['core'], 'memory':['control']})
    assert r['zones']['edge']['occupied'] == 1
    assert r['zones']['internal']['occupied'] == 1
    assert r['zones']['center']['occupied'] == 1
    assert r['adjacency']['occupied_edges'] == 2
    assert r['adjacency']['role_pairs']['control|core'] == 1
