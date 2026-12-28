/** Private root-review model: drops site account numeric IDs; legacy Telegram evidence stays in memory for explicit per-row reveal. */
export type MigrationBatch = {batch_key:string;candidates:number;created_at:number;expires_at:number};
export type MigrationListing = {batches:MigrationBatch[];migration_enabled:boolean};
type Blocked = {index:number;status:"blocked";reason:string;telegram_id?:number};
export type ReadyMigrationRow = {
  index:number;status:"ready";nick:string;server:string;account_email:string;
  approval_ref:string;telegram_id?:number;approved_by?:number;history_counts:Record<string,number>;pendingImportable:number;
  blocked_purchase_requests:number;
};
export type MigrationRow = ReadyMigrationRow | Blocked;
export type MigrationPreview = {
  batch_key:string;include_indices:number[];revision:number;rows:MigrationRow[];
  ready:number;blocked:number;preview_hash:string;
};
export type MigrationResult = {
  batch_key:string;include_indices:number[];linked:number;existing:number;ledger_records:number;
  imported_requests:number;blocked_purchase_requests:number;
};
const record=(v:unknown):Record<string,unknown>=>{
  if(!v||typeof v!=="object"||Array.isArray(v))throw Error();
  return v as Record<string,unknown>;
};
const text=(v:unknown,max=500):string=>{
  if(typeof v!=="string"||!v.trim()||v.length>max)throw Error();
  return v;
};
const count=(v:unknown):number=>{
  if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw Error();
  return v;
};
const evidenceId=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0?v:undefined;
const flag=(v:unknown):boolean=>{if(typeof v!=="boolean")throw Error();return v};
const idx=(value:unknown,max:number):number[]=>{
  if(!Array.isArray(value)||!value.length||value.length>max)throw Error();
  const values=value.map(count);
  if(values.some(i=>i>=max)||new Set(values).size!==values.length)throw Error();
  return values;
};
export const sameSelection=(a:readonly number[],b:readonly number[])=>a.length===b.length&&a.every((i,j)=>i===b[j]);
const reasons=new Set([
  "Нет однозначной активной записи состава",
  "Нет единственного подтверждённого аккаунта на этом сервере",
  "Конфликт или нет действующей привязки аккаунта",
  "Аккаунт сайта не найден",
  "Повтор аккаунта в пакете",
  "У одного из аккаунтов другая Telegram-привязка",
  "Нет независимого подтверждения прежней привязки",
  "Некорректный ник или сервер",
  "В истории есть будущие операции",
  "Разбейте слишком большой пакет на части",
  "Некорректная настройка уведомлений",
  "Некорректная история",
  "Некорректная строка истории",
  "Некорректный период должности",
  "Несогласованная запись посещаемости",
  "Некорректная история взысканий",
  "Некорректная дата в истории",
]);
const historyKeys=["payroll","attendance","bonuses","exempt_ranges","observations","pending_requests","discipline"] as const;
export const historyLabels:Record<string,string>={payroll:"Зарплаты",attendance:"Посещаемость",bonuses:"Бонусы",exempt_ranges:"Освобождения от нормы",observations:"Наблюдения",pending_requests:"Старые заявки",discipline:"Взыскания"};
export function parseListing(raw:unknown):MigrationListing{
  const v=record(raw);
  if(!Array.isArray(v.batches)||v.batches.length>20)throw Error();
  const batches=v.batches.map(rawBatch=>{
    const b=record(rawBatch),key=text(b.batch_key,160);
    if(!/^[A-Za-z0-9._:\-]{8,160}$/.test(key))throw Error();
    const candidates=count(b.candidates),created_at=count(b.created_at),expires_at=count(b.expires_at);
    if(candidates<1||candidates>500||created_at>=expires_at||!Number.isFinite(new Date(expires_at*1000).getTime()))throw Error();
    return {batch_key:key,candidates,created_at,expires_at};
  });
  if(new Set(batches.map(b=>b.batch_key)).size!==batches.length)throw Error();
  return {batches,migration_enabled:flag(v.migration_enabled)};
}
export function parsePreview(raw:unknown,batch:MigrationBatch,expected:number[]):MigrationPreview{
  const v=record(raw);
  if(v.batch_key!==batch.batch_key)throw Error();
  const indices=idx(v.include_indices,batch.candidates);
  if(!sameSelection(indices,expected)||!Array.isArray(v.rows)||v.rows.length!==indices.length)throw Error();
  const rows:MigrationRow[]=v.rows.map((rawRow,i)=>{
    const row=record(rawRow),index=count(row.index);
    if(index!==indices[i])throw Error();
    if(row.status==="blocked")return {index,status:"blocked",telegram_id:evidenceId(row.telegram_id),reason:typeof row.reason==="string"&&reasons.has(row.reason)?row.reason:"Кандидат не прошёл проверку."};
    if(row.status!=="ready")throw Error();
    const h=record(row.history_counts);
    const history_counts=Object.fromEntries(historyKeys.map(k=>[k,count(h[k]??0)]));
    if(!Array.isArray(row.pending_requests)||row.pending_requests.length>500)throw Error();
    let pendingImportable=0,purchases=0;
    for(const rawRequest of row.pending_requests){
      const request=record(rawRequest);
      const kind=text(request.kind,40),importable=flag(request.importable);
      if(kind==="purchase"){if(importable)throw Error();purchases++;}
      else {if(!importable)throw Error();pendingImportable++;}
    }
    const blocked_purchase_requests=count(row.blocked_purchase_requests);
    if(blocked_purchase_requests!==purchases||history_counts.pending_requests!==row.pending_requests.length)throw Error();
    return {index,status:"ready",nick:text(row.nick,64),server:text(row.server,64),
      account_email:text(row.account_email,320),approval_ref:text(row.approval_ref,200),telegram_id:evidenceId(row.telegram_id),approved_by:evidenceId(row.approved_by),
      history_counts,pendingImportable,blocked_purchase_requests};
  });
  const ready=count(v.ready),blocked=count(v.blocked);
  if(ready!==rows.filter(r=>r.status==="ready").length||blocked!==rows.length-ready)throw Error();
  return {batch_key:batch.batch_key,include_indices:indices,revision:count(v.revision),rows,ready,blocked,
    preview_hash:text(v.preview_hash,256)};
}
export function parseResult(raw:unknown,review:MigrationPreview):MigrationResult{
  const v=record(raw);
  if(v.batch_key!==review.batch_key||!Array.isArray(v.include_indices)||
    !sameSelection(v.include_indices.map(count),review.include_indices))throw Error();
  const result={batch_key:review.batch_key,include_indices:[...review.include_indices],
    linked:count(v.linked),existing:count(v.existing),ledger_records:count(v.ledger_records),
    imported_requests:count(v.imported_requests),blocked_purchase_requests:count(v.blocked_purchase_requests)};
  if(result.linked+result.existing!==review.ready)throw Error();
  return result;
}
