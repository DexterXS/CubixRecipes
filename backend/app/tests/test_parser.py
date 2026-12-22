from app.domain.models import BindingMode, MetaMode
from app.parsers.recipe_parser import RecipeParser


def test_parse_2x2_recipe():
    parser = RecipeParser()
    text = 'recipes.addShaped(<minecraft:stick> * 4, [[<minecraft:planks>, null], [null, <minecraft:planks>]]);'
    result = parser.parse(text)
    assert result.kind == 'recipe'
    assert result.recipe.output.raw == '<minecraft:stick>'
    assert result.recipe.output.quantity == 4
    assert result.recipe.grid_w == 2
    assert result.recipe.grid_h == 2
    assert result.recipe.matrix[0][1].raw is None


def test_parse_3x3_recipe():
    parser = RecipeParser()
    text = 'recipes.addShaped(<energyadditions:eaobsidiangenerator>, [[<energyadditions:eapowercircuit>, <energyadditions:eaenergysource>, <energyadditions:eapowercircuit>],[<DraconicEvolution:awakenedCore>, <thermal_additions:AdvancedMachine:7>, <DraconicEvolution:awakenedCore>],[<energyadditions:eapowercircuit>, <energyadditions:eaadvmechbase>, <energyadditions:eapowercircuit>]]);'
    recipe = parser.parse(text).recipe
    assert recipe.grid_w == 3
    assert recipe.output.raw == '<energyadditions:eaobsidiangenerator>'
    assert recipe.matrix[1][1].item.meta_value == 7


def test_parse_pattern_recipe_and_place_items_into_cells():
    parser = RecipeParser()
    text = "recipes.addShaped(<minecraft:ladder>, 'AB', ' C', 'A', <minecraft:stick>, 'B', <minecraft:planks>, 'C', <minecraft:string>);"
    recipe = parser.parse(text).recipe
    assert recipe.grid_w == 2
    assert recipe.grid_h == 2
    assert recipe.matrix[0][0].raw == '<minecraft:stick>'
    assert recipe.matrix[0][1].raw == '<minecraft:planks>'
    assert recipe.matrix[1][0].raw is None
    assert recipe.matrix[1][1].raw == '<minecraft:string>'


def test_editor_matrix_is_trimmed_to_smallest_non_empty_shape():
    parser = RecipeParser()
    matrix = [
        [None, None, None, None],
        [None, '<minecraft:stick>', '<minecraft:planks>', None],
        [None, None, '<minecraft:string>', None],
        [None, None, None, None],
    ]
    normalized = parser.normalize_editor_matrix(matrix, 'ct_shaped')
    assert normalized == [
        ['<minecraft:stick>', '<minecraft:planks>'],
        [None, '<minecraft:string>'],
    ]


def test_editor_matrix_keeps_edges_for_strict_binding():
    parser = RecipeParser()
    matrix = [
        [None, None, None],
        [None, '<minecraft:stick>', '<minecraft:planks>'],
        [None, None, '<minecraft:string>'],
    ]
    normalized = parser.normalize_editor_matrix(matrix, 'ct_shaped', BindingMode.STRICT)
    assert normalized == matrix


def test_parse_shapeless_recipe():
    parser = RecipeParser()
    text = 'recipes.addShapeless(<minecraft:torch>, [<minecraft:coal>, <minecraft:stick>]);'
    recipe = parser.parse(text).recipe
    assert recipe.recipe_type == 'ct_shapeless'
    assert recipe.grid_w == 2
    assert recipe.grid_h == 2
    assert recipe.matrix[0][0].raw == '<minecraft:coal>'
    assert recipe.matrix[0][1].raw == '<minecraft:stick>'


def test_extreme_recipe_keeps_9x9_grid_when_normalized():
    parser = RecipeParser()
    normalized = parser.normalize_editor_matrix([['<minecraft:stone>']], 'avaritia_extreme_shaped')
    assert len(normalized) == 9
    assert len(normalized[0]) == 9
    assert normalized[0][0] == '<minecraft:stone>'
    assert normalized[8][8] is None


def test_parse_9x9_extreme_recipe():
    parser = RecipeParser()
    row = '[' + ', '.join(['<minecraft:stone>'] * 9) + ']'
    text = f'mods.avaritia.ExtremeCrafting.addShaped(<minecraft:glass>, [{", ".join([row] * 9)}]);'
    recipe = parser.parse(text).recipe
    assert recipe.recipe_type == 'avaritia_extreme_shaped'
    assert recipe.output.raw == '<minecraft:glass>'
    assert recipe.grid_h == 9
    assert recipe.grid_w == 9


