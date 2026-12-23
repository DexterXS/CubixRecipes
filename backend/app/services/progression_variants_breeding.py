"""Conservative Forestry ecosystem variant progression.

Raw NBT allele UIDs are data, not instructions. Known Forestry 4.2.16
species derive from the shortest explicit parent pair chain, not prices or
the English/Russian name of a species. Unknown/custom species receive only
a wide low-confidence band for the verified container/caste role.
"""
from __future__ import annotations
import re

F="https://github.com/ForestryMC/ForestryMC/blob/v4.2.16/src/main/java/forestry/"
BEE=F+"apiculture/genetics/BeeDefinition.java"
HIVE=F+"apiculture/worldgen/HiveDescription.java"
TREE=F+"arboriculture/genetics/TreeDefinition.java"
B="https://www.curseforge.com/minecraft/mc-mods/binnies-mods"
BOTANY_COLORS="https://www.curseforge.com/minecraft/mc-mods/binnies-mods/files/2224710"
G="https://old-minecraft.bdew.net/gendustry/"
# Minimum number of explicit mutations from known base specimens.
# Extracted from 4.2.16 BeeDefinition.registerMutations and TreeDefinition.
# Common / Cultivated / Sinister / Fiendish use documented loops over roots.
# No addon species or conjectural unknown-root branches are in these maps.
_BEE_DEPTH={'Ended':0,'Forest':0,'Marshy':0,'Meadows':0,'Modest':0,'Monastic':0,'Steadfast':0,'Tropical':0,'Valiant':0,'Wintry':0,'Common':1,'Heroic':1,'Leporine':1,'Merry':1,'Tipsy':1,'Cultivated':2,'Diligent':3,'Noble':3,'Sinister':3,'Fiendish':4,'Frugal':4,'Majestic':4,'Miry':4,'Rural':4,'Tricky':4,'Unweary':4,'Austere':5,'Boggy':5,'Demonic':5,'Farmerly':5,'Imperial':5,'Industrious':5,'Agrarian':6,'Exotic':6,'Icy':6,'Secluded':6,'Vindictive':6,'Edenic':7,'Glacial':7,'Hermitic':7,'Vengeful':7,'Avenging':8,'Spectral':8,'Phantasmal':9}
_TREE_DEPTH={'AcaciaVanilla':0,'Birch':0,'DarkOak':0,'Jungle':0,'Oak':0,'Spruce':0,'Larch':1,'Lime':1,'Padauk':1,'Teak':1,'Willow':1,'Balsa':2,'Cherry':2,'Ipe':2,'Kapok':2,'Maple':2,'Pine':2,'Poplar':2,'Acacia':3,'Ebony':3,'Lemon':3,'Papaya':3,'Sequioa':3,'Walnut':3,'Chestnut':4,'Cocobolo':4,'Date':4,'Mahoe':4,'Mahogony':4,'Plum':4,'Zebrawood':4,'Sipiri':5,'Wenge':5,'Baobab':6}
# UIDs may appear as UID0/UID1/allele values in actual catalogue NBT.
# Require quoted exact namespace/value and reject substring matches.
_UID=re.compile(r'(?:"?(?:UID0|UID1|allele)"?\s*:\s*)["\']forestry\.(species|tree)([A-Za-z]+)["\']')
_CUSTOM_SPECIES=re.compile(r'(?:"?(?:UID0|UID1|allele)"?\s*:\s*)["\'](?:extrabees\.species\.|gendustry\.bee\.|extratrees\.(?:species|tree)[.A-Za-z]*|binnie\.[^"\']*(?:species|tree))[A-Za-z0-9_.-]*["\']',re.IGNORECASE)
_BEE_ROOTS={'Forest','Marshy','Meadows','Modest','Tropical','Wintry'}
_FOREST_BEE={'forestry:beequeenge','forestry:beedronege','forestry:beeprincessge','forestry:beelarvaege'}
_FOREST_TREE={'forestry:sapling','forestry:pollenfertile','forestry:leaves'}
_FOREST_BUTTERFLY={'forestry:butterflyge','forestry:serumge','forestry:caterpillarge'}
_GENETIC={'genetics:serum','genetics:serumarray','gendustry:genesample','gendustry:genetemplate'}
_GENETIC_INPUT={'genetics:sequence','gendustry:genesampleblank','gendustry:geneticsprocessor','gendustry:envprocessor','gendustry:upgradearrame','gendustry:labware','gendustry:mutagentank','gendustry:beereceptacle','gendustry:powermodule','gendustry:climatemodule','gendustry:upgradeframe','gendustry:fluid.mutagen','gendustry:fluid.liquiddna','gendustry:fluid.protein','gendustry:mutagenbucket','gendustry:mutagencan','gendustry:liquiddnabucket','gendustry:liquiddnacan','gendustry:proteinbucket','gendustry:proteincan'}
_TREE_WOOD={'forestry:logs','forestry:planks','forestry:slabs','forestry:slabsdouble','forestry:fences','forestry:stairs','extratrees:log','extratrees:planks','extratrees:fence','extratrees:slab','extratrees:doubleslab','extratrees:stairs','extratrees:door','extratrees:gate'}
_FIREPROOF={'forestry:logsfireproof','forestry:planksfireproof','forestry:slabsfireproof','forestry:slabsdoublefireproof','forestry:fencesfireproof','forestry:stairsfireproof'}
_PATTERNS={'extratrees:carpentry','extratrees:stainedglass','extratrees:panel','extratrees:multifence'}
_BOTANY_SOIL={'botany:soil','botany:loam','botany:flowerbed','botany:soilnoweed','botany:loamnoweed','botany:flowerbednoweed'}
_BOTANY_FLORA={'botany:seed','botany:pollen','botany:itemflower','botany:flower'}
_BOTANY_PIGMENT={'botany:pigment','botany:clay','botany:ceramic','botany:ceramicbrick','botany:ceramicpattern','botany:stained'}
_PRODUCTS={'forestry:beecombs','forestry:propolis','forestry:fruits','forestry:pollen','extrabees:honeycomb','extrabees:honeydrop','extrabees:propolis','extratrees:food','gendustry:honeycomb','gendustry:honeydrop'}

