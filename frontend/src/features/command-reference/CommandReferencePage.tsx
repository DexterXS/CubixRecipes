import { useEffect, useMemo, useRef, useState } from 'react';
import { blankEntry, filterCommands, getParameters, hasDangerousOperation, parseImport, type CommandCatalog, type CommandEntry, type CommandFilters, type ReferenceStatus, type ReferenceScope } from './commandReferenceModel';
import { changeCommandCatalog, loadCommandCatalog } from './commandReferenceApi';
import './commandReference.css';

const STATUS_LABELS:Record<ReferenceStatus,string>={log:'Из лога',documented:'Из справочника',review:'Проверить',archive:'Архив',verified:'Проверено'};
const SCOPE_LABELS:Record<ReferenceScope,string>={unknown:'Не уточнён',pc:'HiTech PC',mobile:'HiTech Mobile',both:'Оба сервера'};
const DEFAULT_FILTERS:CommandFilters={query:'',category:'',status:'active',scope:'all',favoritesOnly:false};
const PAGE_SIZE=35;
const errorText=(error:unknown)=>error instanceof Error?error.message:String(error);

function readFavorites(key:string):Set<string> {
  try {const v=JSON.parse(localStorage.getItem(key)??'[]');return new Set(Array.isArray(v)?v.filter(x=>typeof x==='string'):[]);}
  catch{return new Set();}
}
function csvLines(s:string){return s.split('\n').map(x=>x.trim()).filter(Boolean)}
function saveFile(filename:string,value:unknown) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function CommandReferencePage({canEdit,userKey}:{canEdit:boolean;userKey:string}) {
  const [catalog,setCatalog]=useState<CommandCatalog|null>(null);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const [filters,setFilters]=useState<CommandFilters>(DEFAULT_FILTERS),[visible,setVisible]=useState(PAGE_SIZE);
  const [opened,setOpened]=useState(''),[editing,setEditing]=useState<CommandEntry|null>(null);
  const favoriteKey='cubix.command-reference.favorites.'+userKey;
  const [favorites,setFavorites]=useState(()=>readFavorites(favoriteKey));
  const [imported,setImported]=useState<CommandEntry[]|null>(null);
  const search=useRef<HTMLInputElement>(null),file=useRef<HTMLInputElement>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;void reload();return()=>{mounted.current=false}},[]);
  useEffect(()=>{setFavorites(readFavorites(favoriteKey))},[favoriteKey]);
  useEffect(()=>{const handler=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key==='k'){event.preventDefault();search.current?.focus();}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[]);
  async function reload() {
    setBusy(true);setError('');try {const next=await loadCommandCatalog();if(mounted.current)setCatalog(next)}catch(e){if(mounted.current)setError(errorText(e))}
    finally{if(mounted.current)setBusy(false)}
  }
  function filter<K extends keyof CommandFilters>(key:K,value:CommandFilters[K]) {setFilters(f=>({...f,[key]:value}));setVisible(PAGE_SIZE)}
  function toggleFavorite(id:string) {
    const next=new Set(favorites);if(next.has(id))next.delete(id);else next.add(id);setFavorites(next);
    try{localStorage.setItem(favoriteKey,JSON.stringify([...next]))}catch{/* optional local preference */}
  }
  async function copy(value:string) {
    try{
      if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {const input=document.createElement('textarea');input.value=value;document.body.appendChild(input);input.select();try{if(!document.execCommand('copy'))throw new Error('copy')}finally{input.remove()}}
      setNotice('Скопировано. Команда не выполнялась.');
    }catch{setNotice('Копирование недоступно. Выделите текст вручную.')}
  }
  async function mutate(action:'upsert'|'archive'|'merge',value:CommandEntry|CommandEntry[]|string) {
    if(!catalog||busy||!canEdit)return;
    setBusy(true);setError('');setNotice('');
    try {
      const updated=await changeCommandCatalog(catalog.revision,action,value);
      if(!mounted.current)return;
      setCatalog(updated);setEditing(null);setImported(null);
      setNotice('Сохранено в облаке · ревизия '+updated.revision);
    }catch(e){if(mounted.current)setError(errorText(e))}
    finally{if(mounted.current)setBusy(false)}
  }
  const categories=useMemo(()=>[...new Set((catalog?.entries??[]).map(e=>e.category))].sort((a,b)=>a.localeCompare(b,'ru')),[catalog]);
  const filtered=useMemo(()=>filterCommands(catalog?.entries??[],filters,favorites),[catalog,filters,favorites]);
  const counts=useMemo(()=>{
    const entries=catalog?.entries??[];return {active:entries.filter(e=>e.status!=='archive').length,review:entries.filter(e=>e.status==='review').length,archive:entries.filter(e=>e.status==='archive').length,verified:entries.filter(e=>e.status==='verified').length};
  },[catalog]);
  function beginEdit(e:CommandEntry){setEditing({...e,examples:[...e.examples],sources:[...e.sources]});setError('');setNotice('')}
  async function readImport(f?:File) {
    if(!f)return;
    setError('');try{if(f.size>8_000_000)throw new Error('Файл больше 8 МБ.');const next=parseImport(JSON.parse(await f.text()));setImported(next)}
    catch(e){setError(errorText(e))}finally{if(file.current)file.current.value=''}
  }
  const existingIds=new Set(catalog?.entries.map(e=>e.id)??[]);
  return <section className="cmdref" aria-label="Справочник команд">
    <div className="cmdref-head">
      <div><p className="cmdref-eyebrow">CUBIXWORLD · HI TECH</p><h1>Команды</h1><p className="cmdref-muted">Справочник и примеры для персонала. Не выполняет команды в игре.</p></div>
      <div className="cmdref-actions">
        <button type="button" className="cmdref-button" disabled={busy} onClick={()=>void reload()}>Обновить</button>
        {catalog&&<button type="button" className="cmdref-button" onClick={()=>saveFile('CubixAdmin-reference.json',catalog)}>Экспорт JSON</button>}
        {canEdit&&catalog&&<><button type="button" className="cmdref-button" disabled={busy} onClick={()=>file.current?.click()}>Импорт</button><button type="button" className="cmdref-primary" disabled={busy} onClick={()=>beginEdit(blankEntry())}>+ Команда</button></>}
        <input hidden ref={file} type="file" accept=".json,application/json" onChange={event=>void readImport(event.target.files?.[0])}/>
      </div>
    </div>
    {error&&<div className="cmdref-error" role="alert">{error} <button type="button" disabled={busy} onClick={()=>void reload()}>Перечитать</button></div>}
    {notice&&<p className="cmdref-notice" role="status">{notice}</p>}
    {!catalog?<p role="status" className="cmdref-muted">{busy?'Загрузка базы…':'Справочник не загружен.'}</p>:<>
      {editing&&canEdit?<CommandEditForm key={editing.id} value={editing} categories={categories} busy={busy} onChange={setEditing} onCancel={()=>setEditing(null)} onSave={e=>void mutate('upsert',e)}/>:<>
        <div className="cmdref-summary">
          <button type="button" className={filters.status==='active'?'selected':''} onClick={()=>filter('status','active')}><strong>{counts.active}</strong><span>В справочнике</span></button>
          <button type="button" className={filters.status==='verified'?'selected':''} onClick={()=>filter('status','verified')}><strong>{counts.verified}</strong><span>Проверено в игре</span></button>
          <button type="button" className={filters.status==='review'?'selected':''} onClick={()=>filter('status','review')}><strong>{counts.review}</strong><span>Требуют проверки</span></button>
          <button type="button" className={filters.status==='archive'?'selected':''} onClick={()=>filter('status','archive')}><strong>{counts.archive}</strong><span>Архив</span></button>
        </div>
        <div className="cmdref-toolbar">
          <label className="cmdref-search"><span className="sr-only">Поиск команд</span><input ref={search} value={filters.query} placeholder="Команда, мод, действие, аргумент…" onChange={e=>filter('query',e.target.value)}/><small>Ctrl K</small></label>
          <label className="cmdref-select"><span>Раздел</span><select value={filters.category} onChange={e=>filter('category',e.target.value)}><option value="">Все разделы</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
          <label className="cmdref-select"><span>Статус</span><select value={filters.status} onChange={e=>filter('status',e.target.value as CommandFilters['status'])}><option value="active">Без архива</option><option value="all">Все</option>{Object.entries(STATUS_LABELS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <label className="cmdref-select"><span>Сервер</span><select value={filters.scope} onChange={e=>filter('scope',e.target.value as CommandFilters['scope'])}><option value="all">Все</option>{Object.entries(SCOPE_LABELS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
          <button type="button" aria-pressed={filters.favoritesOnly} className={'cmdref-button '+(filters.favoritesOnly?'selected':'')} onClick={()=>filter('favoritesOnly',!filters.favoritesOnly)}>☆ Избранное</button>
          <button type="button" className="cmdref-button" onClick={()=>{setFilters(DEFAULT_FILTERS);setVisible(PAGE_SIZE)}}>Сброс</button>
        </div>
        <div className="cmdref-results-head"><span>Найдено: <b>{filtered.length}</b></span><span className="cmdref-muted">Общая база · ревизия {catalog.revision}</span></div>
        <div className="cmdref-list">
          {filtered.slice(0,visible).map(e=><article key={e.id} className={'cmdref-card '+(opened===e.id?'open':'')}>
            <div className="cmdref-card-main">
              <button type="button" className="cmdref-open" aria-expanded={opened===e.id} onClick={()=>setOpened(opened===e.id?'':e.id)}>
                <span className="cmdref-card-meta"><span>{e.category}{e.subcategory?' / '+e.subcategory:''}</span><span className={'cmdref-status status-'+e.status}>{STATUS_LABELS[e.status]}</span>{e.kind==='examples'&&<span className="cmdref-tag">Примеры</span>}{e.scope!=='unknown'&&<span className="cmdref-tag">{SCOPE_LABELS[e.scope]}</span>}</span>
                <code>{e.command}</code><span className="cmdref-description">{e.description}</span>
              </button>
              <div className="cmdref-card-actions"><button type="button" className={'cmdref-favorite '+(favorites.has(e.id)?'is-favorite':'')} aria-label={favorites.has(e.id)?'Убрать из избранного':'В избранное'} aria-pressed={favorites.has(e.id)} onClick={()=>toggleFavorite(e.id)}>{favorites.has(e.id)?'★':'☆'}</button>{e.kind!=='examples'&&<button type="button" className="cmdref-button" onClick={()=>void copy(e.command)}>Копировать</button>}<button type="button" className="cmdref-button" onClick={()=>setOpened(opened===e.id?'':e.id)}>{opened===e.id?'Скрыть':'Подробнее'}</button></div>
            </div>
            {opened===e.id&&<CommandDetails entry={e} canEdit={canEdit} onCopy={copy} onEdit={()=>beginEdit(e)} onArchive={()=>{if(window.confirm('Перенести карточку в архив?'))void mutate('archive',e.id)}}/>}
          </article>)}
          {!filtered.length&&<div className="cmdref-empty"><strong>Ничего не найдено</strong><p>Попробуйте другой запрос или снимите фильтры.</p></div>}
        </div>
        {filtered.length>visible&&<button type="button" className="cmdref-more" onClick={()=>setVisible(n=>n+PAGE_SIZE)}>Показать ещё {Math.min(PAGE_SIZE,filtered.length-visible)}</button>}
        <details className="cmdref-audit"><summary>Источники и качество данных</summary><p>{catalog.audit.source} · {catalog.audit.sourceDate}. Исходных строк: {catalog.audit.rawRows}; объединённых строк-примеров: {catalog.audit.groupedRows}; точных дублей: {catalog.audit.exactDuplicates}. {catalog.audit.adminToolsSyntaxMatched ? `AdminTools: сверено ${catalog.audit.adminToolsSyntaxMatched} сигнатуры с отдельным лог-справочником.` : ''}</p><p>«Лог» означает исторически подтверждённый синтаксис, не работу на текущем сервере. «Из справочника» означает наличие описания в исходнике. «Проверено» ставится только после ручной проверки на выбранном сервере. Старые примеры и архив не следует запускать без сверки.</p><p>Карточки хранятся в общей облачной базе. Импорт объединяет по ID, не удаляет отсутствующие карточки, а устаревшие ревизии отклоняются.</p></details>
      </>}
      {canEdit&&imported&&<div className="cmdref-import" role="region" aria-label="Предпросмотр импорта">
        <strong>Импорт: {imported.length} карточек</strong><p>Обновятся {imported.filter(x=>existingIds.has(x.id)).length}, добавятся {imported.filter(x=>!existingIds.has(x.id)).length}. Остальные останутся без изменений. Дубли синтаксиса отклоняются.</p>
        <button type="button" className="cmdref-button" onClick={()=>setImported(null)}>Отмена</button> <button className="cmdref-primary" disabled={busy} onClick={()=>void mutate('merge',imported)}>Объединить и сохранить</button>
      </div>}
    </>}
  </section>;
}
function CommandDetails({entry:e,canEdit,onCopy,onEdit,onArchive}:{entry:CommandEntry;canEdit:boolean;onCopy:(s:string)=>Promise<void>;onEdit:()=>void;onArchive:()=>void}) {
  const [showAll,setShowAll]=useState(false),[exampleQuery,setExampleQuery]=useState('');
  const params=e.kind==='examples'?[]:getParameters(e.command);
  const examples=e.examples.filter(x=>x.toLocaleLowerCase().includes(exampleQuery.toLocaleLowerCase()));
  return <div className="cmdref-details">
    {(e.status!=='verified'||hasDangerousOperation(e.command))&&<p className="cmdref-warning">{e.status!=='verified'?'Не подтверждено после вайпа. Сверьте справку на нужном сервере. ':''}{hasDangerousOperation(e.command)?'Изменяет состояние или может быть необратимой: проверьте параметры.':''}</p>}
    <div className="cmdref-detail-grid"><div><h3>Как работает</h3><p>{e.description}</p>{e.notes&&<p className="cmdref-pre">{e.notes}</p>}</div><div><h3>Где применимо</h3><p>{SCOPE_LABELS[e.scope]} · {STATUS_LABELS[e.status]}{e.verifiedAt?' · '+e.verifiedAt:''}</p>{params.length>0&&<><h3>Параметры</h3><dl className="cmdref-params">{params.map((p,i)=><div key={i}><dt><code>{p.token}</code>{p.optional?' (необяз.)':''}</dt><dd>{p.hint}</dd></div>)}</dl></>}</div></div>
    {e.examples.length>0&&<div><h3>Исторические примеры ({e.examples.length})</h3><p className="cmdref-muted">Могут содержать старые ID, имена игроков, значения или неполный синтаксис. Проверяйте перед копированием.</p>{e.examples.length>8&&<input className="cmdref-example-search" aria-label="Поиск примеров" placeholder="Поиск по примерам" value={exampleQuery} onChange={event=>setExampleQuery(event.target.value)}/>}
      {examples.slice(0,showAll?examples.length:8).map((x,i)=><div className="cmdref-example" key={i}><code>{x}</code><button className="cmdref-button" type="button" onClick={()=>void onCopy(x)}>Копировать</button></div>)}
      {examples.length>8&&<button type="button" className="cmdref-button" onClick={()=>setShowAll(!showAll)}>{showAll?'Свернуть':'Все примеры ('+examples.length+')'}</button>}
    </div>}
    <details className="cmdref-sources"><summary>Источники ({e.sources.length})</summary><ul>{e.sources.map((s,i)=><li key={i}>{s}</li>)}</ul></details>
    {canEdit&&<div className="cmdref-edit-buttons"><button type="button" className="cmdref-primary" onClick={onEdit}>Редактировать</button>{e.status!=='archive'&&<button type="button" className="cmdref-button" onClick={onArchive}>В архив</button>}</div>}
  </div>
}
function CommandEditForm({value:e,categories,busy,onChange,onSave,onCancel}:{value:CommandEntry;categories:string[];busy:boolean;onChange:(e:CommandEntry)=>void;onSave:(e:CommandEntry)=>void;onCancel:()=>void}) {
  const update=<K extends keyof CommandEntry>(key:K,value:CommandEntry[K])=>onChange({...e,[key]:value});
  const [exampleText,setExampleText]=useState(e.examples.join('\n'));
  const [sourceText,setSourceText]=useState(e.sources.join('\n'));
  return <form className="cmdref-form" onSubmit={event=>{event.preventDefault();const examples=csvLines(exampleText);onSave({...e,examples,exampleWarnings:examples,sources:csvLines(sourceText)})}}>
    <h2>Карточка команды</h2>
    <label>Команда или шаблон<input autoFocus required value={e.command} onChange={event=>update('command',event.target.value)}/></label>
    <label>Что делает<textarea required rows={3} value={e.description} onChange={event=>update('description',event.target.value)}/></label>
    <div className="cmdref-form-grid"><label>Раздел<input required list="cmdref-categories" value={e.category} onChange={event=>update('category',event.target.value)}/><datalist id="cmdref-categories">{categories.map(c=><option key={c} value={c}/>)}</datalist></label><label>Подраздел<input value={e.subcategory} onChange={event=>update('subcategory',event.target.value)}/></label></div>
    <div className="cmdref-form-grid"><label>Статус<select value={e.status} onChange={event=>update('status',event.target.value as ReferenceStatus)}>{Object.entries(STATUS_LABELS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Сервер<select value={e.scope} onChange={event=>update('scope',event.target.value as ReferenceScope)}>{Object.entries(SCOPE_LABELS).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Тип<select value={e.kind} onChange={event=>update('kind',event.target.value as CommandEntry['kind'])}><option value="command">Команда</option><option value="inferred">Предполагаемый шаблон</option><option value="examples">Группа примеров</option></select></label>{e.status==='verified'&&<label>Дата проверки<input required type="date" value={e.verifiedAt} onChange={event=>update('verifiedAt',event.target.value)}/></label>}</div>
    <label>Подробности и ограничения<textarea rows={5} value={e.notes} onChange={event=>update('notes',event.target.value)}/></label>
    <label>Примеры (один на строку)<textarea rows={5} value={exampleText} onChange={event=>setExampleText(event.target.value)}/></label>
    <label>Источники (один на строку)<textarea rows={3} value={sourceText} onChange={event=>setSourceText(event.target.value)}/></label>
    <p className="cmdref-muted">Режим «Проверено» только для действительно проверенных команд, с выбранным сервером и датой. Сохранение обновляет справочник, не сервер Minecraft.</p>
    <div className="cmdref-edit-buttons"><button type="button" className="cmdref-button" onClick={onCancel} disabled={busy}>Отмена</button><button type="submit" className="cmdref-primary" disabled={busy||(e.status==='verified'&&e.scope==='unknown')}>Сохранить</button></div>
  </form>
}
