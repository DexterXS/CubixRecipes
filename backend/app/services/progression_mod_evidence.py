"""Conservative mod-specific progression landmarks for HiTech 1.7.10.

The seven-stage scale is a project interpretation, NOT a stage numbering supplied
by the mod authors. Links establish relative progression and functionality.
Unlisted IDs/meta and opaque variants return no evidence; the calling service
can combine these anchors with actual server recipes and explicit uncertainties.
No price, rarity, item name substring without exact registry, or mod-wide
default is used to establish a stage.
"""
from __future__ import annotations

IC="https://wiki.industrial-craft.net/index.php/Tutorial%3AFirst_Steps"
IC_STORAGE="https://wiki.industrial-craft.net/index.php?title=Batbox"
IC_REPL="https://wiki.industrial-craft.net/index.php?title=Tutorial%3AReplication"
IC_REC="https://wiki.industrial-craft.net/index.php?title=Recipes_and_Resources_%28experimental%29"
AE="https://github.com/AppliedEnergistics/ae2-site-archive/blob/master/"
THERMAL="https://oldcofh.github.io/docs/thermal-expansion/other/tier-system/"
FOREST="https://github.com/ForestryMC/ForestryMC/blob/v4.2.16/src/main/java/forestry/"
GEND="https://old-minecraft.bdew.net/gendustry/"
DRA="https://forums.minecraftforge.net/topic/20251-1710betadraconic-evolution/"
DRA_AUTHOR="https://github.com/Draconic-Inc/Draconic-Evolution"
AV="https://github.com/SpitefulFox/Avaritia/blob/master/src/main/java/fox/spiteful/avaritia/achievements/Achievements.java"
AV_LANG="https://github.com/SpitefulFox/Avaritia/blob/master/src/main/resources/assets/avaritia/lang/en_US.lang"
AV_PROJECT="https://github.com/SpitefulFox/Avaritia"
CUBIX22="https://cubixworld.net/autumn-update-2022"
CUBIX24="https://cubixworld.net/autumn-update-2024"

# (registry.casefold(), exact integer meta) -> immutable tuple
_RULES={}
def _add(mod, names, meta, band, reason, sources, *, scope="upstream_1.7.10", confidence="medium"):
    if isinstance(sources,str): sources=(sources,)
    for name in names.split():
        for m in ((meta,) if isinstance(meta,int) else meta):
            key=(f"{mod}:{name}".casefold(),m)
            if key in _RULES: raise ValueError(f"duplicate progression landmark {key}")
            _RULES[key]=(band,reason,tuple(sources),scope,confidence)

def _ic(names,meta,band,reason,sources=IC):
    _add("IC2",names,meta,band,reason,sources)
_ic("blockMachine",range(0,6),(2,3),"Базовый корпус и первая цепочка электрической переработки IC2.",(IC,IC_REC))
_ic("blockGenerator",(0,1,2,3,4),(2,3),"Ранние способы получения EU для первой линии механизмов.",(IC,IC_REC))
_ic("itemPartCircuit",0,(2,3),"Базовая схема первой электрической автоматизации.")
_ic("itemPartCircuitAdv",0,(3,4),"Продвинутая схема для расширения базовой электрической инфраструктуры.")
_ic("blockMachine",12,(3,4),"Продвинутый корпус механизма после базового корпуса.")
_ic("blockMachine",13,(3,4),"Индукционная печь расширяет базовую переработку.")
_ic("blockMachine2",(4,5),(3,4),"Металлоформовка и промывка руды развивают начальную переработку.",(IC,IC_REC))
_ic("blockMachine2",3,(4,5),"Термальная центрифуга появляется после базовой обработки и более развитой энергетики.",(IC,IC_REC))
_ic("blockElectric",(0,3),(2,3),"Начальная ступень накопления/преобразования EU.",IC_STORAGE)
_ic("blockElectric",(7,4),(3,4),"Средняя ступень накопления/преобразования EU после низковольтной.",IC_STORAGE)
_ic("blockElectric",(1,5),(4,5),"Высокая ступень накопления/преобразования EU после средней.",IC_STORAGE)
_ic("blockElectric",(2,6),(5,6),"Верхняя штатная ступень накопления/преобразования EU.",IC_STORAGE)
_ic("itemBatREDischarged",0,(2,3),"Перезаряжаемый аккумулятор для начального этапа электрических механизмов.")
_ic("itemBatRE",1,(2,3),"Перезаряжаемый аккумулятор начального этапа.")
_ic("itemBatCrystal",(1,26),(4,5),"Энергетический кристалл используется в более ёмкой энергетической инфраструктуре.")
_ic("itemBatLamaCrystal",(1,26),(5,6),"Лазуротроновый кристалл необходим для верхней ступени накопления EU.")
_ic("blockMachine",14,(5,6),"Генерация жидкой материи — дорогая предварительная ступень репликации.",IC_REPL)
_ic("blockMachine2",(6,7,8),(5,6),"Хранение шаблонов, сканирование и репликация требуют развитой инфраструктуры.",IC_REPL)

