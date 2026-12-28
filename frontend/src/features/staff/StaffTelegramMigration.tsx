import {useEffect,useRef,useState} from "react";
import {apiPath} from "../../config/runtime";
import {AUTH_RECHECK_EVENT,buildRequestHeaders} from "../../services/api/client";
import {
  historyLabels,parseListing,parsePreview,parseResult,sameSelection,
  type MigrationBatch,type MigrationListing,type MigrationPreview,type MigrationResult,type MigrationRow,
} from "./staffTelegramMigrationModel";
import "./staff-telegram-migration.css";

const endpoint="/personnel/telegram/migration/staged";
const fmt=new Intl.NumberFormat("ru-RU");
const dateFmt=new Intl.DateTimeFormat("ru-RU",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Moscow"});
const dateLabel=(v:number)=>dateFmt.format(new Date(v*1000));
const pageSize=20;

class MigrationError extends Error{}
async function privateRequest(path:""|"/preview"|"/apply",signal:AbortSignal,body?:object):Promise<unknown>{
  // Root-only migration response has account identities and approval details.
  // Never send it through the generic frontend request/debug logger.
  const response=await fetch(apiPath(endpoint+path),{
    method:path?"POST":"GET",credentials:"include",cache:"no-store",signal,
    headers:buildRequestHeaders(path?{"Content-Type":"application/json"}:undefined),
    ...(path?{body:JSON.stringify(body??{})}:{}),
  });
  if(!response.ok){
    if(response.status===401)window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    throw new MigrationError(response.status===401?"Войдите на сайт снова.":
      response.status===403?"Перенос доступен только владельцу сайта.":
      response.status===409?"Данные изменились. Повторите предпросмотр.":
      response.status===503?"Сервер заблокировал перенос. Проверьте разрешение миграции и прямое чтение таблицы.":
      response.status===429?"Слишком много запросов. Повторите позже.":
      "Не удалось выполнить запрос. Проверьте состояние пакета.");
  }
  return response.json();
}
function readyCount(rows:MigrationRow[]){
  return rows.reduce((v,r)=>r.status==="ready"?{
    importable:v.importable+r.pendingImportable,purchases:v.purchases+r.blocked_purchase_requests,
  }:v,{importable:0,purchases:0});
}
function isExpired(batch:MigrationBatch|null,now=Date.now()){return !batch||batch.expires_at*1000<=now;}
function EvidenceIds({row}:{row:MigrationRow}){
  const [reveal,setReveal]=useState(false);
  if(!row.telegram_id&&(row.status!=="ready"||!row.approved_by))return null;
  return <div className="st-migration-evidence">
    <button type="button" className="st-migration-id-toggle" aria-expanded={reveal} aria-label={`${reveal?"Скрыть":"Показать"} служебные ID строки ${row.index+1}`} onClick={()=>setReveal(v=>!v)}>
      {reveal?"Скрыть служебные ID":"Показать служебные ID"}
    </button>
    {reveal&&<div>
      {row.telegram_id&&<small>Telegram ID: {row.telegram_id}</small>}
      {row.status==="ready"&&row.approved_by&&<small>Подтвердил Telegram ID: {row.approved_by}</small>}
    </div>}
  </div>;
}
function Row({row,selected,disabled,onSelect}:{row:MigrationRow;selected:boolean;disabled:boolean;onSelect:()=>void}){
  if(row.status==="blocked")return <div className="st-migration-row st-migration-blocked">
    <strong>Строка {row.index+1} · Не готова</strong><small>{row.reason}</small>
    <details className="st-migration-details"><summary>Данные для сверки</summary><EvidenceIds row={row}/></details>
  </div>;
  const counts=Object.entries(row.history_counts).filter(([,n])=>n>0);
  return <div className="st-migration-row">
    <label className="st-migration-choice">
      <input type="checkbox" checked={selected} disabled={disabled} onChange={onSelect} aria-label={`Выбрать ${row.nick} (${row.server})`}/>
      <span className="st-migration-identity"><strong>{row.nick}</strong><small>{row.server} · {row.account_email}</small></span>
      <span className="st-migration-ready">Готова</span>
    </label>
    <div className="st-migration-summary">
      <small>Заявки к переносу: {fmt.format(row.pendingImportable)}</small>
      {row.blocked_purchase_requests>0&&<small className="st-migration-warning">Старые покупки: {fmt.format(row.blocked_purchase_requests)} · не переносятся</small>}
    </div>
    <details className="st-migration-details">
      <summary>История и подтверждение</summary>
      <small>Ссылка на подтверждение: {row.approval_ref}</small>
      {counts.length>0&&<div>{counts.map(([k,n])=><small key={k}>{historyLabels[k]??k}: {fmt.format(n)}</small>)}</div>}
      {!counts.length&&<small>Исторических записей нет.</small>}
      <EvidenceIds row={row}/>
    </details>
  </div>;
}

export default function StaffTelegramMigration({disabled=false}:{disabled?:boolean}){
  const [listing,setListing]=useState<MigrationListing|null>(null);
  const [batchKey,setBatchKey]=useState("");
  const [full,setFull]=useState<MigrationPreview|null>(null);
  const [chosen,setChosen]=useState<number[]>([]);
  const [review,setReview]=useState<MigrationPreview|null>(null);
  const [confirm,setConfirm]=useState(false);
  const [result,setResult]=useState<MigrationResult|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [page,setPage]=useState(1);
  const [now,setNow]=useState(Date.now);
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{
    if(!listing)return;
    const id=window.setInterval(()=>setNow(Date.now()),30000);
    return ()=>window.clearInterval(id);
  },[listing]);
  const batch=listing?.batches.find(b=>b.batch_key===batchKey)??null;
  const expired=isExpired(batch,now);
  const rows=full?.rows??[];
  const readyRows=rows.filter(r=>r.status==="ready");
  const readyIndices=readyRows.map(r=>r.index);
  const allReady=chosen.length>0&&chosen.every(i=>readyIndices.includes(i));
  const reviewMatches=!!review&&review.blocked===0&&review.ready===chosen.length&&sameSelection(review.include_indices,chosen);
  const canApply=!!listing?.migration_enabled&&!expired&&allReady&&reviewMatches&&confirm&&!busy&&!disabled&&!result;
  const selectedSummary=readyCount(rows.filter(r=>chosen.includes(r.index)));
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));

  function clearReview(){setReview(null);setConfirm(false);setResult(null);}
  function resetBatch(){setFull(null);setChosen([]);clearReview();setPage(1);setError("");}
  function selectBatch(key:string){setBatchKey(key);resetBatch();}
  function startRequest(){
    if(active.current||busy||disabled)return null;
    const c=new AbortController();active.current=c;setBusy(true);setError("");return c;
  }
  function finish(c:AbortController){
    if(active.current===c)active.current=null;
    if(!c.signal.aborted)setBusy(false);
  }
  function report(e:unknown,fallback:string){setError(e instanceof MigrationError?e.message:fallback);}
  async function load(){
    const c=startRequest();if(!c)return;
    resetBatch();setListing(null);setBatchKey("");
    try{
      const data=parseListing(await privateRequest("",c.signal));
      if(c.signal.aborted)return;
      setListing(data);setNow(Date.now());
      setBatchKey(data.batches[0]?.batch_key??"");
    }catch(e){if(!c.signal.aborted)report(e,"Не удалось проверить список пакетов.");}
    finally{finish(c);}
  }
  async function previewAll(){
    if(!batch||isExpired(batch)||disabled)return;
    const c=startRequest();if(!c)return;
    resetBatch();
    try{
      const indices=Array.from({length:batch.candidates},(_,i)=>i);
      const data=parsePreview(await privateRequest("/preview",c.signal,{batch_key:batch.batch_key}),batch,indices);
      if(!c.signal.aborted)setFull(data);
    }catch(e){if(!c.signal.aborted)report(e,"Сервис не подтвердил предпросмотр пакета.");}
    finally{finish(c);}
  }
  function choose(indices:number[]){
    setChosen([...new Set(indices)].filter(i=>readyIndices.includes(i)).sort((a,b)=>a-b));
    clearReview();setError("");
  }
  async function previewSelected(){
    if(!batch||isExpired(batch)||!allReady)return;
    const c=startRequest();if(!c)return;
    clearReview();
    const snapshot=[...chosen];
    try{
      const data=parsePreview(await privateRequest("/preview",c.signal,{batch_key:batch.batch_key,include_indices:snapshot}),batch,snapshot);
      if(c.signal.aborted)return;
      // Preserve the full candidate overview; replace rechecked rows with the
      // authoritative latest server review, including newly discovered conflicts.
      setFull(old=>old?{...old,rows:old.rows.map(r=>data.rows.find(n=>n.index===r.index)??r)}:old);
      if(data.blocked){
        setChosen(data.rows.filter(r=>r.status==="ready").map(r=>r.index));
        setError("В выбранных строках обнаружены конфликты. Они сняты с выбора. Повторите проверку оставшихся записей.");
      }else setReview(data);
    }catch(e){if(!c.signal.aborted)report(e,"Не удалось подтвердить выбранные записи. Повторите предпросмотр.");}
    finally{finish(c);}
  }
  async function apply(){
    if(!canApply||!batch||!review||isExpired(batch)||!confirm)return;
    const c=startRequest();if(!c)return;
    const snapshot=review;
    // Invalidate immediately: even a lost response must never leave a reusable
    // confirmation or hash. Any retry goes through a fresh selection preview.
    clearReview();
    try{
      const data=parseResult(await privateRequest("/apply",c.signal,{
        batch_key:snapshot.batch_key,include_indices:snapshot.include_indices,preview_hash:snapshot.preview_hash,confirm:true,
      }),snapshot);
      if(c.signal.aborted)return;
      setResult(data);setChosen([]);
    }catch(e){if(!c.signal.aborted)report(e,"Результат переноса не подтверждён. Проверьте пакет перед повторной попыткой.");}
    finally{finish(c);}
  }
  return <section className="st-block st-migration" aria-label="Перенос старых привязок Telegram">
    <div className="st-section-head">
      <h2>Старые привязки Telegram</h2>
      <span className="st-pill">Проверка владельцем</span>
    </div>
    <p>Проверяйте подготовленные старым ботом пакеты. Переносится только явно выбранная и подтверждённая привязка. Старые покупки не переносятся, средства не списываются.</p>
    <button type="button" className="st-primary" disabled={busy||disabled} onClick={()=>void load()}>{listing?"Обновить список пакетов":"Загрузить пакеты"}</button>
    {busy&&<p role="status" className="st-muted">Обработка…</p>}
    {error&&<p role="alert" className="st-error">{error}</p>}
    {listing&&<>
      <div className="st-migration-gate" role="status">
        <strong>{listing.migration_enabled?"Разрешение миграции включено":"Разрешение миграции выключено"}</strong>
        <small>{listing.migration_enabled?"Перед применением сервер также проверяет включение и доступ прямого чтения таблицы.":"Предпросмотр доступен, применение заблокировано."} Проверка прямого источника находится выше.</small>
      </div>
      {listing.batches.length===0?<p className="st-muted">Нет ожидающих пакетов. Пакеты хранятся ограниченное время.</p>:<>
        <div className="st-migration-batch">
          <label>Пакет
            <select value={batchKey} disabled={busy||disabled} onChange={e=>selectBatch(e.target.value)}>
              {listing.batches.map((b,i)=><option key={b.batch_key} value={b.batch_key}>Пакет {i+1} · {fmt.format(b.candidates)} кандидатов · {dateLabel(b.created_at)}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy||disabled||expired} onClick={()=>void previewAll()}>Предпросмотр пакета</button>
        </div>
        {batch&&<small>{expired?"Срок действия пакета истёк.":`Действует до ${dateLabel(batch.expires_at)} (МСК)`}</small>}
      </>}
      {full&&<>
        <div className="st-migration-counts"><strong>Готово: {readyRows.length}</strong><span>Заблокировано: {rows.length-readyRows.length}</span><span>Выбрано: {chosen.length}</span></div>
        <div className="st-migration-actions">
          <button type="button" disabled={busy||disabled||expired||!readyRows.length} onClick={()=>choose(readyIndices)}>Выбрать готовые</button>
          <button type="button" disabled={busy||disabled||!chosen.length} onClick={()=>choose([])}>Снять выбор</button>
        </div>
        <div className="st-migration-list">{rows.slice((page-1)*pageSize,page*pageSize).map(row=><Row key={row.index} row={row}
          selected={chosen.includes(row.index)} disabled={busy||disabled||expired}
          onSelect={()=>choose(chosen.includes(row.index)?chosen.filter(i=>i!==row.index):[...chosen,row.index])}/>)}</div>
        {pages>1&&<div className="st-migration-page">
          <button type="button" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Назад</button>
          <small>{page} / {pages}</small>
          <button type="button" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Далее</button>
        </div>}
        {chosen.length>0&&<div className="st-migration-selection">
          <p>Выбрано {chosen.length} · заявки к переносу: {selectedSummary.importable} · старые покупки, исключённые из переноса: {selectedSummary.purchases}.</p>
          <button type="button" disabled={busy||disabled||expired||!allReady} onClick={()=>void previewSelected()}>Перепроверить выбранные</button>
        </div>}
        {reviewMatches&&review&&<div className="st-migration-review">
          <strong>Выбранные записи повторно проверены: {review.ready}</strong>
          <p>Перенос создаст или сохранит уже проверенные привязки и исторические отметки. {selectedSummary.purchases>0?`Исключено старых покупок: ${selectedSummary.purchases}. `:""}Списаний и автоматической покупки предметов не будет.</p>
          <label className="st-migration-confirm"><input type="checkbox" checked={confirm} disabled={busy||disabled||expired||!listing.migration_enabled} onChange={e=>setConfirm(e.target.checked)}/> Подтверждаю перенос только выбранных записей</label>
          <button type="button" className="st-primary" disabled={!canApply} onClick={()=>void apply()}>Перенести выбранные ({review.ready})</button>
        </div>}
        {result&&<div role="status" className="st-migration-result">
          <strong>Перенос завершён</strong>
          <p>Новых привязок: {result.linked} · уже существовало: {result.existing} · исторических отметок: {result.ledger_records} · заявок импортировано: {result.imported_requests}.</p>
          <small>Старых покупок не перенесено: {result.blocked_purchase_requests}. Средства не списывались.</small>
        </div>}
      </>}
    </>}
  </section>;
}
export {StaffTelegramMigration};
