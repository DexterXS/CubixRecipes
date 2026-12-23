from app.services.progression_variants_building import building_progression_evidence


def item(reg, name='', raw=None, meta=0):
    return {'registry': reg, 'name':name,'display_ru':name,'raw':raw or f'<{reg}>','meta':meta}


def micro(material, name='Крышка', meta=1):
    return item('ForgeMicroblock:microblock',name,f'<ForgeMicroblock:microblock:{meta}>.withTag({{mat:"{material}"}})',meta)


def test_microblock_uses_material_not_shape_metadata():
    wood = micro('minecraft:planks_4','Крышка из Доски из акации')
    rare = micro('minecraft:diamond_block','Крышка из Алмазный блок')
    low = building_progression_evidence(wood,{})
    higher = building_progression_evidence(rare,{})
    assert low['stage_max'] < higher['stage_min']
    assert low == building_progression_evidence(micro('minecraft:planks_4','Панель из Доски из акации',4),{})
    assert 'minecraft:planks_4' in low['reason']
    assert low['sources']


def test_unknown_microblock_base_is_low_confidence_not_starter():
    rule = building_progression_evidence(micro('Custom:late_reactor','Панель из Неизвестный механизм'),{})
    assert rule['confidence']=='low'
    assert rule['stage_max'] >= 6
    assert 'неизвест' in rule['reason'].lower()
    assert building_progression_evidence(item('ForgeMicroblock:microblock'),{}) is None
    assert building_progression_evidence(micro('evil:material"><x>'),{}) is None


def test_chisel_exact_families_use_base_material_not_texture_or_price():
    iron = building_progression_evidence(item('chisel:iron_block','Железный блок',meta=8),{})
    stone = building_progression_evidence(item('chisel:andesite','Андезит',meta=6),{})
    assert stone['stage_min'] < iron['stage_min']
    assert building_progression_evidence(item('chisel:aluminum_stairs.1','Алюминиевые ступеньки',meta=8),{})['stage_min']==2
    assert building_progression_evidence(item('chisel:beacon','Маяк',meta=8),{})['stage_min']>=4
    assert building_progression_evidence(item('chisel:fake_ultimate_wall','Неизвестный'),{}) is None


def test_cubix_deco_is_typical_low_confidence_not_item_access_proof():
    lamp = building_progression_evidence(item('cubixdeco:lamp_wall','Светильник на стену'),{})
    assert lamp['scope']=='cubix' and lamp['confidence']=='low'
    assert 'не подтвержд' in lamp['reason'].lower()
    assert building_progression_evidence(item('cubixdeco:snow_gift','Подарок'),{}) is None
    assert building_progression_evidence(item('cubixdeco:blockInvisble','Безымянный блок, сообщите автору мода.'),{}) is None
    assert building_progression_evidence(item('cubixdeco:white_sofa2','Белый мягкий диван Премиум'),{}) is None
    assert building_progression_evidence(item('other:lamp_wall','Светильник'),{}) is None