def _ae(names,meta,band,reason,page):
    _add("appliedenergistics2",names,meta,band,reason,AE+page+"/index.html")
_ae("tile.BlockGrinder",0,(2,3),"Ручная переработка кварца предшествует развитой МЭ-сети.","Quartz-Grindstone")
_ae("tile.BlockCharger",0,(2,3),"Зарядка кристаллов — одна из подготовительных операций МЭ-технологий.","Charger")
_ae("tile.BlockInscriber",0,(3,4),"Изготовление процессоров необходимо для базовых узлов МЭ-сети.","Inscriber")
_ae("tile.BlockController",0,(3,4),"Контроллер расширяет сеть до многоканальной инфраструктуры.","ME-Controller")
_ae("tile.BlockDrive",0,(3,4),"Накопитель с ячейками формирует базовое автоматизируемое МЭ-хранилище.","ME-Drive")
_ae("tile.BlockCellWorkbench",0,(3,4),"Настройка ячеек после получения базового МЭ-хранилища.","Cell-Workbench")
_ae("tile.BlockEnergyCell",0,(3,4),"Базовый сетевой запас энергии.","Energy-Cell")
_ae("tile.BlockDenseEnergyCell",0,(4,5),"Увеличенная ячейка после базовой сетевой энергетики.","Dense-Energy-Cell")
for size,band in ((1,(3,4)),(4,(3,4)),(16,(4,5)),(64,(5,6))):
    _ae(f"item.ItemBasicStorageCell.{size}k",0,band,
        f"Ступень штатной ёмкости {size}К в последовательности 1К–4К–16К–64К.","%dk-ME-Storage-Cell"%size)
for meta,size,band in ((0,1,(3,4)),(1,4,(4,5)),(2,16,(4,5)),(3,64,(5,6))):
    _ae("tile.BlockCraftingStorage",meta,band,
        f"Хранилище {size}К — ступень объёма вычислительной структуры автокрафта.","Crafting-CPU")
_ae("tile.BlockCraftingUnit",(0,1),(4,5),"Компоненты вычислительной структуры автоматического изготовления.","Crafting-CPU")
for meta,size,band in ((35,1,(3,4)),(36,4,(3,4)),(37,16,(4,5)),(38,64,(5,6))):
    _ae("item.ItemMultiMaterial",meta,band,
        f"Компонент ступени ёмкости {size}К штатного МЭ-хранилища.","%dk-ME-Storage-Component"%size)
_ae("item.ItemMultiMaterial",(22,23,24),(3,4),"Три штатных процессора из высекателя для основных электронных узлов МЭ.","Inscriber")
_ae("item.ItemMultiMaterial",47,(4,5),"Сингулярность формируется после переработки большого объёма материи.","Matter-Condenser")

def _th(names,meta,band,reason): _add("ThermalExpansion",names,meta,band,reason,THERMAL)
for meta,band,label in ((1,(2,3),"Basic / Leadstone"),(2,(3,4),"Hardened"),(3,(4,5),"Reinforced / Redstone"),(4,(5,6),"Resonant")):
    _th("Cell Tank Strongbox Cache Workbench satchel",meta,band,f"Штатная последовательность улучшений Thermal Expansion: {label}.")
for meta,band,label in ((0,(2,3),"Basic"),(1,(3,4),"Hardened"),(2,(4,5),"Reinforced"),(3,(5,6),"Resonant"),(4,(2,3),"Leadstone"),(5,(3,4),"Hardened"),(6,(4,5),"Redstone"),(7,(4,5),"Redstone"),(8,(5,6),"Resonant"),(9,(5,6),"Resonant")):
    _th("Frame",meta,band,f"Рамка соответствует ступени {label} документированной системы Thermal Expansion.")
for meta,band,label in ((2,(2,3),"Leadstone"),(3,(3,4),"Hardened"),(4,(4,5),"Redstone"),(5,(5,6),"Resonant")):
    _th("capacitor",meta,band,f"Переносной накопитель ступени {label}.")
