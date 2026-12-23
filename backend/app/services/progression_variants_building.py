"""Typical access bands for documented building variants, not verified pack gates.

ForgeMultipart stores the *base material* independently of the shape in `mat`.
Chisel cosmetic metadata does not establish a progression tier; use exact
registered material families, including documented base crafting recipes.
CubixDeco is described by the server owner as decorative, but individual
furniture recipes/acquisition are not publicly documented. Never infer events,
admin items, or expensive materials from a cosmetic theme alone.
"""
from __future__ import annotations

import re

_MICRO_SOURCES = (
    'https://www.curseforge.com/minecraft/mc-mods/forge-multi-part/files/2242993',
    'https://github.com/Chicken-Bones/ForgeMultipart/blob/1dcf8e6740f368c6a30781f0a0051b999b04e33e/src/codechicken/microblock/ItemMicroPart.scala',
)
_CHISEL_SOURCES = (
    'https://www.curseforge.com/minecraft/mc-mods/chisel',
    'https://github.com/GTNewHorizons/Chisel/blob/cd01d17338b741ef0235bce5142e5bb74fcaca7a/src/main/java/team/chisel/Features.java',
)
_DECO_SOURCES = ('https://cubixworld.net/servers/hitech', 'https://cubixworld.net/servers/hitech-mobile')
# Only accept the exact material-only NBT shape used by registered microblock
# variants. Unexpected additional fields remain unknown; never scrape a nested
# or arbitrary `mat` field and mistake it for the item’s material.
_MICRO = re.compile(r'^<ForgeMicroblock:microblock(?::\d+)?>\.withTag\(\{\s*(?:mat|"mat")\s*:\s*"([A-Za-z0-9_|.:-]{1,180})"\s*\}\)$')


def _landmark(band, reason, sources, scope='upstream_1.7.10', confidence='low'):
    return {'stage_min':band[0], 'stage_max':band[1], 'confidence':confidence,
            'reason':reason, 'sources':list(sources), 'scope':scope, 'kind':'mod_landmark'}


# Exact source-registered Chisel variant families; appearance metadata and
# names like "factory" or "hex" are not advanced technology just because of
# the texture. Basic/special materials are deliberately separate.
_CHISEL_FAMILIES = {}
def _chisel_families(names, band, reason, confidence='medium'):
    for key in names.split():
        _CHISEL_FAMILIES[key.casefold()] = (band,reason,confidence)

_chisel_families('andesite diorite granite cobblestone mossy_cobblestone dirt sandstone sandstone2 sandstone_scribbles stonebricksmooth '
                 'marble marble_slab marble_pillar marble_pillar_slab limestone limestone_slab leaves '
                 'oak_planks spruce_planks birch_planks jungle_planks acacia_planks dark_oak_planks '
                 'brickCustom carpet carpet_block paperwall paperwall_block woolen_clay grimstone holystone cubit hempcrete hempcretesand '
                 'sand_snakestone stone_snakestone futura',
                 (1,2),'Резная декоративная разновидность обычного камня, грунта, дерева, растительного сырья или простой строительной смеси.')
_chisel_families('glass glass2 glass_pane stained_glass_forestry ice ice_pillar packedice packedice_pillar bookshelf '
                 'concrete nucrete factoryblock factoryblock2 tyrian nation rebel road_line warningSign',
                 (1,3),'Декоративная разновидность строительного материала, обычного остекления или простой мебели.')
_chisel_families('aluminumblock copperblock leadblock silverblock tinblock iron_bars iron2 iron_block gold2 gold_block lapis_block redstone_block',
                 (2,3),'Декоративная разновидность обычного металла или минерального блока; доступ зависит от исходного ресурса.')
_chisel_families('bronzeblock steelblock', (3,4),'Декоративная разновидность промышленного сплава; доступ зависит от получения сплава.')
_chisel_families('diamond_block emerald_block uraniumblock obsidian obsidian_snakestone quartz_block nether_brick netherrack glowstone glotek laboratoryblock neonite lavastone waterstone',
                 (3,4),'Вариант требует соответствующего более редкого, специального или измеренческого материала.')
_chisel_families('end_Stone purpur voidstone voidstone2 voidstoneRunic voidstonePillar voidstonePillar2',
                 (3,5),'Декоративная группа связана с материалами Края или эндер-компонентами; точное получение на сервере не подтверждено.', 'low')
_chisel_families('antiBlock fantasyblock fantasyblock2 futuraCircuit hexPlating hexLargePlating sveltstone '
                 'technical technical2 technical3 technical4 templeblock mossy_templeblock cloud present valentines',
                 (1,4),'Документированная декоративная группа Chisel; стиль текстуры не определяет сложность реального получения.', 'low')
