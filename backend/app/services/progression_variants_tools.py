"""Item-specific Tinkers' Construct 1.7.10 progression landmarks.

Material IDs are explicit observed HiTech catalogue values, corroborated by
the legacy mod source. Stage bands estimate access to materials/base tool
type, not a game's lock/unlock rule or the stage of later modifiers.
"""
from __future__ import annotations
import re
from app.services.recipe_item_rules import ITEM_RAW_PATTERN
from app.items.itempanel_merge import _top_level_fields

BASE = ('https://github.com/GTNewHorizons/TinkersConstruct/blob/'
        '9ab973bb0849f6a7860f8c14e8e8a65e69719615/src/main/java/tconstruct/')
TOOLS = BASE + 'tools/TinkerTools.java'
BUILDER = BASE + 'library/crafting/ToolBuilder.java'
TOOL_CORE = BASE + 'library/tools/ToolCore.java'
WORLD = BASE + 'world/TinkerWorld.java'
GUIDE = 'https://cubixworld.net/forum/topic/50971-gayd-po--'
EXTRA = 'https://www.curseforge.com/minecraft/mc-mods/extratic'
EXTRA_RELEASE = 'https://www.curseforge.com/minecraft/mc-mods/extratic/files/2299292'
THERMAL = 'https://github.com/CoFH/Version/blob/main/thermalfoundation_changelog.txt'
DRA = 'https://cubixworld.net/forum/topic/37293-gayd---i-'
BR = 'https://github.com/ZeroNoRyouki/BigReactors-OLD/blob/master/Changelog.md?plain=1'
AV = 'https://github.com/SpitefulFox/Avaritia/blob/master/src/main/java/fox/spiteful/avaritia/achievements/Achievements.java'

# The old base source enumerates wood through blue slime (0..17), and
# independently registers Pig Iron. Local catalogue confirms 18.
BASE_MATERIALS = {
    0: ('Дерево', 1, 2), 1: ('Камень', 1, 2), 2: ('Железо', 2, 3),
    3: ('Кремень', 1, 2), 4: ('Кактус', 1, 2), 5: ('Кость', 1, 2),
    6: ('Обсидиан', 2, 3), 7: ('Камень Нижнего мира', 2, 3),
    8: ('Слизь', 1, 2), 9: ('Бумага', 1, 2),
    10: ('Кобальт', 3, 4), 11: ('Ардит', 3, 4), 12: ('Мануллин', 4, 5),
    13: ('Медь', 2, 3), 14: ('Бронза', 2, 3), 15: ('Алюмит', 3, 4),
    16: ('Сталь', 3, 4), 17: ('Синяя слизь', 2, 3), 18: ('Свиное железо', 3, 4),
}
# These exact extra material IDs are repeated consistently in the HiTech
# part records, with the respective material's progression corroborated by
# mod documentation. No estimate for unknown proprietary material IDs.
INTEGRATED_MATERIALS = {
    1020: ('Инвар', 3, 4, THERMAL), 1021: ('Никель', 2, 3, THERMAL),
    1022: ('Свинец', 2, 3, THERMAL), 1023: ('Серебро', 2, 3, THERMAL),
    1024: ('Платина', 3, 4, THERMAL), 1025: ('Электрум', 3, 4, THERMAL),
    500: ('Нейтроний', 5, 6, AV), 501: ('Бесконечность', 7, 7, AV),
}
EXTRA_MATERIALS = {
    143: ('Истинный кварц', 2, 3, 'https://github.com/AppliedEnergistics/ae2-site-archive'),
    165: ('Перидот', 2, 4, EXTRA), 166: ('Рубин', 2, 4, EXTRA),
    167: ('Сапфир', 2, 4, EXTRA),
    171: ('Тёмная сталь', 3, 4, 'https://github.com/GTNewHorizons/EnderIO/blob/master/ReleaseNotes.txt'),
    178: ('Драконий', 3, 4, DRA), 179: ('Пробуждённый драконий', 5, 6, DRA),
    181: ('Йеллориум', 2, 3, BR), 182: ('Цианит', 4, 5, BR),
    183: ('Блутоний', 4, 5, BR), 184: ('Лудикрит', 5, 6, BR),
    185: ('Бедрокий', 5, 6, 'https://www.curseforge.com/minecraft/mc-mods/extra-utilities'),
    189: ('Эндериум', 4, 5, THERMAL), 190: ('Сигналум', 3, 4, THERMAL),
    191: ('Ламиум', 3, 4, THERMAL), 2000: ('Константан', 2, 3, EXTRA_RELEASE),
}
# TConstruct registers the concrete part names; ExtraTiC uses its own
# spelling (battelSign, Blot, etc.) in this specific catalogue.
TC_PARTS = frozenset('toolRod pickaxeHead shovelHead hatchetHead binding toughBinding toughRod heavyPlate swordBlade wideGuard handGuard crossbar knifeBlade frypanHead signHead chiselHead scytheBlade broadAxeHead excavatorHead largeSwordBlade hammerHead arrowhead ShurikenPart BowLimbPart CrossbowLimbPart CrossbowBodyPart toolShard fullGuard'.split())
ET_PARTS = frozenset('arrowhead axeHead battelSign binding chiselHead chunk crossbar excavatorHead frypanHead fullGuard hammerHead knifeBlade largeGuard largeSwordBlade largeplate lumberaxeHead mediumGuard pickaxeHead scytheHead shovelHead swordBlade toolrod toughbind toughrod shuriken BowLimb CrossbowLimb CrossbowBody Blot'.split())

