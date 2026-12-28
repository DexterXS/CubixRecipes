/** Legacy archive metadata and read-only presentation. Never logs raw archive rows. */
export const archiveLabels: Record<string,string> = {
  report:'Заявки и доказательства', report_archive:'Архив доказательств',
  staff_problem:'Проблемы', staff_immunity:'Освобождения от нормы', staff_leave:'Отпуска',
  staff_purchase:'Покупки', bridge_purchase:'Связанные покупки', bridge_report:'Связанные заявки',
  staff_payroll:'Начисления', staff_admin_wallet_reset:'История сбросов баланса', salary_task:'Зарплатные задачи',
  attendance_position:'История должностей', attendance_day:'Посещаемость по дням',
  attendance_observation:'Наблюдения онлайна', attendance_bonus:'Бонусы за онлайн',
  discipline_task:'Взыскания', discipline_notice:'Уведомления о взысканиях', audit:'Аудит действий',
};
export const visibleArchiveTables = new Set(Object.keys(archiveLabels));
const rootLabels:Record<string,string>={member:'Старый состав',legacy_member_snapshot:'Снимок состава',site_team:'Команда сайта',sheet_staff_snapshot:'Снимок таблицы состава',sheet_wallet_snapshot:'Снимок балансов',sheet_log_cache:'Старый журнал',sheet_log_outbox:'История отправки журнала',join_request:'Заявки на вступление',automation_settings:'Настройки старого бота',notification_sent:'История уведомлений',bridge_job_result:'История автоматизации',bridge_verified:'Старые подтверждённые привязки'};
const rootTables=new Set([...visibleArchiveTables,...Object.keys(rootLabels)]);
export const archiveLabel=(table:string)=>archiveLabels[table]??rootLabels[table]??table;
export type ArchiveTable={count:number;received:number;sha256:string;columns:string[]};
export type OwnerArchive={archive_id:string;state:'receiving'|'sealed'|'accepted';manifest_sha256:string;source_sha256:string;
  tables:Record<string,ArchiveTable>;created_at:number;sealed_at:number|null;accepted_at:number|null;attachment_refs_count:number|null};
