"""Exact, source-grounded supplementary progression bands.

Stages are an interpretation, not server unlock levels. World-generation
evidence from a different Minecraft version is particularly weak and only
enumerates matching published item IDs. Empty evidence is preferable to
classifying an entire mod, decorative item or custom NBT variant by name.
"""
from __future__ import annotations

_RULES: dict = {}
CUBIX = "https://cubixworld.net/"
DR = CUBIX + "forum/topic/37293-gayd---i-"
DR_WORLD = CUBIX + "forum/topic/54795-drakonih-i-vse-pro-nikh--"
EA1 = CUBIX + "news/summer_update_2021"
EA2 = CUBIX + "winter-update-2023"
EA3 = CUBIX + "autumn-update-2023"
EA4 = CUBIX + "winter-update-2024"
EA5 = CUBIX + "winter-update-2025"
EA6 = CUBIX + "spring-update-2025"
EA_GUIDE = CUBIX + "forum/topic/30110-termojadernihy-reaktor"
COLLECTORS = CUBIX + "summer-update-2024"
CRAFT = CUBIX + "articles/cubixcraft-obzor"
CRAFT_LATE = CUBIX + "summer-update-2026"
CRYPTO = CUBIX + "autumn-update-2025"
JOBS = CUBIX + "autumn-update-2026"
END_FEATURES = "https://github.com/paulevsGitch/BetterEnd/blob/master/src/main/java/ru/betterend/registry/EndFeatures.java"
END_MOD = "https://www.curseforge.com/minecraft/mc-mods/betterend-forge-port"
NETHER_FEATURES = "https://github.com/paulevsGitch/BetterNether/blob/master/src/main/java/paulevs/betternether/registry/NetherFeatures.java"

def _add(mod, names, meta, band, reason, sources, *, scope="cubix", confidence="medium"):
    """Register only explicit named exact keys, including listed metadata."""
    for name in names.split():
        for m in ((meta,) if type(meta) is int else meta):
            key = (f"{mod}:{name}".casefold(), m)
            if key in _RULES:
                raise ValueError(f"duplicate exact custom landmark {key}")
            _RULES[key] = (band, reason, (sources,) if isinstance(sources, str) else tuple(sources), scope, confidence)

# Draconic Revolution: the guide explicitly describes progressively awakened
# blocks requiring the *preceding* tier's cores, and names armor/condenser tiers.
# Raw ores are deliberately wider and lower than the processed final equipment.
for tier, armor_tier, raw, finished, label in (
    ("orichalcum", "oricalcum", (4, 6), (5, 6), "Орихалк"),
    ("chaotic", "chaotic", (5, 7), (6, 7), "Бездна"),
    ("demonic", "demonic", (5, 7), (7, 7), "Демоническая ступень"),
):
    mod = "draconicrevolt"
    _add(mod, " ".join(f"der_{tier}{suffix}" for suffix in ("ore", "dust", "ingot", "nugget")), 0, raw,
         f"{label}: исходное сырьё ветви драконов; обычно до пробуждения блоков, а доступ на HiTech не проверен.", (DR, DR_WORLD), confidence="low")
    _add(mod, f"der_{tier}block", 0, raw,
         f"{label}: обычный блок материала перед заряженным и пробуждённым вариантом.", DR, confidence="low")
    _add(mod, f"der_{tier}block", (1, 2), finished,
         f"{label}: камень воскрешения или заряженный блок для драконьего ритуала этой ступени.", DR)
    _add(mod, f"der_awakened{tier}block der_{tier}core der_{tier}awakenedingot der_{tier}awakenednugget",
         0, finished, f"{label}: развитая цепочка пробуждения блоков и улучшения экипировки; ритуалы используют ядра предыдущего уровня.", DR)
    _add(mod, " ".join(f"der_{armor_tier}{suffix}" for suffix in ("helmet", "chest", "leggings", "boots")) +
         " " + " ".join(f"der_{tier}{suffix}" for suffix in ("sword", "staff", "bow", "capacitor", "relict", "dragonclaw", "energytalisman")),
         0, finished, f"{label}: соответствующая ступень экипировки, конденсаторов и артефактов после исходного Draconic Evolution.", DR)
    _add(mod, f"der_{tier}dragonheart", 0, finished,
         f"{label}: награда за дракона своей ступени; конкретные серверные условия призыва и добычи могут меняться.", (DR, DR_WORLD), confidence="low")
_add("draconicrevolt", "der_teleporter der_draconicupgradetweaker", 0, (5, 6),
     "Переход в мир драконов или модификационный стол необходимы для развития после штатной драконьей экипировки.", DR)
