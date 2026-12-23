"""Conservative relative network landmarks, not verified unlock stages.

Variant wrappers (facades, microblocks, filled drums) inherit only a typical
functional-use band, not the access stage or value of their embedded material.
The estimates are deliberately low confidence and never hard prerequisites.
"""
from __future__ import annotations

AE = "https://github.com/AppliedEnergistics/ae2-site-archive/blob/master/"
XU = "https://www.minecraftforum.net/forums/mapping-and-modding-java-edition/minecraft-mods/wip-mods/1443963-extra-utilities-v1-1-0k"
_RULES = {}


def _add(mod, registry, metas, band, reason, sources, confidence="low"):
    if isinstance(metas, int):
        metas = (metas,)
    if isinstance(sources, str):
        sources = (sources,)
    for name in registry.split():
        for meta in metas:
            _RULES[(f"{mod}:{name}".casefold(), meta)] = (
                band, reason, tuple(sources), confidence)


def _ae(registry, metas, band, reason, page, confidence="low"):
    _add("appliedenergistics2", registry, metas, band, reason,
         AE + page + "/index.html", confidence)


def _xu(registry, metas, band, reason, confidence="low"):
    _add("ExtraUtilities", registry, metas, band, reason, XU, confidence)


_ae("item.ItemFacade", 0, (2, 4),
    "Типичное применение — оформление обычной МЭ-сети; фасад требует кабельных якорей и выбранного блока. Стадия самого материала в NBT не установлена.",
    "Cable-Facade")
_ae("item.ItemMultiPart", range(0, 17), (2, 3),
    "Стеклянный МЭ-кабель — начальная сеть; цвет не определяет ступень.", "ME-Glass-Cable")
_ae("item.ItemMultiPart", range(20, 37), (2, 3),
    "Закрытый МЭ-кабель — обычная сеть, цвет не определяет ступень.", "ME-Covered-Cable")
_ae("item.ItemMultiPart", range(40, 57), (3, 4),
    "Умный кабель показывает загрузку каналов обычной МЭ-сети.", "ME-Smart-Cable")
_ae("item.ItemMultiPart", range(60, 77), (4, 5),
    "Плотный кабель расширяет число каналов относительно обычного.", "ME-Dense-Cable")
for meta, band, page, reason in (
    (80, (3, 4), "ME-Toggle-Bus", "Управление сегментом работающей сети."),
    (100, (3, 4), "ME-Inverted-Toggle-Bus", "Инверсное управление сегментом работающей сети."),
    (120, (2, 3), "Cable-Anchor", "Кабельный якорь используется при монтаже кабеля и фасадов."),
    (140, (2, 3), "Quartz-Fiber", "Кварцевое волокно передаёт питание между участками сети."),
    (220, (3, 4), "ME-Storage-Bus", "Подключение внешнего инвентаря к МЭ-сети."),
    (240, (3, 4), "ME-Import-Bus", "Автоматическое помещение предметов в МЭ-сеть."),
    (260, (3, 4), "ME-Export-Bus", "Автоматическая выдача предметов из МЭ-сети."),
    (300, (3, 4), "ME-Annihilation-Plane", "Автоматическое разрушение блоков с передачей в сеть."),
    (320, (3, 4), "ME-Formation-Plane", "Размещение блоков с помощью работающей сети."),
    (340, (4, 5), "ME-Pattern-Terminal", "Составление шаблонов автокрафта после создания сети."),
    (360, (3, 4), "ME-Crafting-Terminal", "Ручной крафт из ресурсов рабочей МЭ-сети."),
    (380, (3, 4), "ME-Terminal", "Начальный интерфейс доступа к МЭ-хранилищу."),
    (400, (3, 4), "ME-Storage-Monitor", "Отображение количества хранимого ресурса."),
    (420, (3, 4), "ME-Conversion-Monitor", "Расширяет монитор возможностью выдачи и ввода."),
    (440, (3, 4), "ME-Interface", "Подключение внешней автоматизации к МЭ-сети."),
    (480, (4, 5), "ME-Interface-Terminal", "Управление шаблонами подключённых интерфейсов."),
):
    _ae("item.ItemMultiPart", meta, band, reason, page)
_ae("item.ItemMultiPart", (460, 461, 462, 463, 465, 466, 467), (4, 5),
    "Туннель точка-точка расширяет существующую МЭ-инфраструктуру.", "P2P-Tunnel")