export type HistoryArchive={archive_id:string;state:'accepted';tables:string[]};
export type ArchiveListing={archives:OwnerArchive[];migration_enabled:boolean};
export type HistoryRow={index:number;data:Record<string,unknown>};
export type HistoryPage={archive_id:string;table:string;rows:HistoryRow[];next_after:number|null;tables:string[]};
export type HistoryFilters={server:string;query:string;first:string;last:string;kind:string;status:string;nick:string;target_nick:string;rule:string;order:'asc'|'desc'};
export const emptyHistoryFilters:HistoryFilters={server:'',query:'',first:'',last:'',kind:'',status:'',nick:'',target_nick:'',rule:'',order:'desc'};
const obj=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v as Record<string,unknown>};
const str=(v:unknown,max=160):string=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error();return v};
const num=(v:unknown):number=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw Error();return v};
const time=(v:unknown)=>{const n=num(v);if(n>8.64e12)throw Error();return n;};
const ts=(v:unknown)=>v===null||v===undefined?null:time(v);
const hash=(v:unknown)=>{const s=str(v,64);if(!/^[a-f0-9]{64}$/.test(s))throw Error();return s};
const key=(v:unknown)=>{const s=str(v);if(!/^[A-Za-z0-9._:-]{1,160}$/.test(s))throw Error();return s};
const table=(v:unknown)=>str(v,128);
const list=(v:unknown,max=100):unknown[]=>{if(!Array.isArray(v)||v.length>max)throw Error();return v};
function distinct<T>(values:T[]):T[]{if(new Set(values).size!==values.length)throw Error();return values;}
export function parseOwnerArchive(raw:unknown):OwnerArchive{
  const a=obj(raw),state=a.state;if(state!=='receiving'&&state!=='sealed'&&state!=='accepted')throw Error();
  const rawTables=Object.entries(obj(a.tables));if(rawTables.length===0||rawTables.length>256)throw Error();
  const tables=Object.fromEntries(rawTables.map(([name,rawTable])=>{table(name);const t=obj(rawTable),count=num(t.count),received=num(t.received);
    if(received>count||state!=='receiving'&&count!==received)throw Error();
    const columns=distinct(list(t.columns,512).map(v=>str(v,128)));if(!columns.length)throw Error();
    return [name,{count,received,sha256:hash(t.sha256),columns}];}));
  const created_at=time(a.created_at),sealed_at=ts(a.sealed_at),accepted_at=ts(a.accepted_at);
  if((state==='sealed'||state==='accepted')&&sealed_at===null||state==='accepted'&&accepted_at===null||state==='receiving'&&accepted_at!==null)throw Error();
  return {archive_id:key(a.archive_id),state,manifest_sha256:hash(a.manifest_sha256),source_sha256:hash(a.source_sha256),tables,created_at,sealed_at,accepted_at,
    attachment_refs_count:a.attachment_refs_count===undefined||a.attachment_refs_count===null?null:num(a.attachment_refs_count)};
}
export function parseOwnerListing(raw:unknown):ArchiveListing{
  const r=obj(raw);if(typeof r.migration_enabled!=='boolean')throw Error();
  const archives=list(r.archives).map(parseOwnerArchive);distinct(archives.map(a=>a.archive_id));return {archives,migration_enabled:r.migration_enabled};
}
export function parseHistoryListing(raw:unknown,root:boolean):HistoryArchive[]{
  const r=obj(raw);const archives:HistoryArchive[]=[];
  for(const entry of list(r.archives)){
    const a=obj(entry);if(a.state!=='accepted')continue;
    if(root){const parsed=parseOwnerArchive(a);archives.push({archive_id:parsed.archive_id,state:'accepted',tables:Object.keys(parsed.tables).filter(t=>rootTables.has(t))});}
    else{archives.push({archive_id:key(a.archive_id),state:'accepted',tables:distinct(list(a.tables,256).map(table)).filter(t=>visibleArchiveTables.has(t))});}
  }distinct(archives.map(a=>a.archive_id));return archives;
}
export function parseHistoryPage(raw:unknown,archive_id:string,selectedTable:string,after:number|null,order:'asc'|'desc',root=false):HistoryPage{
  const a=obj(raw);if(a.archive_id!==archive_id||a.table!==selectedTable)throw Error();
  const tables=distinct(list(a.tables,256).map(table)).filter(t=>(root?rootTables:visibleArchiveTables).has(t));if(!tables.includes(selectedTable))throw Error();
  const rows=list(a.rows,100).map(v=>{const r=obj(v);return {index:num(r.index),data:obj(r.data)};});
  let last=after;for(const row of rows){if(last!==null&&(order==='asc'?row.index<=last:row.index>=last))throw Error();last=row.index;}
  const next_after=a.next_after===null?null:num(a.next_after);if(next_after!==null&&((after!==null&&(order==='asc'?next_after<=after:next_after>=after))||(last!==null&&(order==='asc'?next_after<last:next_after>last))))throw Error();
  return {archive_id,table:selectedTable,rows,next_after,tables};
}
export function archiveTotals(a:OwnerArchive){return Object.values(a.tables).reduce((sum,t)=>({expected:sum.expected+t.count,received:sum.received+t.received}),{expected:0,received:0});}
export function filterPayload(f:HistoryFilters,root:boolean):Record<string,string>{
  // No hidden scopes configured in the client. The server independently verifies each request.
  const o:Record<string,string>={order:f.order};
  for(const field of ['query','first','last','kind','status','nick','target_nick','rule'] as const){const v=f[field].trim();if(v)o[field]=v;}
  if(f.server==='HiTech'||f.server==='HiTech-Mobile'||root&&f.server==='unmapped')o.server=f.server;
  return o;
}
// Raw SQLite columns have operational IDs, Telegram file refs and possibly credentials.
// Only reviewed, human-useful fields are rendered. No raw-data dump or clickable links.
const fields:Record<string,string>={
  nick:'Ник',target_nick:'Игрок',server:'Сервер',role:'Должность',kind:'Тип',status:'Статус',event:'Действие',
  created:'Создано',completed:'Завершено',day:'Дата',date:'Дата',opened_day:'Открыто',decision_day:'Решение',
  week_start:'Начало недели',week_end:'Конец недели',first_day:'Начало периода',last_day:'Конец периода',
  start_day:'Начало должности',end_day:'Окончание должности',next_day:'Следующий день',state:'Состояние',
  online_ms:'Онлайн',suggested_dc:'Предложено DC',amount_dc:'Начислено DC',old_balance:'Прежний баланс DC',
  coins:'Монеты',cubix:'Cubix',dc:'Dark Coin',quantity:'Количество',awarded:'Начислено',exempt:'Освобождён',
  shortfall:'Нехватка онлайна',oral:'Устник',reason:'Причина',edit_reason:'Причина изменения',decision:'Решение',
  description:'Описание',caption:'Описание',text:'Текст',message:'Сообщение',notes:'Заметки',section:'Раздел',
  rule:'Пункт правила',rule_point:'Пункт правила',player_nick:'Игрок',attachment_count:'Вложения',attachments_count:'Вложения',
  attachment_refs_count:'Ссылок на вложения',version:'Версия',cycle:'Цикл',source:'Источник',complete:'Завершено',
  delivered:'Доставлено',number:'Номер',report_id:'Номер заявки',task_id:'Номер задачи',started:'Начало',plus:'Плюсы',minus:'Минусы',warnings:'Выговоры',active:'Активен',balance:'Исторический баланс DC',log_date:'Дата журнала',iso_date:'Дата',admin:'Администратор',category:'Категория',job_kind:'Операция',period:'Период',synced:'Сверено',observed_at:'Наблюдалось',amount:'Количество',delta:'Изменение',
};
const textValues:Record<string,string>={pending:'На рассмотрении',approved:'Одобрено',rejected:'Отклонено',active:'Активно',closed:'Закрыто',done:'Завершено',
  weekly:'Недельный отчёт',leave:'Отпуск',problem:'Проблема',resign:'Снятие',proof:'Доказательства',shop:'Проверка магазина',extra:'Доп. раздел',purchase:'Покупка',promotion:'Повышение'};
