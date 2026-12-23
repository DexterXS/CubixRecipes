from app.services.progression_variants_network import network_progression_evidence

def evidence(registry, meta=0, **kwargs):
    return network_progression_evidence({"registry":registry,"meta":meta,**kwargs}, {})

def test_wrapper_does_not_assert_material_or_price():
    for meta in (0,1,2):
        r=evidence("ExtraUtilities:microblocks", meta, name="Дорогой материал")
        assert r["confidence"]=="low"
        assert "NBT" in r["reason"]
    r=evidence("appliedenergistics2:item.ItemFacade",name="Кабельный фасад",nbt={"id":123})
    assert r["confidence"]=="low" and "NBT" in r["reason"]
    assert evidence("ExtraUtilities:microblocks",3) is None

def test_exact_documented_network_families():
    glass=evidence("appliedenergistics2:item.ItemMultiPart",0)
    dense=evidence("appliedenergistics2:item.ItemMultiPart",60)
    assert dense["stage_min"]>glass["stage_min"]
    assert evidence("appliedenergistics2:item.ItemMultiPart",17) is None
    assert evidence("appliedenergistics2:item.ItemMultiPart",520) is None
    assert evidence("ExtraUtilities:extractor_base",12)["stage_min"]>evidence("ExtraUtilities:extractor_base",0)["stage_min"]

def test_creative_and_unknown_not_classified():
    assert evidence("ExtraUtilities:nodeUpgrade",4) is None
    assert evidence("ExtraUtilities:drum",0,name="Творческий барабан") is None
    assert evidence("ExtraUtilities:drum",True) is None
    assert evidence("other:microblocks",0) is None
    assert evidence("ExtraUtilities:cobblestone_compressed",15) is None

def test_variant_runtime_contents_do_not_change_vessel():
    normal=evidence("ExtraUtilities:drum",0,name="Горячий хладагент Железный барабан")
    larger=evidence("ExtraUtilities:drum",1,name="Жидкий ресурс Бедрокиумовый барабан")
    assert larger["stage_min"]>normal["stage_min"]
    assert "жидкости" in normal["reason"]