_add("ThermalExpansion","augment",128,(3,4),"Улучшение скорости I требует Hardened.", "https://oldcofh.github.io/docs/thermal-expansion/augments/machine-processing-speed/")
_add("ThermalExpansion","augment",129,(4,5),"Улучшение скорости II требует Reinforced.", "https://oldcofh.github.io/docs/thermal-expansion/augments/machine-processing-speed/")
_add("ThermalExpansion","augment",130,(5,6),"Улучшение скорости III требует Resonant.", "https://oldcofh.github.io/docs/thermal-expansion/augments/machine-processing-speed/")

def _forest(names,meta,band,reason,path):
    _add("Forestry",names,meta,band,reason,FOREST+path)
_forest("apiculture",2,(2,3),"Пчелиный домик — ранний корпус содержания пчёл.","apiculture/blocks/BlockRegistryApiculture.java")
_forest("apiculture",0,(3,4),"Пасека поддерживает разведение и рамки в отличие от начального домика.","apiculture/blocks/BlockRegistryApiculture.java")
_forest("alveary",(0,2,3,4,5,6,7),(4,5),"Большой многоблочный улей и функциональные компоненты развивают обычную пасеку.","apiculture/blocks/BlockRegistryApiculture.java")
_forest("ffarm",(0,2,3,4,5),(3,5),"Компонент многоблочной автоматизированной фермы с общим контроллером.","farming/blocks/BlockFarmType.java")
_forest("factory",(0,1,2,3,4,5,6),(3,4),"Механизм автоматической обработки сельскохозяйственной продукции.","factory/blocks/BlockRegistryFactory.java")
_forest("frameUntreated",0,(2,3),"Начальная сменная рамка обычной пасеки.","apiculture/items/ItemHiveFrame.java")
_forest("frameImpregnated frameProven",0,(3,4),"Усовершенствованные рамки обычной пасеки.","apiculture/items/ItemHiveFrame.java")

def _gend(names,band,reason,slug):
    _add("gendustry",names,0,band,reason,GEND+slug+"/")
_gend("IndustrialApiary",(4,5),"Энергозависимая пасека с модульной автоматизацией развивает обычное пчеловодство.","industrial-apiary")
_gend("MutagenProducer Mutatron",(4,5),"Получение мутагена и принудительные мутации после обычной селекции.","mutatron")
_gend("MutatronAdv",(5,6),"Продвинутая мутация с выбором допустимого вида.","mutatron")
_gend("Sampler Imprinter Transposer",(4,5),"Выделение и перенос генов для развитой генетической автоматизации.","configuration/machine-configuration")
_gend("Extractor Liquifier Replicator",(5,6),"Генетическая репликация требует обработки жидкой ДНК и протеина.","replicator")
_add("gendustry","ApiaryUpgrade",range(0,23),(4,5),"Модуль относится к промышленной пасеке; точную стадию отдельного эффекта не предполагаем.",GEND+"industrial-apiary/upgrades/")
_add("Genetics","machine",(0,1,2,3),(4,5),"Изоляция, секвенирование и внедрение генов развивают селекцию Forestry.","https://www.curseforge.com/minecraft/mc-mods/binnies-mods")
_add("Genetics","labMachine",(1,2,3,4),(4,5),"Лабораторные операции генетики — развитая ветвь селекции.","https://www.curseforge.com/minecraft/mc-mods/binnies-mods")
_add("cubixforestryadditions","tile.multi_apiary_small",0,(4,5),"Первый уровень мультипасеки Cubix среди трёх уровней.",CUBIX22,scope="cubix")
_add("cubixforestryadditions","tile.multi_apiary_middle",0,(5,6),"Второй уровень мультипасеки Cubix.",CUBIX22,scope="cubix")
_add("cubixforestryadditions","tile.multi_apiary_big",0,(6,7),"Третий уровень мультипасеки Cubix.",CUBIX22,scope="cubix")
_add("cubixforestryadditions","tile.bio_matrix item.fragmented_gene_cube item.synthesized_gene_cube",0,(5,6),"Генокуб и биоматрица подготавливают массовое производство в промышленной мультипасеке.",CUBIX24,scope="cubix")
_add("cubixforestryadditions","tile.production_multi_apiary tile.industrial_centrifuge tile.industrial_carpenter",0,(6,7),"Расширенная производственная инфраструктура Cubix для массового создания ресурсов.",CUBIX24,scope="cubix")

def _dr(names,meta,band,reason):
    _add("DraconicEvolution",names,meta,band,reason,(DRA,DRA_AUTHOR))
