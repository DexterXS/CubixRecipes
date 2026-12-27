import { useEffect,useRef,useState } from 'react';
import { downloadTxt,exportNicks,loadNicks } from './api';
import { DEFAULT_FILTERS,formatDate,validationError,type NickFilters,type NickPage,type NickRecord } from './model';
import NickFiltersPanel from './NickFiltersPanel';
import './nicks.css';

function NickRow({nick}:{nick:NickRecord}) {
  return <details className="nicks-row">
    <summary><strong>{nick.nickname}</strong><span>{nick.servers||'—'}</span><span>{formatDate(nick.last_online_at)}</span></summary>
    <dl><div><dt>Первое наблюдение</dt><dd>{formatDate(nick.first_seen_at)}</dd></div>
      <div><dt>Последнее наблюдение</dt><dd>{formatDate(nick.last_seen_at)}</dd></div>
      <div><dt>Добавлен</dt><dd>{formatDate(nick.created_at)}</dd></div>
      <div><dt>Обновлён</dt><dd>{formatDate(nick.updated_at)}</dd></div>
      <div><dt>Источник</dt><dd>{nick.has_real_activity_data===true?'Реальные наблюдения':nick.has_real_activity_data===false?'Старая база':'Неизвестен'}</dd></div>
    </dl>
  </details>;
}
export default function NickDirectory({canExport=false}:{canExport?:boolean}){
  const [draft,setDraft]=useState({...DEFAULT_FILTERS});
  const [applied,setApplied]=useState({...DEFAULT_FILTERS});
  const [items,setItems]=useState<NickRecord[]>([]);
  const [page,setPage]=useState<NickPage|null>(null);
  const [total,setTotal]=useState<number|null>(null);
  const [error,setError]=useState('');
  const [filterError,setFilterError]=useState('');
  const [busy,setBusy]=useState(true);
  const [exporting,setExporting]=useState(false);
  const [revision,setRevision]=useState(0);
  const req=useRef<AbortController|null>(null);
  const exportReq=useRef<AbortController|null>(null);
  const dirty=JSON.stringify(draft)!==JSON.stringify(applied);
  function fetchPage(f:NickFilters,after=''){
    req.current?.abort();const controller=new AbortController();req.current=controller;
    setBusy(true);setError('');
    if(!after){setPage(null);setItems([]);setTotal(null);}
    loadNicks(f,after,controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setPage(result);
      if(typeof result.total_matching==='number')setTotal(result.total_matching);
      setItems(prev=>after?[...prev,...result.items.filter(n=>!prev.some(p=>p.nickname_key===n.nickname_key))]:result.items);
    }).catch(error=>{if(!controller.signal.aborted)setError(error instanceof Error?error.message:'Не удалось получить ники.');})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
  }
  useEffect(()=>{
    fetchPage(applied);
    return ()=>req.current?.abort();
  },[applied,revision]);
  useEffect(()=>()=>exportReq.current?.abort(),[]);
  useEffect(()=>{if(!canExport)exportReq.current?.abort();},[canExport]);
  function apply(){
    const message=validationError(draft);setFilterError(message);if(message)return;
    setApplied({...draft});
  }
  function reset(){
    setDraft({...DEFAULT_FILTERS});setApplied({...DEFAULT_FILTERS});setFilterError('');
  }
  async function save(){
    if(!canExport||dirty||exporting)return;
    const controller=new AbortController();exportReq.current=controller;
    setExporting(true);setError('');
    try{const x=await exportNicks(applied,controller.signal);if(!controller.signal.aborted)downloadTxt(x.blob,x.filename);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Не удалось выгрузить список.');}
    finally{setExporting(false);}
  }
  return <section className="nicks">
    <header className="nicks-header"><div><span className="nicks-kicker">NICKSYNC · БАЗА ИГРОКОВ</span><h1>Ники</h1><p className="nicks-muted">Поиск по истории наблюдений и серверам. Все даты отображаются в МСК.</p></div>
      {canExport&&<button type="button" className="nicks-export" disabled={dirty||busy||exporting||!page} onClick={save}>{exporting?'Выгружаем…':'↓ Выгрузить TXT'}</button>}</header>
    <NickFiltersPanel value={draft} onChange={v=>{setDraft(v);setFilterError('')}} onApply={apply} onReset={reset} dirty={dirty} busy={busy||exporting}/>
    {filterError&&<p role="alert" className="nicks-error">{filterError}</p>}
    {error&&<div role="alert" className="nicks-error">{error}<button type="button" disabled={busy} onClick={()=>setRevision(v=>v+1)}>Обновить</button></div>}
    <div className="nicks-results-head">
      <div aria-live="polite"><strong>{items.length}</strong> показано{total!==null&&<> из <strong>{total}</strong></>}{busy&&<span className="nicks-muted"> · Загрузка…</span>}</div>
      {canExport&&<small className="nicks-muted">TXT — весь результат по применённым фильтрам, один ник на строку.</small>}
    </div>
    <div className="nicks-results">
      {items.length>0&&<div className="nicks-columns"><span>Ник</span><span>Последний сервер</span><span>Последний онлайн (МСК)</span></div>}
      {items.map(nick=><NickRow key={nick.nickname_key||nick.nickname} nick={nick}/>)}
      {!busy&&items.length===0&&!error&&<p className="nicks-empty">Ничего не найдено</p>}
    </div>
    {page?.has_more&&page.next_cursor&&<button className="nicks-more" type="button" disabled={busy||dirty} onClick={()=>fetchPage(applied,page.next_cursor!)}>{busy?'Загрузка…':'Показать ещё'}</button>}
    {page&&!page.has_more&&items.length>0&&<p className="nicks-muted nicks-end">Все найденные записи показаны</p>}
  </section>;
}