_add("draconicrevolt", "der_demonicgreed", 0, (6, 7),
     "Артефакт демонической ветви, расширяющий получение добычи с сущностей.", DR, confidence="low")

# EnergyAdditions: relative grades are explicitly documented. Attach only
# identified variants, not every EA material or cosmetic module.
_add("energyadditions", "eaadvfurnace eaadvmacerator eaadvextractor eaadvcompressor eaadvutilizer eaadvmetalformer", 0, (3, 5),
     "Усиленная обработка после базовых электрических механизмов IC2; многослотовая автоматизация.", (EA1, EA3))
_add("energyadditions", "eaadvfurnaceultra eaadvmaceratorultra eaadvextractorultra eaadvcompressorultra eaadvutilizerultra eaadvmetalformerultra", 0, (5, 7),
     "Ультра-ступень расширяет усиленную обработку и требует более развитой энергетики.", (EA3, EA4))
_add("energyadditions", "eareplicator", 0, (5, 6),
     "Промышленная репликация требует жидкой материи для синтеза и сканирования.", EA3)
_add("energyadditions", "eareplicatorultra", 0, (6, 7),
     "Ультра-репликатор является улучшенной версией репликатора с повышенной производительностью.", (EA3, EA4))
_add("energyadditions", "eaenergymattergen eamatter", 0, (4, 6),
     "Генерация материи обеспечивает развитую ветвь синтеза ресурсов; точный серверный рецепт не проверен.", EA3, confidence="low")
_add("energyadditions", "eadragonaw eaproddragonaw", 0, (5, 7),
     "Дракон-имитатор автоматизирует получение пробуждённого дракония после драконьей ветви.", (EA1, DR), confidence="low")
_add("energyadditions", "eaquantumstorage eafluxstorage", 0, (5, 7),
     "Гиперхранилище ориентировано на накопление очень больших объёмов энергии.", (EA1, EA6), confidence="low")
_add("energyadditions", "eaenergycontroller", 0, (4, 6),
     "Контроллер собирает энергию от панелей; относится к развитой энергетической инфраструктуре.", EA5, confidence="low")
_add("energyadditions", "eastoragecontroller1 eastoragecontroller2 eastoragecontroller3", 0, (5, 7),
     "Контроллер-хранилище расширяет буфер обычного энергетического контроллера.", EA5, confidence="low")
_add("energyadditions", "eamoleculartransformer eamolek", 0, (5, 7),
     "Молекулярный преобразователь использует значительные объёмы энергии для производства ресурсов.", EA6, confidence="low")
_add("energyadditions", "eaencoreharvester", 0, (3, 5),
     "Сборщик позволяет извлекать энергию из появляющихся в мире энергетических ядер.", CUBIX+"news/winter_update_2022", confidence="low")
_add("energyadditions", "ealavagen", 0, (2, 4),
     "Базовая генерация энергии на источнике лавы с последующими улучшениями.", CUBIX+"news/winter_update_2022", confidence="low")
for tier, band in enumerate(((4, 6), (5, 6), (5, 7), (6, 7)), start=1):
    _add("energyadditions", f"eathermalreactor{tier}", 0, band,
         f"Термоядерный реактор {tier}-й ступени; последующие версии поддерживают более развитые виды топлива.", (EA2, EA_GUIDE))
for fuel, band in (("actinium", (4, 6)), ("neptunium", (5, 6)), ("americium", (5, 7)), ("berkelium", (6, 7))):
    _add("energyadditions", f"ea{fuel}fuel", 0, band,
         "Топливо соответствующей ступени термоядерного реактора, связанное с его поддерживаемым уровнем.", (EA2, EA_GUIDE))
_add("energyadditions", "eadtfuelelement", 0, (4, 6), "Топливный элемент нагрева реактора до рабочей плазмы.", (EA2, EA_GUIDE))
for tier, band in enumerate(((2, 4), (3, 4), (3, 5), (4, 5), (5, 6))):
    _add("energyadditions", f"eawindmill{tier}", 0, band,
         f"Ветряная турбина {tier+1}-го уровня продолжает штатную энергетическую ветвь IC2.", EA2, confidence="low")
_add("energyadditions", "eabasicdrill eabasicvajra", (1, 26), (3, 5),
     "Энергетический инструмент начальной из двух документированных улучшенных ступеней бура/Vajra.", EA5)
_add("energyadditions", "eaadvanceddrill eaadvancedvajra", (1, 26), (4, 6),
     "Продвинутый вариант энергетического инструмента после базового.", EA5)

