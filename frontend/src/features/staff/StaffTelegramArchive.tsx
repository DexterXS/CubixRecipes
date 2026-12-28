import {useEffect,useRef,useState} from 'react';
import {apiPath} from '../../config/runtime';
import {AUTH_RECHECK_EVENT,buildRequestHeaders} from '../../services/api/client';
import type {Data} from './api';
import {archiveLabel,archiveTotals,displayRow,emptyHistoryFilters,filterPayload,parseHistoryListing,parseHistoryPage,parseOwnerArchive,parseOwnerListing,type ArchiveListing,type HistoryArchive,type HistoryFilters,type HistoryPage,type OwnerArchive} from './staffTelegramArchiveModel';
import './staff-telegram-archive.css';
const base='/personnel/telegram/archive';
const fmt=new Intl.NumberFormat('ru-RU');
const dateFmt=new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'});
const date=(v:number|null)=>v===null?'—':dateFmt.format(new Date(v*1000));
const stateLabels={receiving:'Приём данных',sealed:'Проверен сервером',accepted:'Принят владельцем'};
const limit=25;
class ArchiveError extends Error{}
async function request(path:'/status'|'/accept'|'/history',signal:AbortSignal,body?:object):Promise<unknown>{
  // Includes private archive records; never generic request logger, localStorage, or raw error detail.
  const r=await fetch(apiPath(base+path),{credentials:'include',cache:'no-store',signal,method:body?'POST':'GET',headers:buildRequestHeaders(body?{'Content-Type':'application/json'}:undefined),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){if(r.status===401)window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));throw new ArchiveError(r.status===401?'Войдите на сайт снова.':r.status===403?'Недостаточно прав для этого архива.':r.status===409?'Архив изменился или контрольная сумма не совпала. Обновите список.':r.status===503?'Архив пока недоступен. Проверьте конфигурацию на сервере.':r.status===422?'Некорректный архив или фильтр.':'Не удалось получить архив. Повторите попытку.');}
  return r.json();
}
function useArchiveRequest(){
  const pending=useRef<AbortController|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>()=>{pending.current?.abort();},[]);
  function cancel(){pending.current?.abort();pending.current=null;setBusy(false);setError('');}
  function start(){pending.current?.abort();const c=new AbortController();pending.current=c;setBusy(true);setError('');return c;}
  function finish(c:AbortController){if(pending.current===c){pending.current=null;setBusy(false);}}
  function fail(e:unknown,c:AbortController){if(!c.signal.aborted)setError(e instanceof ArchiveError?e.message:'Сервер вернул неполные или некорректные данные. Обновите архив.');}
  return {busy,error,start,finish,cancel,fail};
}
function HashField({label,value}:{label:string;value:string}){return <div className='st-archive-hash'><small>{label}</small><code>{value}</code></div>;}
function CountTable({archive}:{archive:OwnerArchive}){
  const [page,setPage]=useState(1);const entries=Object.entries(archive.tables);const pages=Math.max(1,Math.ceil(entries.length/20));
  useEffect(()=>setPage(1),[archive.archive_id]);
  return <div className='st-archive-tables'>{entries.slice((page-1)*20,page*20).map(([name,t])=><details key={name} className='st-archive-table'><summary><strong>{archiveLabel(name)}</strong><span>{fmt.format(t.received)} / {fmt.format(t.count)}</span></summary><small>Таблица: {name} · полей: {t.columns.length}</small><HashField label='SHA-256 таблицы (манифест)' value={t.sha256}/></details>)}
    {pages>1&&<div className='st-archive-pager'><button type='button' disabled={page<=1} onClick={()=>setPage(v=>v-1)}>Назад</button><small>{page} / {pages}</small><button type='button' disabled={page>=pages} onClick={()=>setPage(v=>v+1)}>Далее</button></div>}</div>;
}
/** Owner only through Staff Settings. Accept archives, not live operations or deletion. */
export function StaffTelegramArchiveReview({disabled=false}:{disabled?:boolean}){
  const op=useArchiveRequest();const [listing,setListing]=useState<ArchiveListing|null>(null),[selected,setSelected]=useState(''),[confirmed,setConfirmed]=useState(false),[result,setResult]=useState<OwnerArchive|null>(null);
  const archive=listing?.archives.find(a=>a.archive_id===selected);const totals=archive?archiveTotals(archive):null;
  async function load(){const c=op.start();setConfirmed(false);setResult(null);setListing(null);try{const next=parseOwnerListing(await request('/status',c.signal));if(c.signal.aborted)return;setListing(next);setSelected(old=>next.archives.some(a=>a.archive_id===old)?old:next.archives[0]?.archive_id??'');}catch(e){op.fail(e,c);}finally{op.finish(c);}}
  const canAccept=!!archive&&archive.state==='sealed'&&!!totals&&totals.expected===totals.received&&!!listing?.migration_enabled&&confirmed&&!disabled&&!op.busy;
  async function accept(){if(!canAccept||!archive)return;const snapshot=archive;setConfirmed(false);const c=op.start();try{const accepted=parseOwnerArchive(await request('/accept',c.signal,{archive_id:snapshot.archive_id,manifest_sha256:snapshot.manifest_sha256,confirm:true}));if(c.signal.aborted)return;
    if(accepted.archive_id!==snapshot.archive_id||accepted.manifest_sha256!==snapshot.manifest_sha256||accepted.source_sha256!==snapshot.source_sha256||accepted.state!=='accepted')throw Error();
    const received=archiveTotals(accepted),before=archiveTotals(snapshot);if(received.expected!==before.expected||received.received!==before.received||Object.entries(snapshot.tables).some(([t,s])=>accepted.tables[t]?.sha256!==s.sha256||accepted.tables[t]?.count!==s.count)||Object.keys(snapshot.tables).length!==Object.keys(accepted.tables).length)throw Error();
    setListing(old=>old?{...old,archives:old.archives.map(a=>a.archive_id===accepted.archive_id?accepted:a)}:old);setResult(accepted);
  }catch(e){op.fail(e,c);setListing(null);setResult(null);}finally{op.finish(c);}}
  return <section className='st-block st-archive' aria-label='Полный архив Telegram'>
    <div className='st-section-head'><h2>Полный архив Telegram</h2><span className='st-pill'>Только владелец</span></div>
    <p>Проверка всех исторических таблиц старого бота. Архив сохраняется отдельно: принятие не повторяет заявки, начисления, покупки или взыскания и не удаляет данные бота.</p>
    <button className='st-primary' type='button' disabled={op.busy||disabled} onClick={()=>void load()}>{listing?'Обновить проверку архива':'Загрузить архивы'}</button>
    {op.busy&&<p role='status' className='st-muted'>Проверка…</p>}{op.error&&<p role='alert' className='st-error'>{op.error}</p>}
    {listing&&<>
      <p className='st-archive-notice'><strong>{listing.migration_enabled?'Приём архива разрешён':'Приём архива отключён'}</strong> · {listing.migration_enabled?'Подтверждение возможно только после полной проверки.':'Можно ознакомиться со статусом, принять архив нельзя.'}</p>
      {!archive?<p className='st-muted'>Архивы ещё не переданы.</p>:<>
        <label className='st-archive-field'>Архив<select value={selected} disabled={disabled||op.busy} onChange={e=>{setSelected(e.target.value);setConfirmed(false);setResult(null);}}>{listing.archives.map((a,i)=><option key={a.archive_id} value={a.archive_id}>Архив {i+1} · {stateLabels[a.state]} · {date(a.created_at)}</option>)}</select></label>
        <div className='st-archive-cards'><div><small>Таблиц</small><strong>{fmt.format(Object.keys(archive.tables).length)}</strong></div><div><small>Передано строк</small><strong>{fmt.format(totals!.received)} / {fmt.format(totals!.expected)}</strong></div><div><small>Ссылок на вложения</small><strong>{archive.attachment_refs_count===null?'—':fmt.format(archive.attachment_refs_count)}</strong></div></div>
        <div className='st-archive-notice' role='status'><strong>{stateLabels[archive.state]}</strong><p>{archive.state==='receiving'?'Архив ещё загружается. Контрольная проверка не завершена.':archive.state==='sealed'?'Сервер пересчитал контрольные суммы записей и таблиц. Сверьте сведения и подтвердите приём.':'Квитанция подтверждает хранение полного архива на сайте.'}</p></div>
        <details className='st-archive-technical' open={archive.state==='sealed'}><summary>Контрольные суммы и состав</summary><small>Идентификатор: {archive.archive_id}</small><HashField label='SHA-256 исходной базы' value={archive.source_sha256}/><HashField label='SHA-256 манифеста' value={archive.manifest_sha256}/><p className='st-muted'>Проверка связывает полученные строки с неизменяемым манифестом. Ссылки на вложения сохранены; сами файлы Telegram не входят в SQLite-архив.</p><CountTable archive={archive}/></details>
        {archive.state==='sealed'&&<div className='st-archive-confirmation'>
          <label className='st-archive-check'><input type='checkbox' checked={confirmed} disabled={!listing.migration_enabled||disabled||op.busy} onChange={e=>setConfirmed(e.target.checked)}/><span>Я сверил количество записей и контрольные суммы, принимаю этот архив целиком.</span></label>
          <button type='button' className='st-primary' disabled={!canAccept} onClick={()=>void accept()}>Подтвердить приём архива</button>
          <small>Это только подтверждение архива. Очистка данных бота здесь не запускается.</small>
        </div>}
        {archive.state==='accepted'&&<div className='st-archive-receipt' role='status'><strong>{result?'Архив успешно принят':'Квитанция архива'}</strong><p>Принят {date(archive.accepted_at)} (МСК). {fmt.format(totals!.received)} строк · {fmt.format(Object.keys(archive.tables).length)} таблиц.</p><HashField label='SHA-256 принятого манифеста' value={archive.manifest_sha256}/><small>История доступна в журнале. Перенос в действующие операции не выполнялся.</small></div>}
      </>}
    </>}
  </section>;
}
function ArchiveRow({row}:{row:HistoryPage['rows'][number]}){
  const fields=displayRow(row.data);const title=fields.find(f=>f.label==='Ник')?.value??fields.find(f=>f.label==='Действие')?.value??`Запись ${row.index+1}`;
  const type=fields.find(f=>f.label==='Тип')?.value??fields.find(f=>f.label==='Статус')?.value;
  return <details className='st-archive-row'><summary><strong>{title}</strong>{type&&<small>{type}</small>}<span>#{row.index+1}</span></summary>
    {fields.length?<dl>{fields.map((f,i)=><div key={`${f.label}-${i}`}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>:<p className='st-muted'>Запись сохранена; доступных полей для отображения нет.</p>}
  </details>;
}
/** Staff journal: explicitly opened read-only archive browser, permission filtering server-side. */
export function StaffTelegramArchiveHistory({data,serverId}:{data:Data;serverId?:string}){
  const op=useArchiveRequest();const [open,setOpen]=useState(false),[archives,setArchives]=useState<HistoryArchive[]|null>(null),[selected,setSelected]=useState(''),[table,setTable]=useState(''),[draft,setDraft]=useState<HistoryFilters>(emptyHistoryFilters),[applied,setApplied]=useState<HistoryFilters|null>(null),[result,setResult]=useState<HistoryPage|null>(null),[cursors,setCursors]=useState<(number|null)[]>([null]),[advanced,setAdvanced]=useState(false);
  const archive=archives?.find(a=>a.archive_id===selected);const selectedScope=serverId==='hitech-mobile'?'HiTech-Mobile':serverId==='hitech'?'HiTech':null;const permitted=[...new Set([...data.managed_servers,...data.members.filter(m=>data.own.includes(m.id)).map(m=>m.server)])];const scopes=data.root?['HiTech','HiTech-Mobile']:permitted.filter(v=>v===selectedScope||(!selectedScope&&(v==='HiTech'||v==='HiTech-Mobile')));
  const scopeHash=JSON.stringify([data.root,data.own,data.managed_servers,serverId]);
  function clear(){op.cancel();setArchives(null);setSelected('');setTable('');setResult(null);setApplied(null);setCursors([null]);setDraft(emptyHistoryFilters);setAdvanced(false);}
  useEffect(()=>{setOpen(false);clear();},[scopeHash]);
  function resetResult(){op.cancel();setResult(null);setApplied(null);setCursors([null]);}
  async function listing(){const c=op.start();setResult(null);setApplied(null);setCursors([null]);setArchives(null);try{const a=parseHistoryListing(await request('/status',c.signal),data.root);if(c.signal.aborted)return;setArchives(a);setSelected(a[0]?.archive_id??'');setTable(a[0]?.tables[0]??'');}catch(e){op.fail(e,c);}finally{op.finish(c);}}
  async function search(f:HistoryFilters,after:number|null,newCursors:(number|null)[]){if(!archive||!table||f.first&&f.last&&f.first>f.last)return;const c=op.start();setResult(null);try{const payload={archive_id:archive.archive_id,table,limit,after,...filterPayload(f,data.root)};const next=parseHistoryPage(await request('/history',c.signal,payload),archive.archive_id,table,after,f.order,data.root);if(c.signal.aborted)return;setResult(next);setApplied({...f});setCursors(newCursors);}catch(e){op.fail(e,c);setApplied(null);setCursors([null]);}finally{op.finish(c);}}
  const field=(k:keyof HistoryFilters,v:string)=>{resetResult();setDraft(old=>({...old,[k]:v}));};
  const invalidDate=!!(draft.first&&draft.last&&draft.first>draft.last);
  return <section className='st-block st-archive' aria-label='История старого бота Telegram'>
    <div className='st-section-head'><h2>История Telegram</h2><span className='st-pill'>Архив · только чтение</span></div>
    <p>События старого бота отделены от действующего журнала. Они не меняют баланс или учёт. {!data.root&&"Показаны только разрешённые записи текущего сервера. Для другого сервера переключите сервер приложения."}</p>
    <button type='button' aria-expanded={open} onClick={()=>{if(open)clear();setOpen(!open);}}>{open?'Скрыть историю Telegram':'Открыть историю Telegram'}</button>
    {open&&<><button className='st-primary st-archive-load' type='button' disabled={op.busy} onClick={()=>void listing()}>{archives?'Обновить список архивов':'Загрузить историю'}</button>
      {op.busy&&<p role='status' className='st-muted'>Загрузка…</p>}{op.error&&<p role='alert' className='st-error'>{op.error}</p>}
      {archives&&(!archives.length?<p className='st-muted'>Принятых архивов пока нет.</p>:<>
        <form className='st-archive-filters' onSubmit={e=>{e.preventDefault();void search(draft,null,[null]);}}>
          <label className='st-archive-field'>Архив<select disabled={op.busy} value={selected} onChange={e=>{resetResult();const a=archives.find(a=>a.archive_id===e.target.value);setSelected(e.target.value);setTable(a?.tables[0]??'');}}>{archives.map((a,i)=><option key={a.archive_id} value={a.archive_id}>Принятый архив {i+1}</option>)}</select></label>
          <label className='st-archive-field'>Раздел истории<select disabled={op.busy} value={table} onChange={e=>{resetResult();setTable(e.target.value);}}>{archive?.tables.map(t=><option key={t} value={t}>{archiveLabel(t)}</option>)}</select></label>
          <label className='st-archive-field'>Поиск<input maxLength={200} value={draft.query} onChange={e=>field('query',e.target.value)} placeholder='Ник, действие, текст…'/></label>
          <label className='st-archive-field'>Сервер<select value={draft.server} onChange={e=>field('server',e.target.value)}><option value=''>Все доступные</option>{scopes.map(s=><option key={s}>{s}</option>)}{data.root&&<option value='unmapped'>Не сопоставлены</option>}</select></label>
          <button type='button' aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{advanced?'Скрыть дополнительные фильтры':'Дополнительные фильтры'}</button>
          {advanced&&<div className='st-archive-advanced'>
            <label className='st-archive-field'>С даты<input type='date' value={draft.first} onChange={e=>field('first',e.target.value)}/></label>
            <label className='st-archive-field'>По дату<input type='date' value={draft.last} onChange={e=>field('last',e.target.value)}/></label>
            <label className='st-archive-field'>Ник сотрудника<input value={draft.nick} maxLength={64} onChange={e=>field('nick',e.target.value)}/></label>
            <label className='st-archive-field'>Ник игрока<input value={draft.target_nick} maxLength={64} onChange={e=>field('target_nick',e.target.value)}/></label>
            <label className='st-archive-field'>Тип записи<input value={draft.kind} maxLength={64} onChange={e=>field('kind',e.target.value)} placeholder='proof, weekly…'/></label>
            <label className='st-archive-field'>Статус<select value={draft.status} onChange={e=>field('status',e.target.value)}><option value=''>Любой</option><option value='pending'>На рассмотрении</option><option value='approved'>Одобрено</option><option value='rejected'>Отклонено</option><option value='closed'>Закрыто</option></select></label>
            <label className='st-archive-field'>Пункт правила<input value={draft.rule} maxLength={64} onChange={e=>field('rule',e.target.value)}/></label>
            <label className='st-archive-field'>Порядок<select value={draft.order} onChange={e=>field('order',e.target.value)}><option value='desc'>С конца архива</option><option value='asc'>С начала архива</option></select></label>
          </div>}
          {invalidDate&&<p role='alert' className='st-error'>Конец периода раньше начала.</p>}
          <div className='st-archive-actions'><button type='submit' className='st-primary' disabled={op.busy||!table||invalidDate}>Найти записи</button><button type='button' onClick={()=>{resetResult();setDraft(emptyHistoryFilters);}}>Сбросить фильтры</button></div>
        </form>
        {result&&<div className='st-archive-results'><small>Страница {cursors.length} · {result.rows.length} записей</small>{result.rows.length?result.rows.map(row=><ArchiveRow key={row.index} row={row}/>):<p className='st-muted'>{result.next_after!==null?'На этой странице совпадений нет. Продолжите поиск кнопкой «Далее».':'Нет записей по заданным фильтрам и доступным профилям.'}</p>}
          {applied&&<div className='st-archive-pager'><button type='button' disabled={op.busy||cursors.length<=1} onClick={()=>{const prev=cursors.slice(0,-1);void search(applied,prev[prev.length-1],prev);}}>Назад</button><span>Страница {cursors.length}</span><button type='button' disabled={op.busy||result.next_after===null} onClick={()=>void search(applied,result.next_after,[...cursors,result.next_after])}>Далее</button></div>}
        </div>}
      </>)}
    </>}
  </section>;
}
