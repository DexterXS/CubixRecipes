export type ReferenceStatus = 'log' | 'documented' | 'review' | 'archive' | 'verified';
export type ReferenceScope = 'unknown' | 'pc' | 'mobile' | 'both';
export type ReferenceKind = 'command' | 'inferred' | 'examples';
export interface CommandEntry {
  id: string; command: string; category: string; subcategory: string; description: string;
  status: ReferenceStatus; scope: ReferenceScope; kind: ReferenceKind; notes: string;
  sources: string[]; sourceRows: string[]; examples: string[]; exampleWarnings: string[];
  verifiedAt: string;
}
export interface CommandCatalog {
  schemaVersion: number; revision: number; updatedAt: string | null; entries: CommandEntry[];
  audit: {rawRows?: number; groupedRows?: number; exactDuplicates?: number; sourceDate?: string; source?: string; note?: string; adminToolsSyntaxMatched?:number};
}
export function normalizeSearch(value: string) {
  return value.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
}
const SEARCH_INDEX=new WeakMap<CommandEntry,string>();
function searchText(e: CommandEntry):string {
  const prior=SEARCH_INDEX.get(e); if(prior!==undefined)return prior;
  const text=normalizeSearch([e.command,e.category,e.subcategory,e.description,e.notes,...e.examples].join(' '));
  SEARCH_INDEX.set(e,text);return text;
}
export interface CommandFilters {
  query:string; category:string; status:'active'|'all'|ReferenceStatus; scope:'all'|ReferenceScope;
  favoritesOnly:boolean;
}
export function filterCommands(entries:CommandEntry[], f:CommandFilters, favorites:Set<string>):CommandEntry[] {
  const words=normalizeSearch(f.query).split(/\s+/).filter(Boolean);
  return entries.filter(e=>
    (!f.category||e.category===f.category) &&
    (f.status==='all'||(f.status==='active'?e.status!=='archive':e.status===f.status)) &&
    (f.scope==='all'||e.scope===f.scope||((f.scope==='pc'||f.scope==='mobile')&&e.scope==='both')) &&
    (!f.favoritesOnly||favorites.has(e.id)) &&
    (!words.length||words.every(word=>searchText(e).includes(word)))
  );
}
const parameterHints:Record<string,string> = {
  id:'Идентификатор записи или объекта, а не его название.',
  nickname:'Ник игрока.',nick:'Ник игрока.',playerName:'Ник игрока.',player:'Игрок.',ник:'Ник игрока.',
  categoryId:'Идентификатор категории.',registryName:'Внутреннее имя объекта в реестре.',
  localizedName:'Отображаемое название.',name:'Имя объекта.',description:'Описание объекта.',
  x:'Координата X.',y:'Высота Y.',z:'Координата Z.','x,y,z':'Координаты через запятую (по примерам).',
  currency:'Валюта. Используйте только типы, разрешённые этой командой.',
  millis:'Время в миллисекундах.',duration_sec:'Длительность в секундах.',interval_sec:'Интервал в секундах.',
  count:'Количество.',quantity:'Количество.',amount:'Количество.',price:'Цена.',chance:'Вероятность; единицы сверить со справкой.',
  worldId:'ID измерения.',dimension:'ID измерения.',region:'Имя региона.',flag:'Флаг региона.',
  meta:'Метаданные предмета.',nbt:'NBT-теги предмета.',page:'Номер страницы.',state:'Состояние, допустимые значения зависят от команды.',
  limit:'Ограничение количества.',rarity:'Редкость, допустимые значения сверить по модулю.',
};
export function getParameters(command:string):Array<{name:string; token:string; optional:boolean; hint:string}> {
  const matches=command.matchAll(/<([^<>]+)>|\[([^\[\]]+)\](\?)?/g);
  return Array.from(matches).flatMap(m=>{
    const v=(m[1]??m[2]).trim();
    // Literal item registry IDs are not parameter placeholders.
    if(m[1]&&/^[\w.\-|]+:[\w.\-:*]+$/.test(v))return [];
    const key=v.replace(/\.\.$/,'');
    return [{name:v,token:m[0],optional:m[3]==='?',hint:parameterHints[key]??(v.includes('|')?'Допустимые варианты указаны в шаблоне.':v.endsWith('..')?'Текстовый аргумент, может содержать пробелы.':'Назначение или формат уточняйте в описании и справке мода.')}];
  });
}
export function hasDangerousOperation(command:string) {
  return /(?:^|\s)(?:forceDelete|delete\w*|remove\w*|clear\w*|restart\w*|ban|unban|reset\w*|give\w*|take|set\w*|reload)(?:\s|$)/i.test(command);
}
export function blankEntry():CommandEntry {
  return {id:globalThis.crypto?.randomUUID?.()??'new-'+Date.now().toString(36),command:'/',category:'',subcategory:'',description:'',
    status:'review',scope:'unknown',kind:'command',notes:'',sources:[],sourceRows:[],examples:[],exampleWarnings:[],verifiedAt:''};
}
export function parseImport(value:unknown):CommandEntry[] {
  if(typeof value!=='object'||!value||!('entries' in value)||!Array.isArray(value.entries))throw new Error('В файле отсутствует массив entries.');
  if(value.entries.length>3000)throw new Error('Максимум 3000 карточек.');
  const ids=new Set<string>();
  for(const item of value.entries) {
    if(!item||typeof item!=='object'||typeof item.id!=='string'||typeof item.command!=='string'||typeof item.category!=='string')throw new Error('Некорректная карточка в файле.');
    if(ids.has(item.id))throw new Error('В файле повторяется ID карточки.');
    ids.add(item.id);
  }
  return value.entries as CommandEntry[];
}