_dr("draconiumOre draconiumDust draconiumIngot",0,(2,4),"Обычный драконий — исходное минеральное сырьё, не равное пробуждённому.")
_dr("draconium",0,(2,4),"Обычный блок дракония до пробуждения.")
_dr("draconium",2,(4,5),"Заряженный дракониевый блок — подготовка к пробуждению.")
_dr("draconicCore",0,(3,4),"Исходная ступень компонентов дракониевой ветви.")
_dr("wyvernCore wyvernPickaxe wyvernShovel wyvernSword wyvernBow wyvernHelm wyvernChest wyvernLeggs wyvernBoots",0,(4,5),"Снаряжение и компоненты Виверны — ступень до драконьего комплекта.")
_dr("draconicIngot draconicBlock awakenedCore draconicPickaxe draconicAxe draconicShovel draconicHoe draconicSword draconicBow draconicHelm draconicChest draconicLeggs draconicBoots draconicDistructionStaff",0,(5,6),"Пробуждённый драконий и драконье снаряжение относятся к высшей обычной ветви мода.")
_dr("chaoticCore chaosShard",0,(6,7),"Хаос составляет особую верхнюю ветвь после пробуждённого дракония.")
_dr("draconiumEnergyCore draconiumFluxCapacitor",0,(4,5),"Энергетический компонент или накопитель Виверны.")
_dr("draconiumEnergyCore draconiumFluxCapacitor",1,(5,6),"Энергетический компонент или накопитель драконьей ступени.")
_dr("nugget",0,(2,4),"Самородок обычного дракония сохраняет базовую ступень материала.")
_dr("nugget",1,(5,6),"Самородок пробуждённого дракония сохраняет его ступень.")
_dr("dragonHeart",0,(5,6),"Сердце дракона служит ориентиром поздней ветви пробуждения.")

def _av(names,meta,band,reason):
    _add("Avaritia",names,meta,band,reason,(AV,AV_LANG,AV_PROJECT),confidence="high" if band==(7,7) else "medium")
_av("Double_Craft Triple_Craft",0,(2,4),"Сжатые верстаки — подготовительные элементы, а не снаряжение бесконечности.")
_av("Resource",0,(3,4),"Алмазная решётка предшествует кристально-матричному слитку.")
_av("Resource",1,(4,5),"Кристально-матричный слиток подготавливает экстремальную сетку.")
_av("Dire_Crafting Crystal_Matrix",0,(4,6),"Кристаллическая матрица и экстремальный верстак открывают последующие экстремальные рецепты.")
_av("Neutron_Collector Neutronium_Compressor",0,(5,6),"Сбор и сжатие нейтрония необходимы для поздних экстремальных материалов.")
_av("Resource",(2,3,4),(5,6),"Формы нейтрония следуют после получения нейтрония и ведут к экстремальным компонентам.")
_av("Resource",5,(6,7),"Катализатор бесконечности следует за сингулярностями в цепочке достижений.")
_av("Resource",6,(7,7),"Слиток бесконечности — финальный материал ветви бесконечности.")
_av("Resource_Block",0,(5,6),"Блок хранит нейтроний, сохраняя стадию материала.")
_av("Resource_Block",1,(7,7),"Блок хранит слитки бесконечности, сохраняя финальную стадию.")
_av("Singularity",range(0,10),(6,7),"Сингулярности получают после нейтрония и используют в экстремальной цепочке.")
_av("Infinity_Pickaxe Infinity_Sword Infinity_Helm Infinity_Chest Infinity_Pants Infinity_Shoes Infinity_Bow Infinity_Shovel Infinity_Axe",0,(7,7),"Финальное снаряжение бесконечности.")

def mod_progression_evidence(info: dict, semantic: dict) -> dict | None:
    """Return one documented stage band, or None without a supported landmark.

    Confidence describes the local stage estimate, not the authenticity of
    upstream mechanics. Pack-specific acquisition routes may override it.
    """
    if not isinstance(info,dict):return None
    registry=info.get("registry")
    meta=info.get("meta")
    if not isinstance(registry,str) or type(meta) is not int:return None
    # In particular, never turn creative/debug/disabled items into attainable
    # final-stage rewards. NBT-defined Thermal machine tiers are not inferred.
    text=" ".join(str(info.get(field) or "") for field in ("name","display_ru","display_en")).casefold()
    if any(w in text for w in ("creative","творческ","debug","отладки","отключена","admin dislocator")):return None
    rule=_RULES.get((registry.casefold(),meta))
    if not rule:return None
    band,reason,sources,scope,confidence=rule
    return {"stage_min":band[0],"stage_max":band[1],"confidence":confidence,
            "reason":reason,"sources":list(sources),"scope":scope,"kind":"mod_landmark"}