# Exact required parts per registered ToolBuilder normal tool. For ranged
# items the non-material index slots (bowstring/fletching) are separately
# recognized only at the observed basic variant ID 0, not as material IDs.
_TOOL_FIELDS = {}
for r in 'shovel hatchet frypan battlesign chisel ThrowingKnife'.split():
    _TOOL_FIELDS[r] = ('Head', 'Handle')
for r in 'pickaxe broadsword longsword rapier dagger cutlass mattock Javelin ShortBow ArrowAmmo BoltAmmo'.split():
    _TOOL_FIELDS[r] = ('Head', 'Handle', 'Accessory')
for r in 'lumberaxe cleaver scythe excavator hammer battleaxe Shuriken LongBow Crossbow'.split():
    _TOOL_FIELDS[r] = ('Head', 'Handle', 'Accessory', 'Extra')
_HEAVY = frozenset('lumberaxe cleaver scythe excavator hammer battleaxe'.split())
_SPECIAL_SLOT = {'ShortBow': {'Handle'}, 'LongBow': {'Handle'}, 'Crossbow': {'Accessory'},
                 'ArrowAmmo': {'Accessory'}, 'BoltAmmo': {'Accessory'}}
# Names/meta from catalogue and verified guide about initial pattern station,
# metal smeltery and Tool Forge. Exclude decorative or unknown subtypes.
_STATIONS = {
    'ToolStationBlock': {m: (1, 2) for m in [0,1,2,3,4,5,10,11,12,13]},
    'ToolForgeBlock': {m: (3, 5) for m in range(14)},
    'CraftingStation': {0: (1, 2)},
    'CraftingSlab': {0:(1,2),1:(1,2),2:(1,2),3:(1,2),4:(1,2),5:(3,4)},
    'FurnaceSlab': {0: (1, 2)},
    'blankPattern': {0:(1,2),1:(2,3),2:(2,3)},
    'manualBook': {0:(1,2),1:(1,2),2:(2,3),3:(3,4),4:(3,4)},
    'Pattern': {m:(1,2) for m in range(4)},
    'Cast': {m:(2,3) for m in range(4)},
    'gearCast': {0:(2,3)}, 'metalPattern': {m:(2,3) for m in (*range(23),25,26,27)}, 'woodPattern': {m:(1,2) for m in range(1,26)},
    'bowstring': {0:(1,2)}, 'fletching': {m:(1,2) for m in range(5)},
    'jerky': {m:(1,2) for m in range(6)},
    'helmetWood': {0:(1,2)},'chestplateWood':{0:(1,2)},
    'leggingsWood':{0:(1,2)},'bootsWood':{0:(1,2)},
    'Armor.DryingRack':{0:(1,2)},
    'SearedBrick':{1:(3,4),2:(3,4),3:(2,3),4:(2,3),5:(2,3)},
    'MetalBlock':{0:(3,4),1:(3,4),2:(4,5),6:(2,3),7:(2,3),8:(3,4)},
    'materials':{0:(1,2),1:(2,3),2:(2,3),3:(3,4),4:(3,4),5:(4,5),
                 14:(2,3),15:(3,4),17:(2,3),18:(2,3),22:(2,3),24:(2,3),
                 27:(2,3),28:(3,4),29:(3,4),30:(4,5),32:(3,4),33:(3,4),34:(3,4),
                 37:(2,3),38:(3,4),39:(3,4),40:(2,3),41:(4,5),42:(2,3)},
    'buckets':{0:(2,3),1:(2,3),2:(2,3),3:(2,3),4:(2,3),5:(3,4),6:(3,4),
               7:(2,3),8:(2,3),9:(4,5),10:(3,4),11:(2,3),12:(3,4),13:(2,3),
               14:(2,3),17:(2,3),18:(2,3),19:(2,3),20:(3,4),21:(3,4),22:(3,4),
               26:(3,4),27:(3,4),28:(3,4),30:(4,5)},
}
_FLUIDS = {name: band for name,band in [
    ('iron',(2,3)),('gold',(2,3)),('copper',(2,3)),('tin',(2,3)),('aluminum',(2,3)),
    ('cobalt',(3,4)),('ardite',(3,4)),('bronze',(2,3)),('alubrass',(2,3)),('manyullyn',(4,5)),
    ('alumite',(3,4)),('obsidian',(2,3)),('steel',(3,4)),('glass',(2,3)),
    ('nickel',(2,3)),('lead',(2,3)),('silver',(2,3)),('shiny',(3,4)),('invar',(3,4)),
    ('electrum',(3,4)),('lumium',(3,4)),('signalum',(3,4))]}