_chisel_families('beacon', (4,5),'Вариант семейства маяков обычно связан с базовым маяком и звездой Нижнего мира.')
_chisel_families('chisel ballomoss cloudinabottle smashingrock', (1,3),'Обычный строительный инструмент или расходный предмет Chisel.', 'low')
_chisel_families('diamondChisel obsidianChisel', (3,4),'Инструмент из алмазного или обсидианового семейства; конкретный режим сервера неизвестен.')
_chisel_families('netherStarChisel', (4,6),'Стамеска семейства звезды Нижнего мира; фактическое получение может отличаться.', 'low')
_chisel_families('autoChisel upgrade', (3,5),'Автоматизация резьбы или её улучшение; точные цепочки сервера не подтверждены.', 'low')

_STAIR_GROUPS = {'aluminum': 'aluminumblock', 'ice': 'ice', 'packedice': 'packedice',
                 'marble': 'marble', 'limestone': 'limestone'}
_COLOR = r'(?:white|orange|magenta|lightblue|yellow|lime|pink|gray|lightgray|cyan|purple|blue|brown|green|red|black)'

def _chisel_rule(part):
    part = part.casefold()
    # Exact family recognition, not arbitrary name-prefix fallback.
    if part in _CHISEL_FAMILIES:
        return _CHISEL_FAMILIES[part]
    stairs = re.fullmatch(r'([a-z]+)_stairs\.[0-9]+', part)
    if stairs and stairs[1] in _STAIR_GROUPS:
        return _CHISEL_FAMILIES[_STAIR_GROUPS[stairs[1]]]
    if re.fullmatch(r'stained_glass_(?:pane_)?'+_COLOR, part):
        return _CHISEL_FAMILIES['glass']
    if re.fullmatch(r'(?:pumpkin|jackolantern|torch)(?:[1-9]|1[0-6])',part):
        return ((1,2),'Резной вариант тыквы, светильника или факела из простого строительного сырья.','medium')
    return None

# Minecraft-material declarations in the ForgeMultipart catalogue are exact
# base ID (+ optional numeric variant), not guesses from the sprite.
_VANILLA_BANDS = {}
for _band, _names in [((1,2),'dirt grass cobblestone mossy_cobblestone stone stonebrick sandstone sand clay clay_block '
                       'brick_block hardened_clay stained_hardened_clay leaves leaves2 log log2 planks wool snow ice mycelium glass stained_glass bookshelf'),
                     ((2,3),'coal_block iron_block gold_block lapis_block redstone_block'),
                     ((3,4),'diamond_block emerald_block obsidian glowstone nether_brick netherrack quartz_block soul_sand packed_ice sponge'),
                     ((4,5),'end_stone')]:
    _VANILLA_BANDS.update({name:_band for name in _names.split()})
# Material strings identify metal variants stored in these registered blocks.
# Meta selection is exact and not a general assumption about order.
_METAL_STORAGE = {'ThermalFoundation:Storage': {**{i:(2,3) for i in range(6)}, **{i:(3,4) for i in range(7,12)}, 12:(4,5)},
                  'ImmersiveEngineering:storage': {**{i:(2,3) for i in range(5)}, **{i:(3,4) for i in range(5,8)}}}
_NAME_ADVANCED = re.compile(r'\b(?:infinity|neutronium|awakened draconium|infinit[yе]|нейтрони\w*|бесконечност\w*|пробужд[её]нн\w* дракони\w*)\b',re.I)
_NAME_SPECIAL = re.compile(r'\b(?:enderium|draconium|iridium|manyullyn|unstable|эндериум\w*|дракони\w*|ириди\w*|мануллинов\w*|нестабильн\w*)\b',re.I)


def _micro_rule(info, semantic):
    raw=info.get('raw')
    match=_MICRO.fullmatch(raw.strip()) if isinstance(raw,str) else None
    if not match:
        return None
    material=match[1]
    if material.startswith('minecraft:'):
        base=re.sub(r'_\d+$','',material.split(':',1)[1])
        band=_VANILLA_BANDS.get(base)
        if band:
            return _landmark(band,f'Материал микроблока указан в NBT: {material}. Резка сохраняет базовый материал; этап доступа оценивается по его обычному получению.',_MICRO_SOURCES,confidence='medium')
    if material.casefold().startswith('chisel:'):
        part=re.sub(r'_\d+$','',material.split(':',1)[1])
        found=_chisel_rule(part)
        if found:
            band,reason,confidence=found
            return _landmark(band,f'Материал микроблока из NBT: {material}. {reason}',_MICRO_SOURCES+_CHISEL_SOURCES,confidence=confidence)
    for registry, bands in _METAL_STORAGE.items():
        if material == registry:
            meta=0
        elif material.startswith(registry+'_') and material[len(registry)+1:].isdigit():
            meta=int(material[len(registry)+1:])
        else:
            continue
        if meta in bands:
            return _landmark(bands[meta],f'Материал NBT: {material}, соответствующий металлический блок. Этап зависит от получения этого металла или сплава.',_MICRO_SOURCES)
    text=' '.join(str(info.get(k) or '') for k in ('name','display_ru','display_en'))
    # Explicitly named advanced resource: not a claim that the variant is
    # obtainable at a specific stage. Huge generic bands avoid false precision.
    if _NAME_ADVANCED.search(text):
        return _landmark((5,7),f'Материал NBT: {material}; название указывает на редкий продвинутый материал. Точный порог получения не подтверждён.',_MICRO_SOURCES)
    if _NAME_SPECIAL.search(text):
        return _landmark((3,6),f'Материал NBT: {material}; название указывает на специализированный материал. Реальный этап его получения не подтверждён.',_MICRO_SOURCES)
    # Material ID is known, but its game access is not. Never assume a
    # machinery-textured panel inherits an early stone/wood stage.
    return _landmark((2,6),f'Материал NBT: {material}; этап получения базового блока неизвестен. Резка микроблоков описана документацией, диапазон отражает неопределённость, а не проверенный доступ.',_MICRO_SOURCES)