def test_parse_recipe_with_preceding_remove_statement():
    parser = RecipeParser()
    text = 'recipes.remove(<minecraft:glass:*>);\nmods.avaritia.ExtremeCrafting.addShaped(<minecraft:glass>, [[<minecraft:stone>]]);'
    recipe = parser.parse(text).recipe
    assert recipe.recipe_type == 'avaritia_extreme_shaped'
    assert recipe.output.raw == '<minecraft:glass>'
    assert recipe.remove_template == 'recipes.remove(<minecraft:glass:*>);'


def test_parse_meta_exact():
    parser = RecipeParser()
    item = parser.parse_item_ref('<minecraft:planks:2>')
    assert item.meta_mode == MetaMode.EXACT
    assert item.meta_value == 2


def test_parse_item_ref_normalizes_key_to_lowercase_for_lookup():
    parser = RecipeParser()
    item = parser.parse_item_ref('<Avaritia:Resource_Block:1>')
    assert item.modid == 'avaritia'
    assert item.name == 'resource_block'
    assert item.base_key == 'avaritia:resource_block'


def test_parse_item_ref_preserves_canonical_case_for_serialization():
    parser = RecipeParser()
    item = parser.parse_item_ref('<appliedenergistics2:item.ItemMultiMaterial:56>')

    assert item.base_key == 'appliedenergistics2:item.itemmultimaterial'
    assert item.canonical_key == 'appliedenergistics2:item.ItemMultiMaterial'
    assert item.raw == '<appliedenergistics2:item.ItemMultiMaterial:56>'


def test_parse_item_ref_preserves_mixed_case_block_and_avaritia_ids():
    parser = RecipeParser()

    block = parser.parse_item_ref('<appliedenergistics2:tile.BlockAdvancedCraftingUnit>')
    avaritia = parser.parse_item_ref('<Avaritia:Resource:1>')

    assert block.canonical_key == 'appliedenergistics2:tile.BlockAdvancedCraftingUnit'
    assert avaritia.canonical_key == 'Avaritia:Resource'


def test_parse_meta_wildcard():
    parser = RecipeParser()
    item = parser.parse_item_ref('<minecraft:planks:*>')
    assert item.meta_mode == MetaMode.WILDCARD


def test_parse_item_ref_with_nbt_suffix_keeps_item_lookup_fields():
    parser = RecipeParser()
    item = parser.parse_item_ref('<minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]})')
    assert item.modid == 'minecraft'
    assert item.name == 'enchanted_book'
    assert item.meta_value is None


def test_parse_item_query_with_nbt_suffix():
    parser = RecipeParser()
    result = parser.parse('<minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]})')
    assert result.kind == 'item_query'
    assert result.item.base_key == 'minecraft:enchanted_book'


def test_parse_112_name_syntax():
    parser = RecipeParser()
    text = 'recipes.addShaped("CTLeggings", <minecraft:iron_leggings>, [[<minecraft:iron_ingot>, <minecraft:iron_ingot>, <minecraft:iron_ingot>],[<minecraft:iron_ingot>, null, <minecraft:iron_ingot>],[<minecraft:iron_ingot>, null, <minecraft:iron_ingot>]]);'
    recipe = parser.parse(text).recipe
    assert recipe.name == 'CTLeggings'
    assert recipe.output.raw == '<minecraft:iron_leggings>'


