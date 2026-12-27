export const DATE_FIELDS = [
  ['first_seen', 'Первое наблюдение'],
  ['last_seen', 'Последнее наблюдение'],
  ['last_online', 'Последний вход / онлайн'],
  ['created', 'Добавление в базу'],
  ['updated', 'Обновление записи'],
  ['migrated', 'Миграция'],
  ['legacy', 'Дата старой базы'],
] as const;
type DateRangeKey = `${typeof DATE_FIELDS[number][0]}_${'from'|'to'}`;
export type NickFilters = Record<DateRangeKey,string> & {
  search:string; match:'prefix'|'contains'|'exact'; server:string;
  wipe_date:string; wipe_time:string; activity_data:'any'|'real'|'legacy'|'unknown';
  online:'any'|'online'|'offline'; min_nick_length:string; max_nick_length:string;
  sort:string; limit:number;
};
export const SORTS = [
  ['nickname_asc','Ник: А–Я'],['nickname_desc','Ник: Я–А'],
  ...DATE_FIELDS.slice(0,5).flatMap(([key,label])=>[[key+'_desc',label+': новые сначала'],[key+'_asc',label+': старые сначала']]),
];
export const DEFAULT_FILTERS: NickFilters = {
  search:'',match:'prefix',server:'',wipe_date:'',wipe_time:'',activity_data:'any',online:'any',
  min_nick_length:'',max_nick_length:'',sort:'last_online_desc',limit:100,
  first_seen_from:'',first_seen_to:'',last_seen_from:'',last_seen_to:'',last_online_from:'',last_online_to:'',
  created_from:'',created_to:'',updated_from:'',updated_to:'',migrated_from:'',migrated_to:'',legacy_from:'',legacy_to:'',
};

export type NickRecord = {
  nickname:string;nickname_key:string;servers:string|null;
  first_seen_at:string|null;last_seen_at:string|null;last_online_at:string|null;
  created_at:string|null;updated_at:string|null;has_real_activity_data:boolean|null;
};
export type NickPage = {items:NickRecord[];count:number;has_more:boolean;next_cursor:string|null;total_matching?:number|null};
export type NickConfig = {enabled:boolean;base_url:string;token_configured:boolean};
export type NickConfigUpdate = {enabled:boolean;base_url:string;token?:string};
export function buildParams(filters:NickFilters,after='',exportAll=false):string {
  const params=new URLSearchParams();
  for(const [k,v] of Object.entries(filters)){
    if(k==='wipe_time'||k==='wipe_date'||k==='limit')continue;
    const value=String(v).trim();
    if(value && value!=='any')params.set(k,value);
  }
  if(filters.wipe_date)params.set('wipe_date',filters.wipe_time?`${filters.wipe_date}T${filters.wipe_time}:00+03:00`:filters.wipe_date);
  if(!exportAll){
    params.set('limit',String(Math.max(1,Math.min(200,filters.limit))));
    if(after)params.set('after',after);
  }
  return params.toString();
}
export function validationError(f:NickFilters):string {
  if(f.wipe_time&&!f.wipe_date)return 'Укажите дату вайпа вместе со временем.';
  if(f.min_nick_length&&f.max_nick_length&&Number(f.min_nick_length)>Number(f.max_nick_length))return 'Минимальная длина ника больше максимальной.';
  if([f.min_nick_length,f.max_nick_length].some(v=>v&&(!/^\d+$/.test(v)||Number(v)<1||Number(v)>64)))return 'Длина ника должна быть целым числом от 1 до 64.';
  for(const [key,label] of DATE_FIELDS){
    const from=f[key+'_from' as DateRangeKey],to=f[key+'_to' as DateRangeKey];
    if(from&&to&&from>to)return 'Проверьте диапазон: '+label+'.';
  }
  return '';
}
export function filterCount(f:NickFilters):number {
  return ['server','wipe_date','search','min_nick_length','max_nick_length',...DATE_FIELDS.flatMap(([k])=>[k+'_from',k+'_to'])]
    .filter(k=>!!f[k as keyof NickFilters]).length+(f.online!=='any'?1:0)+(f.activity_data!=='any'?1:0);
}
const moscow = new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'medium',timeStyle:'short'});
export function formatDate(v:string|null|undefined):string {
  if(!v)return '—';
  const date=new Date(v.endsWith('Z')||/[+-]\d{2}:\d{2}$/.test(v)?v:v+'Z');
  return Number.isNaN(date.getTime())?'—':moscow.format(date);
}