# CubixWorld confirms a decorative mod, not the recipes of each object. Restrict
# low-confidence typical bands to recognised household sets and avoid all
# seasonal/event/premium/unnamed entries; these may have unrelated access.
_DECO_ORDINARY = re.compile(r'^(?:fridge|refrigerator(?:_[a-z0-9]+)?|kitchen_[a-z0-9_]+|curbs?|curb_[a-z0-9_]+|microvolna|oven\d*|rustic_[a-z0-9_]+|'
                            r'bucket_pumpkins|corn_plate|jar|juice_jar|plate\d*|potato_chip|watermelon_plate|periphery|wine_rack_\d+|'
                            r'bed\d+|big_bed_\d+|shelves\d*|shelves_\d+|wardrobe_\d+|shelf_\d+|bedside_table|nightstand|crb_\d+|'
                            r'lamp_wall|candles?|luminaire_\d+|curtains_\d+|vannaya\d*|toilet(?:_paper|\d*)|hyg_\d+|washing|potty_\d+|mirror|washstand\d*|wash_\d+|'
                            r'lamp\d+|tablelamp|chandelier(?:_\d+)?|bamboo_[a-z0-9_]+|pottedplant|big_plant|bonsai|bush_wall|cactus_pot|flower_pot_\d+|green_wall|plant_in_pot|pots_on_walls|rose_in_glass|'
                            r'armchair|bar_chair_[a-z]+|chair\d*|chaire|comfychair|dark_chair|dreamy_[a-z0-9_]+|grey_chair|rockingchair|ottoman(?:_\d+)?|dark_stool|spitting_chair|grey_sofa(?:_part\d+)?|white_sofa\d*|'
                            r'fireplace\d+|dark_table|desk\d*|double_dark_table|small_table|table\d*|table_\d+|glass_table_[a-z]+|flatscreentv|tv_\d+|'
                            r'books?\d+|chessboard|globe|paper|polarrug|pc_\d+|laptop_\d+|hanger|fishing_net_decoration|latter|bookshelf_\d+|cupboard\d*|cupboard_[a-z]+|dark_cupboard|dark_shelves|'
                            r'park_[a-z0-9_]+|lantern|black_lamp_wall|golden_light_wall|trash_\d+|toy\d+|camera|jacuzzi_\d+|picnic_[a-z0-9_]+|'
                            r'rose|vine_\d+|plant_pot_chain|flowers_in_wheel|three_pots|wall_plant|chaise|round_table|furnitureCatalog)$',re.I)
_UNKNOWN_NAME = re.compile(r'безымян|сообщите автору|creative|творческ|debug|отлад|admin|премиум|premium|exclusive|эксклюзив|event|событи|halloween|helloween|рождеств|новогод|санта',re.I)


def building_progression_evidence(info: dict, semantic: dict) -> dict | None:
    if not isinstance(info,dict):
        return None
    registry=info.get('registry')
    meta=info.get('meta')
    if not isinstance(registry,str) or type(meta) is not int or meta<0 or meta>=32767:
        return None
    text=' '.join(str(info.get(k) or '') for k in ('name','display_ru','display_en'))
    if _UNKNOWN_NAME.search(text):
        return None
    if registry=='ForgeMicroblock:microblock':
        return _micro_rule(info,semantic or {})
    mod,sep,part=registry.partition(':')
    if not sep:
        return None
    if mod=='chisel':
        found=_chisel_rule(part)
        if found:
            band,reason,confidence=found
            return _landmark(band,reason+' Оценка типичного доступа, не правило сервера.',_CHISEL_SOURCES,confidence=confidence)
    if mod=='cubixdeco' and _DECO_ORDINARY.fullmatch(part) and text.strip() and text.strip().casefold()!=part.casefold():
        return _landmark((1,3),'CubixDeco описан сервером как декоративный мод; это обычная бытовая или строительная модель. Типичный диапазон применения ранний, но рецепт, цена и момент получения именно этого предмета не подтверждены.',_DECO_SOURCES,scope='cubix')
    return None
