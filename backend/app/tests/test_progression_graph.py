from types import SimpleNamespace

from app.services.progression_graph import build_progression_graph
from app.services.derived_recipe_prices import item_token


class Catalogue:
    def __init__(self, names, ores=None):
        ores = ores or {}
        self.items = {}
        for raw in names:
            token = item_token(raw)
            registry = raw.split('>')[0][1:].split(':')[:2]
            registry = ':'.join(registry)
            info = {'registry': registry, 'ore_groups': ores.get(token, [])}
            self.items[token] = (None, info, {'roles': ['resource']}, '')
        self.registries = {item[1]['registry'] for item in self.items.values()}

    def resolve(self, token):
        return token if token in self.items else None

    def resolve_registry(self, registry):
        return registry if registry in self.registries else None


def recipe(uid, output, cells, amount=1, kind='ct_shaped'):
    matrix = [[SimpleNamespace(raw=raw) for raw in row] for row in cells]
    return SimpleNamespace(recipe_uid=uid, recipe_type=kind,
                           output=SimpleNamespace(raw=output, quantity=amount), matrix=matrix,
                           grid_w=max(map(len,cells)), grid_h=len(cells), diagnostics=[])


def test_observed_chain_alternatives_and_costs():
    a,b,c,d,e = [f'<test:{n}>' for n in ('ore','plate','gear','machine','no_recipe')]
    catalogue = Catalogue([a,b,c,d,e], {a:['oreTest'],e:['oreTest']})
    recipes = [
        recipe('plate',b,[[a,a]],2),
        recipe('gear',c,[[b,b]]),
        recipe('long',d,[[c,b]]),
        recipe('short',d,[['<ore:oreTest>',b]],2),
    ]
    prices = {a:{'status':'installed','price':3},e:{'status':'derived_partial','price':1},
              b:{'status':'derived','price':3},c:{'status':'installed','price':8},
              d:{'status':'installed','price':999}}
    result=build_progression_graph(catalogue,recipes,price_by_token=prices)
    assert result[a]['depth'] is None and result[a]['coverage']=='not_observed'
    assert result[b]['depth']==1 and result[b]['unknown_inputs']
    assert result[c]['depth']==2 and result[c]['min_ingredient_complexity']==4
    assert result[d]['depth']==2 and result[d]['selected_recipe_id']=='short'
    assert result[d]['input_cost_per_unit']==3
    assert result[d]['input_cost_has_unknown_routes']
    assert result[d]['breadth']==2
    assert result[d]['station_label']=='Инвентарь 2×2'
    assert result[d]['known_input_roles']==['resource']
    assert result[d]['source_counts']=={'indexed_scripts':2}
    assert result[d]['depth_is_lower_bound']


def test_cycle_and_escape_route_deterministic():
    a,b,c,d = [f'<test:{n}>' for n in ('a','b','c','base')]
    catalogue=Catalogue([a,b,c,d])
    recipes=[recipe('cycle1',a,[[b]]),recipe('cycle2',b,[[a]]),recipe('dependent',c,[[a]])]
    result=build_progression_graph(catalogue,recipes)
    for token in (a,b,c):
        assert result[token]['depth'] is None
        assert result[token]['cycle_dependency']
        assert result[token]['coverage']=='cyclic_or_unresolved'
    assert result[a]['cycle_detected'] and result[b]['cycle_detected']
    assert not result[c]['cycle_detected']
    recipes.append(recipe('escape',b,[[d]]))
    result=build_progression_graph(catalogue,recipes)
    assert result[b]['depth']==1 and result[a]['depth']==2 and result[c]['depth']==3
    assert result[b]['selected_recipe_id']=='escape'
    assert result==build_progression_graph(catalogue,reversed(recipes))


def test_hypercube_counts_and_opaque_alternatives():
    a,b,c='<test:base>','<test:cube>','<test:alt>'
    catalogue=Catalogue([a,b,c])
    grid=[[None]*3 for _ in range(18)]
    grid[0][0]=f'{a} * 12'
    grid[3][2]=f'{c} * 2'
    result=build_progression_graph(catalogue,[recipe('cube',b,grid,kind='hypercube')])
    assert result[b]['ingredient_quantity']==14
    assert result[b]['station_rank']==5
    assert result[b]['breadth']==2


def stack(name,count=1,meta=0,tag=None):
    value={'delegate':name,'damage':meta,'count':count}
    if tag is not None:value['tag']=tag
    return value


def server_record(uid, output, input_stack=None, *, unavailable=False):
    base={'id':uid,'source':'minecraft:crafting','type':'crafting','layout':'shaped',
          'width':1,'height':1,'station':'minecraft:crafting_table','detailsAvailable':not unavailable,
          'outputs':[{'stack':output,'chance':1}], 'result':output}
    if unavailable:return base,None
    return base,{**base,'ingredients':[{'consumed':True,'alternatives':[input_stack],'fluidAlternatives':[]}],
                 'conditions':{}}


def test_server_summary_and_detail_opaque_nbt_preserved():
    a,b,c,d = [f'<test:{n}>' for n in ('a','b','c','d')]
    catalogue=Catalogue([a,b,c,d])
    records=[server_record('one',stack('test:b',2),stack('test:a',4)),
             server_record('summary',stack('test:c'),unavailable=True),
             server_record('nbt-output',stack('test:d',tag={'compressedNbt':'opaque'}),stack('test:a')),
             server_record('nbt-input',stack('test:b'),stack('test:a',tag={'compressedNbt':'opaque'}))]
    result=build_progression_graph(catalogue,[],server_records=records,
                                   price_by_token={a:{'price':2,'status':'installed'}})
    assert result[b]['source_counts']=={'server_details':2}
    assert result[b]['depth']==1
    assert result[b]['selected_recipe_id']=='one'
    assert result[b]['input_cost_per_unit']==4
    assert result[b]['input_cost_has_unknown_routes']
    assert result[c]['depth'] is None and result[c]['coverage']=='composition_unavailable'
    assert result[d]['depth'] is None and result[d]['coverage']=='not_observed'


def test_long_chain_avoids_recursion_limit():
    tokens=[f'<test:n{i}>' for i in range(1200)]
    catalogue=Catalogue(tokens)
    recipes=[recipe(str(i),tokens[i],[[tokens[i-1]]]) for i in range(1,len(tokens))]
    result=build_progression_graph(catalogue,recipes)
    assert result[tokens[-1]]['depth']==1199
    assert result[tokens[0]]['depth'] is None


def test_deeper_route_can_have_smaller_minimum_ingredient_complexity():
    a,b,c = '<test:a>','<test:b>','<test:c>'
    catalogue=Catalogue([a,b,c])
    grid=[[None]*3 for _ in range(18)]
    grid[0][0]=f'{a} * 12'
    recipes=[recipe('shallow',c,grid,kind='hypercube'),
             recipe('small',b,[[a]]),recipe('deep',c,[[b]])]
    result=build_progression_graph(catalogue,recipes)
    assert result[c]['depth']==1
    assert result[c]['observed_route_complexity']==12
    assert result[c]['min_ingredient_complexity']==1
    assert result[c]['complexity_is_lower_bound']