_INT = re.compile(r'^(-?\d+)(?:[bBsSlL])?$')


def _fields(value):
    if not isinstance(value, str) or not value.strip().startswith('{') or not value.strip().endswith('}'):
        return None
    vals = _top_level_fields(value)
    if not vals or len(vals) != len({k for k, _ in vals}):
        return None
    return dict(vals)


def _integer(value):
    m = _INT.fullmatch(value) if isinstance(value, str) else None
    return int(m.group(1)) if m else None


def _material(mat):
    if mat in BASE_MATERIALS:
        label, lo, hi = BASE_MATERIALS[mat]
        return label, lo, hi, (TOOLS, GUIDE)
    if mat in INTEGRATED_MATERIALS:
        label, lo, hi, src = INTEGRATED_MATERIALS[mat]
        return label, lo, hi, (TOOLS, src)
    if mat in EXTRA_MATERIALS:
        label, lo, hi, src = EXTRA_MATERIALS[mat]
        return label, lo, hi, (EXTRA_RELEASE, EXTRA, src)
    return None


def _hint(lo,hi,reason,sources,**extra):
    return {'stage_min':lo,'stage_max':hi,'confidence':'medium',
            'reason':reason,'sources':list(dict.fromkeys(sources)),
            'scope':'upstream_1.7.10 + observed HiTech catalogue material IDs',
            'kind':'mod_landmark',**extra}


def _composition_hint(ids, station_min=1, sources=(TOOLS,BUILDER,TOOL_CORE)):
    mats = [_material(i) for i in ids]
    if not mats or any(m is None for m in mats):
        return None
    lo = max(station_min, *(m[1] for m in mats))
    hi = max(station_min + 1, *(m[2] for m in mats))
    names = ', '.join(dict.fromkeys(m[0] for m in mats))
    return _hint(lo,hi,'Материал всех основных частей известен из InfiTool: '+names+
                 '. Оценка базового инструмента, без позднейших модификаторов.',
                 [*sources, *(s for mat in mats for s in mat[3])], material_ids=list(ids))


