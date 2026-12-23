const labels: Record<string, string> = {
  iron:'железо',gold:'золото',copper:'медь',tin:'олово',silver:'серебро',lead:'свинец',steel:'сталь',bronze:'бронза',
  aluminium:'алюминий',nickel:'никель',zinc:'цинк',uranium:'уран',titanium:'титан',tungsten:'вольфрам',platinum:'платина',
  diamond:'алмаз',emerald:'изумруд',quartz:'кварц',coal:'уголь',glass:'стекло',wood:'древесина',stone:'камень',
  rubber:'резина',plastic:'пластик',cloth:'ткань',leather:'кожа',redstone:'редстоун',obsidian:'обсидиан',
  ingot:'слиток',dust:'пыль',nugget:'самородок',ore:'руда',gem:'самоцвет',plate:'пластина',slab:'полублок',armor_piece:'элемент брони',tool_head:'головка инструмента',wire:'провод',
  cable:'кабель',gear:'шестерня',rod:'стержень',block:'блок',sheet:'лист',foil:'фольга',crystal:'кристалл',cell:'ячейка',
  pipe:'труба',circuit:'схема',machine:'механизм',power_storage:'накопление энергии',power_transfer:'передача энергии',
  power_generation:'генерация энергии',fluid_transfer:'передача жидкости',storage:'хранилище',tool:'инструмент',
  weapon:'оружие',armor:'броня',food:'еда',crafting_material:'крафтовый материал',building_material:'строительный материал',tool_component:'часть инструмента',component:'компонент',building:'строительство',technology:'технология',material:'материал',
  red:'красный',blue:'синий',green:'зелёный',yellow:'жёлтый',black:'чёрный',white:'белый',orange:'оранжевый',
  purple:'фиолетовый',pink:'розовый',cyan:'бирюзовый',gray:'серый',brown:'коричневый',
};
const groups = new Set(['material','form','role','color','category']);
/** Translate only our documented lexical taxonomy. User-defined labels remain intact. */
export function semanticLabel(value: string) { return labels[value] ?? value; }
export function semanticTag(value: string) {
  const split = value.indexOf(':');
  if (split < 0) return value;
  const group=value.slice(0,split), id=value.slice(split+1);
  if (group==='domain') return modDomainLabel(id);
  if (group==='mod_family') return modFamilyLabel(id);
  if (!groups.has(group)) return value;
  return labels[id] ?? value;
}
export function semanticSource(value?: string) {
  if (!value) return undefined;
  if (value === 'manual annotation') return 'Ручное описание';
  if (value === 'name/registry/OreDict lexical evidence') return 'По названию, ID или OreDict';
  if (value === 'inferred + manual annotation') return 'По названию и ручному описанию';
  return value;
}

const domainNames: Record<string, string> = {
  technology: '⚙️ Технические', tech: '⚙️ Технические', technical: '⚙️ Технические',
  bees: '🐝 Пчёлы', apiculture: '🐝 Пчёлы', magic: '✨ Магия', vanilla: '🌿 Ванила',
  worldgen: '🌍 Мир и генерация', world: '🌍 Мир и генерация', adventure: '🗺️ Приключения', exploration: '🗺️ Исследование',
  farming: '🌾 Фермерство', agriculture: '🌾 Фермерство', food: '🍞 Еда',
  storage: '📦 Хранение', utility: '🧰 Утилиты', utilities: '🧰 Утилиты',
  decoration: '🏠 Декор', building: '🏠 Строительство', equipment: '🛡️ Снаряжение',
  crafting: '🛠️ Крафты', progression: '🏆 Прогрессия', economy: '💰 Экономика', redstone: '🔴 Редстоун', library: '📚 Библиотеки', libraries: '📚 Библиотеки', unknown: '❔ Не классифицировано',
};
const familyNames: Record<string, string> = {
  minecraft:'Minecraft', vanilla:'Minecraft', industrialcraft:'IndustrialCraft', ic2:'IndustrialCraft',
  forestry:'Forestry', bees:'Пчёлы и Forestry', thaumcraft:'Thaumcraft',
  appliedenergistics:'Applied Energistics', ae2:'Applied Energistics', applied_energistics:'Applied Energistics',
  thermal:'Thermal', thermal_expansion:'Thermal', buildcraft:'BuildCraft', enderio:'Ender IO', ender_io:'Ender IO', cubix:'Cubix', draconic_evolution:'Draconic Evolution', project_red:'Project Red', avaritia:'Avaritia', extra_utilities:'Extra Utilities', aroma:'Aroma', better_questing:'Better Questing',
  botania:'Botania', tinkers:'Tinkers’ Construct', tinkers_construct:'Tinkers’ Construct',
  mekanism:'Mekanism', gregtech:'GregTech', unknown:'Неизвестно',
};
const relationNames: Record<string,string> = {
  base:'Основной мод', core:'Основной мод', standalone:'Самостоятельный мод',
  addon:'Аддон', add_on:'Аддон', module:'Модуль', integration:'Интеграция', companion:'Связанный мод',
  related:'Связанный мод', library:'Библиотека', unknown:'Связь неизвестна',
};
export function modDomainLabel(id?: string | null) { return !id ? domainNames.unknown : domainNames[id] ?? id; }
export function modFamilyLabel(id?: string | null) { return !id ? familyNames.unknown : familyNames[id] ?? id; }
export function modRelationLabel(id?: string | null) { return !id ? relationNames.unknown : relationNames[id] ?? id; }