def _ev(lo,hi,reason,sources,confidence="low"):
    if isinstance(sources,str):sources=[sources]
    return {"stage_min":lo,"stage_max":hi,"confidence":confidence,"reason":reason,
            "sources":list(sources),"scope":"upstream_1.7.10","kind":"mod_landmark"}

def _variant_chain(raw,kind):
    if _CUSTOM_SPECIES.search(raw):return None
    matches={species for k,species in _UID.findall(raw) if k==kind}
    if not matches:return None
    depth=_BEE_DEPTH if kind=="species" else _TREE_DEPTH
    # Mixed unknown and known alleles are still partly unknown; do not score
    # them using the one tractable allele as if both parents were known.
    if not matches.issubset(depth):return None
    return max(depth[n] for n in matches),matches

def _bee_band(depth,species):
    if depth==0:
        if species.issubset(_BEE_ROOTS):return (2,3)
        if "Ended" in species:return (4,5)
        return (2,4) # dungeon/trading/rare original base specimens
    if depth<=2:return (3,4)
    if depth<=4:return (3,5)
    if depth<=6:return (4,5)
    return (5,6)

def _tree_band(depth):
    if depth==0:return (1,3)
    if depth<=2:return (2,4)
    if depth<=4:return (3,5)
    return (4,6)

