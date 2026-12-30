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
  plant:'растение',bee:'пчела',decoration:'декор',consumable:'расходник',fluid:'жидкость',resource:'ресурс',
  magic:'магия',transport:'транспорт',utility:'утилита',economy:'экономика',progression:'прогрессия',
  sapling:'саженец',seed:'семена',flower:'цветок',log:'бревно',plank:'доска',leaves:'листва',fruit:'плод',crop:'урожай',
  honeycomb:'соты',larva:'личинка',pollen:'пыльца',resin:'смола',brick:'кирпич',stairs:'ступеньки',fence:'забор',
  gate:'калитка',door:'дверь',pane:'панель',wall:'стена',roof:'крыша',pillar:'столб',tile:'плитка',carpet:'ковёр',lamp:'лампа',
  decorative_block:'декоративный блок',module:'модуль',upgrade:'улучшение',processor:'процессор',machine_part:'деталь механизма',
  mining_rig:'майнинг-установка',asic:'ASIC',oil_rig:'нефтяная вышка',refinery:'перерабатывающая установка',
  energy_core:'энергетическое ядро',solar_panel:'солнечная панель',battery:'батарея',generator:'генератор',container:'контейнер',
  bucket:'ведро',bottle:'бутылка',plant_growth:'выращивание растений',wood_resource:'древесный ресурс',
  decorative:'декорация',agriculture:'фермерство',bee_breeding:'разведение пчёл',bee_product:'продукт пчеловодства',
  machine_component:'компонент механизма',crypto_mining:'майнинг валюты',oil_extraction:'добыча нефти',oil_processing:'переработка нефти',
  fluid_storage:'хранение жидкостей',
  equipment:'снаряжение',creature:'существо',storage_cell:'ячейка хранения',assembler:'сборщик',controller:'контроллер',
  terminal:'терминал',network_bus:'сетевая шина',interface:'интерфейс',network_drive:'сетевой накопитель',
  network_monitor:'сетевой монитор',condenser:'конденсатор',core:'ядро',singularity:'сингулярность',charger:'зарядное устройство',
  furnace:'печь',analyzer:'анализатор',amplifier:'усилитель',capacitor:'конденсатор',card:'карта',
  button:'кнопка',lever:'рычаг',switch:'переключатель',fitting:'фитинг',spawn_egg:'яйцо призыва',spawner:'спавнер',
  orb:'сфера',frame:'рамка',cover:'покрытие',capsule:'капсула',case:'корпус',plate_mold:'форма для пластин',
  pan:'сковорода',shelf:'полка',quest_item:'предмет задания',instrument:'инструмент',quarry:'карьер',replicator:'репликатор',
  radar:'радар',workbench:'верстак',apiary:'пасека',pipette:'пипетка',propolis:'прополис',royal_jelly:'маточное молочко',
  butterfly:'бабочка',crate:'ящик',fuel:'топливо',reactor_part:'часть реактора',shears:'ножницы',treetap:'краник',
  ammo:'боеприпас',trident:'трезубец',shuriken:'сюрикен',crowbar:'лом',blueprint:'чертёж',conveyor:'конвейер',
  strongbox:'сейф',augment:'модификатор',trapdoor:'люк',root:'корень',moss:'мох',fungus:'гриб',soil:'почва',
  anchor:'якорь',sponge:'губка',clock:'часы',hook:'крюк',cauldron:'котёл',skull:'череп',gunpowder:'порох',
  paintball:'красящий шарик',chunk:'фрагмент',clothing:'одежда',treat:'лакомство',gpu:'графический процессор',
  substation:'подстанция',crafting_template:'шаблон крафта',fiber:'волокно',ball:'шар',
  data_storage:'хранение данных',data_network:'сеть данных',data_transfer:'передача данных',crafting_machine:'механизм крафта',
  redstone_control:'управление редстоуном',entity_spawn:'призыв существа',cooking_tool:'кухонный инструмент',
  placeable_block:'устанавливаемый блок',mining_machine:'добывающий механизм',creature_item:'предмет существа',
  weapon_component:'компонент оружия',item_transfer:'перемещение предметов',oak:'дуб',dark_oak:'тёмный дуб',
  birch:'берёза',spruce:'ель',acacia:'акация',jungle:'тропическое дерево',
  manual_crafting:'ручной крафт',autocrafting:'автокрафт',extreme_crafting:'экстремальный крафт',astral_crafting:'астральный крафт',microblock_cutting:'нарезка микроблоков',
  microblock:'микроблок',decor_interior:'декор интерьера',scene_decoration:'оформление сцен',npc_costume:'костюм NPC',
  decor_winter:'зимний декор',decor_furniture:'мебель',decor_kitchen:'кухонный декор',decor_garden:'садовый декор',decor_bathroom:'декор ванной',decor_halloween:'хеллоуинский декор',decor_lighting:'декоративное освещение',
  lighting:'освещение',wall_decoration:'настенный декор',lighting_component:'компонент светильника',coloring:'окрашивание',
  channel_transfer:'передача каналов',signal_transfer:'передача сигнала',network:'сеть',genetic_manipulation:'генетические операции',
  ore_processing:'обработка руды',energy_generation:'генерация энергии',crop_product:'урожай',machine_upgrade:'улучшение механизма',resource_storage:'хранение ресурсов',
  item_transport:'транспорт предметов',casting:'литьё',molten_material:'расплавленный материал',compression:'сжатие',
  melee_combat:'ближний бой',ranged_combat:'дальний бой',magic_combat:'магический бой',damage_blocking:'блокирование урона',mob_farming:'ферма мобов',
  maintenance:'обслуживание',staff:'посох',shield:'щит',logic_gate:'логический элемент',insulated_wire:'изолированный провод',bundled_cable:'многожильный кабель',
  spawn_item:'предмет призыва',image:'изображение',certus_quartz:'истинный кварц',nether_quartz:'кварц Нижнего мира',tool_forge:'кузня инструментов',chunk_color_palette:'палитра цвета чанка',
  red:'красный',blue:'синий',green:'зелёный',yellow:'жёлтый',black:'чёрный',white:'белый',orange:'оранжевый',
  purple:'фиолетовый',pink:'розовый',cyan:'бирюзовый',gray:'серый',brown:'коричневый',
};
const groups = new Set(['material','form','role','color','category','rarity','species','display_color','display_shade']);
/** Translate only our documented lexical taxonomy. User-defined labels remain intact. */
export function semanticLabel(value: string) { return labels[value] ?? value; }
export function semanticTag(value: string) {
  const split = value.indexOf(':');
  if (split < 0) return value;
  const group=value.slice(0,split), id=value.slice(split+1);
  if (group==='geometry') return ({flat:'Плоский предмет',cube_like:'Кубическая форма',volume:'Объёмная модель',panel:'Тонкая панель',cross:'Пересекающиеся плоскости'} as Record<string,string>)[id] ?? id;
  if (group.startsWith('face_')) {const faces:Record<string,string>={front:'Передняя',back:'Задняя',left:'Левая',right:'Правая',top:'Верх',bottom:'Низ'};return `${faces[group.slice(5)]??group}: ${semanticLabel(id)}`;}
  if (group==='appearance'&&id==='translucent') return 'Полупрозрачная модель';
  if (group==='domain') return modDomainLabel(id);
  if (group==='mod_family') return modFamilyLabel(id);
  if (['function','subtype','mechanic','mechanism','system','craft_grid','interaction','use','effect','energy','process','feature','geometry','fuel','compatibility','state','dimension','progression'].includes(group)) {
    if (group==='energy') return `Энергия: ${id.toUpperCase()}`;
    if (group==='craft_grid') return `Сетка: ${id.replace('x','×')}`;
    return labels[id] ?? id.replace(/_/g,' ');
  }
  if (!groups.has(group)) return value;
  if (group==='display_color') return `иконка: ${labels[id] ?? id}`;
  if (group==='display_shade') return `оттенок: ${shadeLabel('',id)}`;
  return labels[id] ?? value;
}
export function shadeLabel(color: string, shade?: string) {
  if (!shade) return semanticLabel(color);
  const normalized = shade.replace(/:/g,'_');
  const parts = normalized.split('_');
  const prefix = parts[0];
  const family = parts.length > 1 ? parts.slice(1).join('_') : color;
  const tone: Record<string,string> = {light:'светлый',medium:'средний',dark:'тёмный',muted:'приглушённый',bright:'яркий'};
  return tone[prefix] ? [tone[prefix], family ? semanticLabel(family) : ''].filter(Boolean).join(' · ') : semanticLabel(normalized);
}
export function semanticSource(value?: string) {
  if (!value) return undefined;
  if (value === 'manual annotation') return 'Ручное описание';
  if (value === 'upstream item documentation; current version unverified') return 'Исходная документация, версия не подтверждена';
  if (value === 'source-verified item documentation') return 'По проверенной документации';
  if (value === 'inferred + source-verified item documentation') return 'По классификации и документации';
  if (value === 'name/registry/OreDict lexical evidence') return 'По названию, ID или OreDict';
  if (value === 'inferred + manual annotation') return 'По названию и ручному описанию';
  if (value === 'nei3d_exact') return 'По проверенной модели 3D NEI';
  if (value === 'icon_pixels' || value === 'nei_icon_exact') return 'По точной 2D-иконке NEI';
  if (value === 'indexed_recipe_graph') return 'По индексированным рецептам сайта';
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