# Collector compression and CubixCraft locking to exact documented keys.
for tier in range(1, 12):
    band = (5, 6) if tier <= 3 else (6, 7) if tier <= 6 else (7, 7)
    _add("cubixcollectors", f"neutorniumCollectorX{tier}", 3, band,
         f"Сборщик ступени {tier} производит последовательно куски, слитки, блоки и более сжатые блоки нейтрония; это ветвь поздней автоматизации.", COLLECTORS)
for tier in range(1, 9):
    band = (6, 7) if tier <= 3 else (7, 7)
    _add("cubixcollectors", f"compressedNeutroniumX{tier}", 0, band,
         f"{tier}-я степень сжатия блоков нейтрония; материал для поздней ветви больших объёмов ресурсов.", COLLECTORS)
for tier, band in (("astral", (4, 5)), ("meta", (5, 6)), ("omega", (5, 7)), ("quant", (6, 7))):
    _add("cubixcraft", f"storage_{tier} storage_ae_{tier} accelerator_{tier}", 0, band,
         "Ступень ёмкости или синхронизации астральной системы изготовления; более высокие варианты развивают предыдущие.", CRAFT, confidence="low")
for tier in ("chrono", "singular", "absolute"):
    _add("cubixcraft", f"accelerator_{tier}", 0, (6, 7),
         "Дополнительная верхняя ступень синхронизатора прямо описана как ускоритель поздней стадии игры.", CRAFT_LATE)

# CubixJobs has its own separate level system. Only actual progression
# resources count, not decorative NPCs, boosters or admin work-region tools.
for ore, band in (("coal", (1, 3)), ("iron", (1, 3)), ("redstone", (2, 4)), ("lapis", (2, 4)), ("gold", (2, 5)), ("quartz", (2, 5)), ("diamond", (3, 6)), ("emerald", (3, 6))):
    _add("cubix_jobs", f"ore_{ore}", 0, band,
         "Типичная ранняя/поздняя позиция рабочей руды в собственной последовательности профессии шахтёра; это не подтверждённая стадия глобального развития.", JOBS, confidence="low")
for tree, band in (("birch", (1, 3)), ("oak", (1, 3)), ("spruce", (2, 4)), ("pine", (2, 4)), ("acacia", (2, 5)), ("dark_oak", (2, 5)), ("golden_oak", (3, 6)), ("ancient", (3, 6))):
    _add("cubix_jobs", f"lumberjack_{tree}_tree", 0, band,
         "Позиция породы в последовательности открываемых рабочих деревьев; уровни лесоруба не являются стадиями развития сервера.", JOBS, confidence="low")
for role in ("miner", "lumberjack", "fisher", "loader", "janitor"):
    _add("cubix_jobs", f"{role}_working_tool", 0, (1, 3),
         "Рабочий инструмент работодателя для начала профессии; не требует доказанного этапа общей технологической ветви.", JOBS, confidence="low")

# Upstream world generation from a newer version is not proof of the port.
# Only registered natural ores from actual EndFeatures source are enumerated.
_add("betterend", "amber_ore thallasium_ore ender_ore dragon_bone_block", 0, (3, 6),
     "В исходном BetterEnd эти природные ресурсы генерируются в Крае; типичный диапазон связан с посещением измерения, перенос версии и доступ на сервере не проверены.",
     (END_FEATURES, END_MOD), scope="upstream_reference", confidence="low")

_add("betternether", "cincinnasite_ore nether_lapis_ore nether_redstone_ore nether_ruby_ore", 0, (2, 5),
     "В исходном BetterNether эти руды генерируются в Нижнем мире; диапазон отражает типичное посещение измерения, перенос версии и доступ на сервере не проверены.",
     NETHER_FEATURES, scope="upstream_reference", confidence="low")

def custom_progression_evidence(info: dict, semantic: dict) -> dict | None:
    if not isinstance(info, dict):
        return None
    registry, meta = info.get("registry"), info.get("meta")
    if not isinstance(registry, str) or type(meta) is not int:
        return None
    text = " ".join(str(info.get(field) or "") for field in ("name", "display_ru", "display_en")).casefold()
    if any(w in text for w in ("creative", "творческ", "debug", "отлад", "админский", "disabled", "отключён")):
        return None
    rule = _RULES.get((registry.casefold(), meta))
    if rule is None:
        return None
    band, reason, sources, scope, confidence = rule
    return {"stage_min": band[0], "stage_max": band[1], "confidence": confidence,
            "reason": reason, "sources": list(sources), "scope": scope, "kind": "mod_landmark"}