def breeding_progression_evidence(info:dict,semantic:dict)->dict|None:
    if not isinstance(info,dict):return None
    reg=info.get("registry")
    if not isinstance(reg,str) or type(info.get("meta")) is not int:return None
    reg=reg.casefold()
    raw=info.get("raw") or ""
    if not isinstance(raw,str):raw=""
    text=" ".join(str(info.get(k) or "") for k in ("name","display_ru","display_en")).casefold()
    if any(w in text for w in ("creative","творческ","debug","отладки","отключен")):return None
    if reg in _GENETIC:
        # The genetic tool chain has a stage regardless of its stored trait.
        # Where an actual known species UID appears, use its mutation depth
        # only to refine that chain's lower stage. Never read arbitrary traits
        # as a quantified rarity or assign a stage to their intrinsic value.
        bee=_variant_chain(raw,"species");tree=_variant_chain(raw,"tree")
        full=reg in {"genetics:serumarray","gendustry:genetemplate"}
        source=[B] if reg.startswith("genetics:") else [G+"sampler/",G+"imprinter/"]
        lo,hi=(4,6) if full else (4,5)
        species=bee or tree
        if species:
            d,names=species
            lo=max(lo,(_bee_band(d,names) if bee else _tree_band(d))[0])
            hi=max(hi,lo+1)
            hi=min(7,hi)
            source.append(BEE if bee else TREE)
            reason=f"Генетический носитель требует генетической лаборатории; для обнаруженных исходных видов минимальная длина штатной селекции — {d} мутаций, но геном и условия сервера могут отличаться."
        else:
            reason="Генетический носитель относится к лабораторной стадии; конкретная редкость аллеля или вида и его серверный способ получения не установлены."
        return _ev(lo,hi,reason,source,"medium" if species else "low")
    if reg in _GENETIC_INPUT:
        return _ev(3,5,"Лабораторный компонент или реагент технологии переноса генов, не сам генетический вид.",[G,B])
    if reg in _FOREST_BEE:
        result=_variant_chain(raw,"species")
        if result:
            d,species=result;lo,hi=_bee_band(d,species)
            if reg.endswith("beelarvaege"):lo=max(lo,3);hi=max(lo,hi)
            if reg.endswith("beequeenge"):hi=max(hi,3)
            return _ev(lo,hi,f"В официальной цепочке установленных видов требуется минимум {d} последовательных мутаций от исходного вида; это ориентир, не гарантия фактической селекции на сервере.",[BEE,HIVE],"medium")
        return _ev(2,6,"Известен тип пчелы (каста), но не подтверждена серверная ветвь её вида; стадия отдельных пчёл может значительно различаться.",[BEE,HIVE])
    if reg in _FOREST_TREE:
        result=_variant_chain(raw,"tree")
        if result:
            d,species=result;lo,hi=_tree_band(d)
            if reg.endswith("pollenfertile"):lo=max(lo,2)
            return _ev(lo,max(hi,lo),"Известна штатная глубина селекции вида дерева: минимум %d мутаций; генетические варианты и получение на сервере могут отличаться."%d,TREE,"medium")
        return _ev(2,5,"Известно, что предмет относится к виду дерева Forestry; конкретная порода, геном и путь её получения не доказаны.",TREE)
    if reg in _FOREST_BUTTERFLY:
        return _ev(2,5,"Развитие бабочек включает генетические виды и селекцию; стадия конкретного вида неизвестна.",F+"lepidopterology/items/ItemRegistryLepidopterology.java")
    if reg in _TREE_WOOD:
        return _ev(2,5,"Деревянный строительный материал после получения соответствующей породы; зависимость от сложности конкретного дерева неизвестна.",TREE if reg.startswith("forestry:") else B)
    if reg in _FIREPROOF:
        return _ev(3,5,"Огнестойкий обработанный деревянный материал после получения обычной породы.",F+"arboriculture/blocks/BlockRegistryArboriculture.java")
    if reg in _PATTERNS:
        return _ev(3,4,"Узорная отделка Extra Trees использует инструменты/машины обработки древесины и стекла; рисунок не определяет стадию.",B,"medium")
    if reg in _BOTANY_SOIL:
        return _ev(2,3,"Почвенный субстрат относится к начальной инфраструктуре селекции цветов и регулированию условий.",B,"medium")
    if reg in _BOTANY_FLORA:
        return _ev(2,5,"Цветок, пыльца или росток наследует признаки сорта; этап отдельного сорта нельзя установить только по типу предмета.",B)
    if reg in _BOTANY_PIGMENT:
        return _ev(2,4,"Цветной пигмент и производная керамика/стекло относятся к цветоводству; цвет и узор сами по себе не устанавливают редкость или стадию.",BOTANY_COLORS)
    if reg in _PRODUCTS:
        return _ev(2,6,"Это продукт пчеловодства или лесоводства; отдельный выход и доступность определяются конкретным видом, не общей формой предмета.",G+"configuration/adding-custom-bees/adding-honey-drops-and-combs/" if reg.startswith("gendustry:") else B if not reg.startswith("forestry:") else BEE)
    return None
