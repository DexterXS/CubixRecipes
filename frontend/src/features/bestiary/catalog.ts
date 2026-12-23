export const categories = [
  ['worlds', '🌍', 'Миры', 'Worlds'],
  ['biomes', '🌿', 'Биомы', 'Biomes'],
  ['mobs', '🧟', 'Мобы', 'Mobs'],
  ['items', '💎', 'Предметы', 'Items'],
  ['chests', '🧰', 'Сундуки', 'Chests'],
  ['traders', '🪙', 'Торговцы', 'Traders'],
  ['groups', '🗂️', 'Группы и вкладки', 'Groups & tabs'],
  ['articles', '📜', 'Статьи', 'Articles'],
  ['rules', '🧹', 'Видимость', 'Visibility']
] as const;
export type Category = (typeof categories)[number][0];
export type Lang = 'ru' | 'en';
export type FieldKind =
  | 'str'
  | 'text'
  | 'item'
  | 'entry'
  | 'number'
  | 'url'
  | 'position';
type Field = {
  id: string;
  ru: string;
  en: string;
  kind: FieldKind;
  optional: boolean;
  hint?: string;
};
export type Command = {
  name: string;
  category: Category;
  ru: string;
  en: string;
  fields: Field[];
};
const fields: Record<string, [string, string, FieldKind, string?]> = {
  id: ['ID записи', 'Entry ID', 'str', 'my_entry'],
  name: ['Название', 'Name', 'str'],
  dimension: ['ID мира', 'World ID', 'str', 'overworld'],
  dimId: ['Номер измерения', 'Dimension number', 'number', '0 / -1 / 1'],
  biome: ['ID биома', 'Biome ID', 'str', 'Plains'],
  entity: ['ID сущности', 'Entity ID', 'str', 'Zombie'],
  icon: ['Предмет-значок', 'Icon item', 'item', '<minecraft:book>'],
  background: ['Ссылка на фон', 'Background URL', 'url'],
  image: ['Ссылка на картинку', 'Image URL', 'url'],
  note: ['Условие дропа', 'Drop condition', 'text'],
  desc: ['Описание', 'Description', 'text'],
  time: ['Время появления', 'Spawn time', 'str'],
  height: ['Высота появления', 'Spawn height', 'str'],
  hp: ['Здоровье (текст)', 'Health (text)', 'str', '3 × 500 HP'],
  attack: ['Урон (текст)', 'Damage (text)', 'str'],
  item: ['Предмет', 'Item', 'item', '<minecraft:diamond>'],
  autoFields: ['Скрытые поля', 'Hidden fields', 'str', 'time, height'],
  model: ['Предмет-модель', 'Model item', 'item'],
  entityModel: ['Сущность-модель', 'Model entity', 'str', 'Villager'],
  min: ['Количество от', 'Min quantity', 'number'],
  max: ['Количество до', 'Max quantity', 'number'],
  chance: ['Шанс, %', 'Chance, %', 'number', '0–100'],
  buy1: ['Первая цена', 'First payment', 'item'],
  buy2: ['Вторая цена', 'Second payment', 'item', 'null'],
  sell: ['Товар', 'Trade result', 'item'],
  market: ['Имя рынка NPC', 'NPC market name', 'str'],
  cloneTab: ['Номер вкладки NPC', 'NPC tab number', 'number'],
  clone: ['Имя клона NPC', 'NPC clone name', 'str'],
  place: ['Где найти', 'Location', 'text'],
  key: ['Ключ записи или предмет', 'Entry key or item', 'entry', 'mob/Zombie'],
  parent: [
    'Родительский раздел',
    'Parent section',
    'str',
    'mobs / tab/id / group/id'
  ],
  group: ['ID группы', 'Group ID', 'str'],
  tab: ['ID вкладки', 'Tab ID', 'str'],
  text: ['Текст', 'Text', 'text'],
  heading: ['Подзаголовок', 'Heading', 'str'],
  position: [
    'Положение',
    'Position',
    'position',
    'left / right / center / full'
  ],
  width: ['Ширина', 'Width', 'number'],
  picHeight: ['Высота', 'Height', 'number'],
  caption: ['Подпись', 'Caption', 'text']
};
function cmd(
  category: Category,
  name: string,
  ru: string,
  en: string,
  signature: string
): Command {
  return {
    category,
    name,
    ru,
    en,
    fields: signature.split(' ').map((key) => {
      const optional = key.endsWith('?');
      const id = optional ? key.slice(0, -1) : key;
      const [ru, en, kind, hint] = fields[id];
      return { id, optional, ru, en, kind, hint };
    })
  };
}
export const commands: Command[] = [
  cmd(
    'worlds',
    'addDimension',
    'Добавить мир',
    'Add world',
    'id name icon? dimId?'
  ),
  cmd(
    'biomes',
    'addBiome',
    'Добавить биом',
    'Add biome',
    'dimension biome name? icon? background?'
  ),
  cmd(
    'mobs',
    'addMob',
    'Добавить моба в биом',
    'Place mob in biome',
    'dimension biome entity background?'
  ),
  cmd('mobs', 'setMobName', 'Имя моба', 'Mob name', 'entity name'),
  cmd(
    'mobs',
    'setMobDescription',
    'Описание моба',
    'Mob description',
    'entity desc'
  ),
  cmd('mobs', 'setMobLore', 'Легенда моба', 'Mob lore', 'entity desc'),
  cmd('mobs', 'setMobTime', 'Время появления', 'Spawn time', 'entity time'),
  cmd(
    'mobs',
    'setMobHeight',
    'Высота появления',
    'Spawn height',
    'entity height'
  ),
  cmd('mobs', 'setMobHealth', 'Здоровье', 'Health', 'entity hp'),
  cmd('mobs', 'setMobAttack', 'Урон', 'Damage', 'entity attack'),
  cmd('mobs', 'addMobDrop', 'Добавить добычу', 'Add drop', 'entity item note?'),
  cmd(
    'mobs',
    'hideAutoDrops',
    'Скрыть автодроп',
    'Hide automatic drops',
    'entity'
  ),
  cmd(
    'mobs',
    'hideMobInfo',
    'Скрыть характеристики',
    'Hide automatic stats',
    'entity autoFields?'
  ),
  cmd('mobs', 'setMobIcon', 'Значок моба', 'Mob icon', 'entity icon'),
  cmd('mobs', 'setMobImage', 'Портрет моба', 'Mob portrait', 'entity image'),
  cmd(
    'mobs',
    'setMobBackground',
    'Фон страницы моба',
    'Mob background',
    'entity background'
  ),
  cmd(
    'items',
    'addItem',
    'Добавить предмет',
    'Add item',
    'item desc? background?'
  ),
  cmd(
    'items',
    'setItemImage',
    'Картинка предмета',
    'Item picture',
    'item image'
  ),
  cmd(
    'chests',
    'addChest',
    'Добавить сундук',
    'Add chest',
    'id name? model? desc?'
  ),
  cmd(
    'chests',
    'addChestItem',
    'Содержимое и шанс',
    'Loot and chance',
    'id item min? max? chance?'
  ),
  cmd('chests', 'setChestPlace', 'Место сундука', 'Chest location', 'id place'),
  cmd(
    'chests',
    'setChestImage',
    'Картинка сундука',
    'Chest picture',
    'id image'
  ),
  cmd(
    'chests',
    'setChestBackground',
    'Фон сундука',
    'Chest background',
    'id background'
  ),
  cmd(
    'traders',
    'addTrader',
    'Добавить торговца',
    'Add trader',
    'id name entityModel? desc?'
  ),
  cmd(
    'traders',
    'addTrade',
    'Добавить сделку',
    'Add trade',
    'id buy1 buy2 sell'
  ),
  cmd(
    'traders',
    'addTraderMarket',
    'Добавить рынок NPC',
    'Add NPC market',
    'id name market desc?'
  ),
  cmd(
    'traders',
    'setTraderClone',
    'Клон CustomNPCs',
    'CustomNPCs clone',
    'id cloneTab clone'
  ),
  cmd(
    'traders',
    'setTraderPlace',
    'Место торговли',
    'Trading location',
    'id place'
  ),
  cmd(
    'traders',
    'setTraderImage',
    'Портрет торговца',
    'Trader portrait',
    'id image'
  ),
  cmd(
    'groups',
    'addTab',
    'Создать вкладку',
    'Create tab',
    'id name icon? image?'
  ),
  cmd('groups', 'addToTab', 'Во вкладку', 'Add to tab', 'tab key'),
  cmd(
    'groups',
    'addGroup',
    'Создать группу',
    'Create group',
    'parent group name icon?'
  ),
  cmd('groups', 'addToGroup', 'В группу', 'Add to group', 'group key'),
  cmd(
    'articles',
    'addArticle',
    'Создать статью',
    'Create article',
    'id name icon?'
  ),
  cmd('articles', 'addArticleHeading', 'Подзаголовок', 'Heading', 'id heading'),
  cmd('articles', 'addArticleText', 'Абзац', 'Paragraph', 'id text'),
  cmd('articles', 'addArticleBreak', 'Новая страница', 'Page break', 'id'),
  cmd(
    'articles',
    'addArticleImage',
    'Иллюстрация',
    'Illustration',
    'id image position? width? picHeight? caption?'
  ),
  cmd(
    'rules',
    'hideInSections',
    'Скрыть из разделов',
    'Hide in standard sections',
    'key'
  ),
  cmd(
    'rules',
    'remove',
    'Убрать запись из книги',
    'Remove entry from in-game book',
    'key'
  )
];
export const commandByName = new Map(commands.map((c) => [c.name, c]));
export const seed = 'import mods.cubixbestiary.Bestiary;\n';