export function displayRow(data:Record<string,unknown>):{label:string;value:string}[]{
  const rendered:{label:string;value:string}[]=[];
  for(const [field,label] of Object.entries(fields)){
    const raw=data[field];if(raw===null||raw===undefined||raw==='')continue;
    if(typeof raw!=='string'&&typeof raw!=='number'&&typeof raw!=='boolean')continue;
    let value=String(raw);if(field==='online_ms'&&typeof raw==='number'&&raw>=0){const mins=Math.floor(raw/60000);value=`${Math.floor(mins/60)} ч ${mins%60} мин`;}
    else if(['exempt','shortfall','oral','complete','delivered','active'].includes(field)&&(raw===0||raw===1||typeof raw==='boolean'))value=raw?'Да':'Нет';
    else if(field==='kind'||field==='status'||field==='state')value=textValues[value]??value;
    if(value.length>4000)value=value.slice(0,4000)+'…';
    rendered.push({label,value});
  }
  // Server explicitly sanitizes audit details to a narrow set of human fields.
  if(typeof data.details==='string'&&data.details.length<=20000){try{const d=JSON.parse(data.details);if(d&&typeof d==='object'&&!Array.isArray(d)){const visible=Object.fromEntries(Object.entries(d).filter(([k])=>['nick','server','kind','amount','reason','description','status','delta','week_start','week_end','report_id'].includes(k)));for(const f of displayRow(visible)){if(!rendered.some(r=>r.label===f.label&&r.value===f.value))rendered.push(f);}}}catch{ /* no raw output */ }}
  // Attachment types/count only. No raw file_id, channel ID or remote link in DOM.
  if(Array.isArray(data.attachments)){
    const types=data.attachments.map(x=>typeof x==='string'?x:x&&typeof x==='object'?(x as Record<string,unknown>).kind??(x as Record<string,unknown>).type:null).filter(x=>typeof x==='string'&&['photo','video','document','audio','voice','animation','text'].includes(x));
    if(types.length)rendered.push({label:'Типы вложений',value:[...new Set(types)].join(', ')});
  }
  return rendered;
}