def test_parse_extreme_recipe_with_escaped_whitespace_from_clipboard():
    parser = RecipeParser()
    text = r'''mods.avaritia.ExtremeCrafting.addShaped(<energyadditions:easolartype10>,\n\t[[null, null, null, null, null, null, null, null, null],\n\t[null, <Avaritia:Resource:5>, <energyadditions:eabeesolartype6>, <energyadditions:easolarp6>, <energyadditions:easolarp5>, <energyadditions:easolarp6>, <energyadditions:easolartype9>, <Avaritia:Resource:5>, null],\n\t[null, <energyadditions:eabeesolartype6>, <gendustry:HoneyComb:515>, <cubixcollectors:compressedNeutroniumX3>, <energyadditions:eaenergysource>, <cubixcollectors:compressedNeutroniumX3>, <ExtraBees:honeyComb:26>, <energyadditions:easolartype9>, null],\n\t[null, <AdvancedSolarPanel:asp_crafting_items:18>, <cubixcollectors:compressedNeutroniumX3>, <AdvancedSolarPanel:asp_crafting_items:14>, <energyadditions:eaadvmechbase>, <AdvancedSolarPanel:asp_crafting_items:14>, <cubixcollectors:compressedNeutroniumX3>, <AdvancedSolarPanel:asp_crafting_items:18>, null],\n\t[null, <draconicrevolt:der_demonicblock:2>, <energyadditions:eakvantumcore:*>, <energyadditions:eaadvmechbase>, <ExtraUtilities:cobblestone_compressed:7>, <energyadditions:eaadvmechbase>, <energyadditions:eakvantumcore:*>, <draconicrevolt:der_demonicblock:2>, null],\n\t[null, <AdvancedSolarPanel:asp_crafting_items:18>, <cubixcollectors:compressedNeutroniumX3>, <AdvancedSolarPanel:asp_crafting_items:14>, <energyadditions:eaadvmechbase>, <AdvancedSolarPanel:asp_crafting_items:14>, <cubixcollectors:compressedNeutroniumX3>, <AdvancedSolarPanel:asp_crafting_items:18>, null],\n\t[null, <energyadditions:easolartype9>, <ExtraBees:honeyComb:26>, <cubixcollectors:compressedNeutroniumX3>, <energyadditions:eaenergysource>, <cubixcollectors:compressedNeutroniumX3>, <gendustry:HoneyComb:515>, <energyadditions:eadracsolartype6>, null],\n\t[null, <Avaritia:Resource:5>, <energyadditions:easolartype9>, <draconicrevolt:der_demoniccore>, <energyadditions:eaadvmechbase>, <draconicrevolt:der_demoniccore>, <energyadditions:eadracsolartype6>, <Avaritia:Resource:5>, null],\n\t[null, null, null, null, null, null, null, null, null]]);'''
    recipe = parser.parse(text).recipe
    assert recipe.recipe_type == 'avaritia_extreme_shaped'
    assert recipe.output.raw == '<energyadditions:easolartype10>'
    assert recipe.grid_w == 9
    assert recipe.grid_h == 9
    assert recipe.matrix[4][2].item.meta_mode == MetaMode.WILDCARD
    assert recipe.matrix[4][4].item.meta_value == 7


def test_parse_extreme_recipe_matrix_with_nbt_item_references():
    parser = RecipeParser()
    text = r'''mods.avaritia.ExtremeCrafting.addShaped(<energyadditions:eareplicatorupgrade2>,\n\t[[null, null, null, null, <IC2:itemDensePlates:8>, null, null, null, null],\n\t[null, null, <IC2:itemDensePlates:8>, <IC2:itemDensePlates:8>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <IC2:itemDensePlates:8>, <IC2:itemDensePlates:8>, null, null],\n\t[null, <IC2:itemDensePlates:8>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <energyadditions:easolartype1>, <Avaritia:Resource:5>, <energyadditions:easolartype1>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <IC2:itemDensePlates:8>, null],\n\t[null, <IC2:itemDensePlates:8>, <energyadditions:easolartype1>, <Avaritia:Singularity:2>, <energyadditions:eaomegacore>, <Avaritia:Singularity:2>, <energyadditions:easolartype1>, <IC2:itemDensePlates:8>, null],\n\t[<IC2:itemDensePlates:8>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <Avaritia:Resource:5>, <energyadditions:eaomegacore>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <energyadditions:eaomegacore>, <Avaritia:Resource:5>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <IC2:itemDensePlates:8>],\n\t[null, <IC2:itemDensePlates:8>, <energyadditions:easolartype1>, <Avaritia:Singularity:2>, <energyadditions:eaomegacore>, <Avaritia:Singularity:2>, <energyadditions:easolartype1>, <IC2:itemDensePlates:8>, null],\n\t[null, <IC2:itemDensePlates:8>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <energyadditions:easolartype1>, <Avaritia:Resource:5>, <energyadditions:easolartype1>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <IC2:itemDensePlates:8>, null],\n\t[null, null, <IC2:itemDensePlates:8>, <IC2:itemDensePlates:8>, <minecraft:enchanted_book>.withTag({StoredEnchantments: [{lvl: 3 as short, id: 35 as short}]}), <IC2:itemDensePlates:8>, <IC2:itemDensePlates:8>, null, null],\n\t[null, null, null, null, <IC2:itemDensePlates:8>, null, null, null, null]]);'''
    recipe = parser.parse(text).recipe
    assert recipe.recipe_type == 'avaritia_extreme_shaped'
    assert recipe.matrix[1][4].raw.startswith('<minecraft:enchanted_book>.withTag(')


def test_parse_matrix_cell_wrapped_in_crafttweaker_call():
    parser = RecipeParser()
    text = 'recipes.addShaped(<energyadditions:aenergyarmorchest:27>, [[mods.example.wrap(<energyadditions:aenergyarmorchest:1>), <minecraft:diamond>]]);'
    recipe = parser.parse(text).recipe
    assert recipe.output.raw == '<energyadditions:aenergyarmorchest:27>'
    assert recipe.matrix[0][0].raw == '<energyadditions:aenergyarmorchest:1>'
    assert recipe.matrix[0][1].raw == '<minecraft:diamond>'