_ae("tile.OreQuartz", 0, (1, 2), "Исходная руда для кварцевой технологии до запуска МЭ-сети.", "Certus-Quartz-Ore", "medium")
_ae("tile.OreQuartzCharged", 0, (1, 3), "Заряженный кварц встречается в руде и нужен для подготовки МЭ-технологий.", "Charged-Certus-Quartz-Ore")
_ae("tile.BlockQuartzTorch", 0, (1, 3), "Кварцевый источник света, не требует действующей МЭ-сети.", "Charged-Quartz-Fixture")
_ae("tile.BlockMatrixFrame", 0, (4, 6), "Компонент пространственного хранилища; это развитая ветвь МЭ.", "Spatial-Containment-Structure")
_ae("tile.BlockSpatialPylon", 0, (4, 6), "Пространственные пилоны образуют структуру пространственного хранения.", "Spatial-Pylon")
_ae("tile.BlockSpatialIOPort", 0, (4, 6), "Порт пространственных ячеек требует специализированной МЭ-структуры.", "Spatial-IO-Port")
for size, band in ((2, (4, 5)), (16, (5, 6)), (128, (5, 7))):
    _ae(f"item.ItemSpatialStorageCell.{size}Cubed", 0, band,
        "Документированная ступень размера пространственной ячейки; не гарантия местного способа получения.",
        f"{size}Cubed-Spatial-Storage-Cell")
_ae("tile.BlockQuantumRing", 0, (4, 6), "Элемент развитой квантовой связи удалённых МЭ-сетей.", "ME-Quantum-Ring")
_ae("tile.BlockQuantumLinkChamber", 0, (4, 6), "Элемент квантовой связи удалённых МЭ-сетей.", "ME-Quantum-Link-Chamber")
_ae("item.ToolWirelessTerminal", 0, (3, 5), "Удалённый доступ к уже работающей МЭ-сети.", "Wireless-Terminal")
_ae("item.ToolPortableCell", 0, (3, 4), "Переносная ячейка на основе технологии хранения; содержимое не определяет стадию оболочки.", "Portable-Cell")
_ae("item.ItemViewCell", 0, (3, 4), "Настройка отображения содержимого существующей МЭ-сети.", "View-Cell")

_xu("microblocks", (0, 1, 2), (1, 3),
    "Типичное назначение — декоративная обшивка трубы или ограждение из микроблоков. Стадия материала NBT неизвестна; это не оценка цены и не ограничение доступа.")
_xu("drum", 0, (2, 3),
    "Обычный переносной жидкостный барабан; оценка относится к ёмкости, а не жидкости внутри.")
_xu("drum", 1, (5, 6),
    "Бедрокиумовый барабан — существенно более ёмкий вариант обычного; жидкость внутри не оценена.")
_xu("pipes", (0, 8, 9, 10, 12, 13), (2, 3),
    "Базовая инфраструктура передачи и сортировки предметов/жидкостей.")
_xu("pipes", (11, 14), (3, 5),
    "Энергетическая инфраструктура узлов; развитая относительно простых предметных труб.")
_xu("pipes.1", 0, (2, 4),
    "Вариант рационирования передачи предметов.")
_xu("extractor_base", (0, 6), (2, 3),
    "Первичная автоматизация переноса предметов и жидкостей.")
_xu("extractor_base", 12, (4, 5),
    "Энергетический узел требует QED в документированной версии мода.")
_xu("extractor_base_remote", (0, 6), (2, 4),
    "Узлы извлечения расширяют базовую систему труб.")
_xu("nodeUpgrade", (0, 1, 2, 3, 7, 8), (2, 4),
    "Улучшение базовой системы передающих узлов, не самостоятельный этап.")
_xu("endConstructor", (0, 2), (4, 5),
    "QED и кристалл потока Края образуют специализированную станцию изготовления продвинутых предметов.")
_xu("endMarker", 0, (3, 5),
    "Маркер используется в инфраструктуре карьера Края.")
_xu("enderQuarry enderThermicPump", 0, (4, 5),
    "Механизм автоматической добычи или перекачки требует энергетической инфраструктуры.")
_xu("colorStoneBrick colorWoodPlanks color_stone color_brick color_stonebrick", range(16), (1, 2),
    "Цветной строительный материал на основе обычных блоков; цвет не определяет стадию.")
_xu("cobblestone_compressed", (0, 1), (1, 2),
    "Начальные ступени сжатия булыжника через повторную сетку 3×3.")
_xu("cobblestone_compressed", (2, 3), (2, 4),
    "Повторное сжатие требует значительно большего числа исходных блоков.")
_xu("cobblestone_compressed", (4, 5), (4, 6),
    "Высокая степень сжатия требует массового получения и переработки булыжника.")
_xu("cobblestone_compressed", (6, 7), (5, 7),
    "Высшие документированные ступени сжатия требуют массового получения булыжника.")


def network_progression_evidence(info: dict, semantic: dict) -> dict | None:
    if not isinstance(info, dict):
        return None
    registry, meta = info.get("registry"), info.get("meta")
    if not isinstance(registry, str) or type(meta) is not int:
        return None
    name = " ".join(str(info.get(k) or "") for k in ("name", "display_ru", "display_en")).casefold()
    if any(w in name for w in ("creative", "творческ", "debug", "отладоч", "admin", "админск", "отключен")):
        return None
    row = _RULES.get((registry.casefold(), meta))
    if row is None:
        return None
    band, reason, sources, confidence = row
    return {"stage_min": band[0], "stage_max": band[1], "confidence": confidence,
            "reason": reason, "sources": list(sources), "scope": "upstream_1.7.10",
            "kind": "mod_landmark"}