def tools_progression_evidence(info,semantic):
    """Return one documented stage band or None; never guess from display name."""
    if not isinstance(info,dict):
        return None
    raw = info.get('raw')
    if not isinstance(raw,str) or len(raw)>8192:
        return None
    match = ITEM_RAW_PATTERN.fullmatch(raw.strip())
    if not match:
        return None
    registry, rawmeta, nbt, count = match.groups()
    if rawmeta is not None and (not rawmeta.isdigit() or rawmeta == '32767'):
        return None
    if count not in (None,'1'):
        return None
    meta = int(rawmeta or 0)
    if info.get('registry',registry) != registry or info.get('meta',meta) != meta:
        return None
    mod,key = registry.split(':',1)
    if mod not in ('TConstruct','ExtraTiC'):
        return None
    if mod=='TConstruct' and key in _TOOL_FIELDS:
        if nbt is None:
            return None
        outer = _fields(nbt)
        if outer is None:
            return None
        fields = _fields(outer.get('InfiTool'))
        if fields is None or _integer(fields.get('Built')) != 1:
            return None
        required = _TOOL_FIELDS[key]
        special = _SPECIAL_SLOT.get(key,set())
        ids=[]
        for field in ('Head','Handle','Accessory','Extra'):
            if field not in fields:
                if field in required:
                    return None
                continue
            value=_integer(fields[field])
            if value is None or value < 0:
                return None
            if field in special:
                if value != 0:
                    return None
                continue
            ids.append(value)
        return _composition_hint(ids,3 if key in _HEAVY else 1)
    if mod=='TConstruct' and key=='BoltPart':
        # DualMat stores the second material in the actual 1.7.10 catalogue;
        # do not label it from the visible shaft name or from meta alone.
        if nbt is None:
            return None
        outer = _fields(nbt)
        pair = _fields(outer.get('DualMat')) if outer else None
        second = _integer(pair.get('Material2')) if pair else None
        if second is None:
            return None
        return _composition_hint([meta,second],2)
    if nbt is not None:
        return None
    if (mod=='TConstruct' and key in TC_PARTS) or (mod=='ExtraTiC' and key in ET_PARTS):
        # Only known namespace+part type+observed material meta combinations,
        # not arbitrary meta in an unrelated registry.
        if mod=='TConstruct':
            if key=='fullGuard' and meta not in range(16):
                return None
            if key=='toolShard' and meta not in (1,3,4,6,7,8,17,1023,1022,1021,1024,1020,1025,314,315,316,500,501,801,802):
                return None
            if meta not in BASE_MATERIALS and meta not in INTEGRATED_MATERIALS:
                return None
        elif meta not in EXTRA_MATERIALS:
            return None
        mat=_material(meta)
        if mat is None:
            return None
        label,lo,hi,sources=mat
        result = _hint(lo,hi,'Материал детали по точному registry/meta: '+label+
                     '. Этап оценивает получение материала, не модифицированного инструмента.',sources, material_ids=[meta])
        if meta in (165,166,167):
            result['confidence']='low'
        return result
    if mod=='TConstruct' and key in _STATIONS and meta in _STATIONS[key]:
        lo,hi=_STATIONS[key][meta]
        return _hint(lo,hi,'Этап базового изготовления, плавки или подготовки модульных инструментов TConstruct.',[TOOLS,GUIDE])
    if mod=='TConstruct' and meta==0 and key.startswith('fluid.molten.'):
        band=_FLUIDS.get(key.removeprefix('fluid.molten.'))
        if band:
            return _hint(*band,'Расплавленный материал сохраняет ориентир доступа исходного материала.',[TOOLS,GUIDE])
    return None
