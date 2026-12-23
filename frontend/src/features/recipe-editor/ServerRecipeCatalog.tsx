import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ItemSprite } from '../icons/ItemSprite';
import { listServerRecipes, readServerRecipeDetail, readServerRecipeStatus,readServerRecipeEditorPreview,type ServerRecipeEditorPreview, type ServerRecipeDetail, type ServerRecipeIngredient, type ServerRecipeList, type ServerRecipeListItem, type ServerRecipeStatus, type ServerRecipeSummary, type ServerStack } from '../../services/api/serverRecipes';
import './ServerRecipeCatalog.css';

type Shared = { english?: boolean; resolveOutputTitle?: (raw: string) => string; renderOutputIcon?: (raw: string, iconUrl?: string | null, title?: string) => ReactNode };
type Props = Shared & { serverId: string; onCount?: (count: number | null) => void; onOpenInEditor?: (preview:ServerRecipeEditorPreview)=>boolean|Promise<boolean> };
const PAGE = 30;
const num = (n: number) => n.toLocaleString('ru-RU');
const failure = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);
const sourceLabel = (source: string, english?: boolean) => source === 'minecraft:crafting' ? (english ? 'Crafting table' : 'Верстаки') : source === 'minecraft:smelting' ? (english ? 'Furnaces' : 'Печи') : source;
const layoutLabel = (layout: string, english?: boolean) => {
  const names: Record<string, [string,string]> = { shaped: ['Форменный','Shaped'], shapeless: ['Бесформенный','Shapeless'], custom: ['Особый','Custom'], smelting: ['Переплавка','Smelting'] };
  return names[layout]?.[english ? 1 : 0] || layout || (english ? 'Unknown' : 'Неизвестно');
};
function stackRaw(stack: ServerStack) {
  // The compressed NBT is an opaque game snapshot, not CT SNBT.
  // Never synthesize a concrete script raw variant by guessing that data.
  return `<${stack.delegate}${stack.damage === 32767 ? ':*' : stack.damage ? ':' + stack.damage : ''}>`;
}
function stackTitle(stack: ServerStack, resolve?: Shared['resolveOutputTitle']) {
  const raw = stackRaw(stack);
  const lookup = stack.damage===32767 ? `<${stack.delegate}>` : raw;
  const title = resolve?.(lookup);
  return title && title !== lookup && title !== raw ? title : raw;
}
function iconRaw(stack:ServerStack){return stack.damage===32767 ? `<${stack.delegate}>` : stackRaw(stack);}
function outputsOf(recipe: ServerRecipeSummary) {
  if (recipe.outputs?.length) return recipe.outputs.filter(output => output.stack?.delegate);
  return recipe.result?.delegate ? [{ stack: recipe.result }] : [];
}
function missingLabel(recipe: ServerRecipeListItem, english?: boolean) {
  if (recipe.has_detail) return english ? 'Composition stored' : 'Состав сохранён';
  return recipe.detailsAvailable ? (english ? 'Composition not saved' : 'Состав не загружен') : (english ? 'Composition not exposed' : 'Состав недоступен');
}
function timeLabel(value?: string | number | null, english?: boolean) {
  if (!value) return english ? 'Unknown date' : 'Дата неизвестна';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(english ? 'en-GB' : 'ru-RU');
}
function StackPreview({ stack, english, resolveOutputTitle, renderOutputIcon, chance }: Shared & { stack: ServerStack; chance?: number }) {
  const raw = stackRaw(stack);
  const name = stackTitle(stack, resolveOutputTitle);
  return <div className="server-recipe-stack" title={raw}>
    <span className="recipe-catalog-icon" aria-hidden="true">{renderOutputIcon?.(iconRaw(stack), undefined, name) ?? <ItemSprite alt="" fallback={<span>?</span>} />}</span>
    <div><strong>{name}{stack.count !== undefined && stack.count>0 ? ` ×${stack.count}` : stack.count===0 ? (english ? ' · dynamic count' : ' · динамический результат') : ''}</strong>
      {name !== raw && <code>{raw}</code>}
      <small>{stack.tag ? (english ? 'NBT stored · base icon' : 'NBT сохранён · базовая иконка') : ''}{chance !== undefined && chance !== 1 ? ` · ${chance * 100}%` : ''}</small>
    </div>
  </div>;
}
function AlternativeStacks({ alternatives, ...shared }: Shared & { alternatives: ServerStack[] }) {
  const [expanded,setExpanded] = useState(false);
  return <>
    {alternatives.slice(0,expanded?alternatives.length:2).map((stack,index) => <StackPreview key={index} stack={stack} {...shared}/>)}
    {alternatives.length>2 && <button className="ghost-button server-recipe-more" type="button" aria-expanded={expanded} onClick={()=>setExpanded(value=>!value)}>
      {expanded ? (shared.english?'Show fewer':'Свернуть варианты') : (shared.english?`+ ${alternatives.length-2} alternatives`:`+ ${alternatives.length-2} вариантов`)}
    </button>}
  </>;
}
function Ingredients({ entries, width, height, layout, ...shared }: Shared & { entries: Array<ServerRecipeIngredient | null>; width?: number; height?: number; layout: string }) {
  const english = shared.english;
  const exactGrid = layout === 'shaped' && Number.isInteger(width) && Number.isInteger(height) && width! > 0 && height! > 0 && width! <= 18 && height! <= 18 && width! * height! === entries.length;
  return <section>
    <h3>{english ? 'Ingredients' : 'Состав'}{exactGrid ? ` · ${width}×${height}` : ''}</h3>
    {!exactGrid && <p className="server-recipe-muted">{english ? 'List in the order reported by the server; no invented slots.' : 'Список в порядке сервера, без вымышленных ячеек.'}</p>}
    <div className={`server-recipe-ingredients${exactGrid ? ' server-recipe-grid' : ''}`} style={exactGrid ? { gridTemplateColumns: `repeat(${width},minmax(0,1fr))` } : undefined}>
      {entries.map((ingredient,index) => ingredient === null ? (exactGrid ? <div key={index} className="server-recipe-slot empty" aria-label={english ? 'Empty slot' : 'Пустая ячейка'}>—</div> : null) :
        <div className="server-recipe-slot" key={index}>
          <div className="server-recipe-slot-label">#{index + 1}{ingredient.consumed === false ? (english ? ' · kept' : ' · не расходуется') : ''}</div>
          {ingredient.alternatives?.length ? <AlternativeStacks alternatives={ingredient.alternatives} {...shared}/> : null}
          {!!ingredient.fluidAlternatives?.length && <details><summary>{english ? 'Fluid alternatives' : 'Жидкости'} ({ingredient.fluidAlternatives.length})</summary><pre>{JSON.stringify(ingredient.fluidAlternatives,null,2)}</pre></details>}
          {!ingredient.alternatives?.length && !ingredient.fluidAlternatives?.length && <span className="server-recipe-muted">{english ? 'Ingredient not disclosed' : 'Ингредиент не раскрыт'}</span>}
          {(ingredient.alternatives?.length ?? 0) > 1 && <small className="server-recipe-muted">{english ? 'One of the alternatives' : 'Один из вариантов'}</small>}
        </div>)}
    </div>
  </section>;
}
function SnapshotDetail({ item, serverId, onClose, onOpenInEditor, ...shared }: Shared & { item: ServerRecipeListItem; serverId: string; onClose: () => void; onOpenInEditor?:Props['onOpenInEditor'] }) {
  const [detail, setDetail] = useState<ServerRecipeDetail | null>(null);
  const [preview,setPreview] = useState<ServerRecipeEditorPreview|null>(null);
  const [previewError,setPreviewError] = useState('');
  const [opening,setOpening] = useState(false);
  const [error,setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);
  const english = shared.english;
  useEffect(() => {
    closeRef.current?.focus();
    const controller = new AbortController();
    void readServerRecipeDetail(serverId,item.run_id,item.id,controller.signal).then(value => {
      if (!controller.signal.aborted) {
        if (value.run_id === item.run_id && value.id === item.id) setDetail(value);
        else setError(english ? 'Snapshot identity changed. Close and reopen.' : 'Снимок изменился. Закройте и откройте рецепт заново.');
      }
    }).catch(reason => { if (!controller.signal.aborted) setError(failure(reason)); });
    return () => controller.abort();
  },[serverId,item.run_id,item.id]);
  useEffect(()=>{
    if(!onOpenInEditor||!(detail?.has_detail??item.has_detail))return;
    const controller=new AbortController();
    void readServerRecipeEditorPreview(serverId,item.run_id,item.id,controller.signal).then(result=>{
      if(!controller.signal.aborted){
        if(result.server_id===serverId&&result.run_id===item.run_id&&result.id===item.id)setPreview(result);
        else setPreviewError(english?'Snapshot identity changed.':'Идентификатор снимка изменился.');
      }
    }).catch(reason=>{if(!controller.signal.aborted)setPreviewError(failure(reason));});
    return()=>controller.abort();
  },[serverId,item.run_id,item.id,detail?.has_detail??item.has_detail,Boolean(onOpenInEditor)]);
  async function openInEditor(){
    if(!preview?.supported||!preview.recipe||!onOpenInEditor||opening)return;
    setOpening(true);setPreviewError('');
    try{if(await onOpenInEditor(preview))onClose();}
    catch(reason){setPreviewError(failure(reason));}
    finally{setOpening(false);}
  }
  const recipe = detail?.detail ?? detail?.summary ?? item;
  const outputs = outputsOf(recipe);
  return createPortal(<div className="server-recipe-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={event => {
    if (event.key === 'Escape') {event.stopPropagation();onClose();}
  }}>
    <article role="dialog" aria-modal="true" aria-label={english ? 'Server recipe snapshot' : 'Рецепт сервера'} className="server-recipe-dialog">
      <header><div><h2>{english ? '📋 Server recipe' : '📋 Рецепт сервера'}</h2><p>{english ? 'Read-only snapshot · editable as a new site copy' : 'Снимок сервера неизменяем; можно открыть новую копию на сайте'}</p></div>
        <button ref={closeRef} type="button" className="ghost-button" aria-label={english ? 'Close' : 'Закрыть'} onClick={onClose}>×</button></header>
      <div className="server-recipe-dialog-meta"><span>{sourceLabel(recipe.source,english)}</span><span>{layoutLabel(recipe.layout,english)}</span>{recipe.station && <code>{recipe.station}</code>}<code>{recipe.id}</code></div>
      <h3>{english ? 'Outputs' : 'Результаты'}</h3>
      {outputs.length ? <div className="server-recipe-output-list">{outputs.map((output,index)=><StackPreview key={index} stack={output.stack} chance={output.chance} {...shared}/>)}</div> : <p className="server-recipe-muted">{english ? 'Server did not expose a result' : 'Сервер не раскрыл результат'}</p>}
      <p className="server-recipe-match" title={detail?.coverage}>{!outputs.length ? (english ? 'Result unavailable; output comparison is impossible.' : 'Результат не раскрыт: сравнить выходы невозможно.') : (detail?.site_output_match_status ?? item.site_output_match_status)==='unavailable' ? (english ? 'Static output unavailable; output comparison is impossible.' : 'Статический результат не раскрыт: сравнить выходы невозможно.') : item.site_output_match ? (english ? 'Matching output exists in site index; recipe equivalence is not proven.' : 'Есть совпадение выхода в каталоге сайта. Это не доказательство одинакового рецепта.') : (english ? 'No matching output in site index; absence is not proof of a missing recipe.' : 'Нет совпадения выхода в каталоге сайта. Это не доказательство отсутствия рецепта.')}</p>
      {error ? <p role="alert" className="recipe-catalog-error">{error}</p> : !detail ? <p role="status">{english ? 'Loading composition…' : 'Загружаю состав…'}</p> :
        detail.detail && Array.isArray(detail.detail.ingredients) ? <>
          <Ingredients entries={detail.detail.ingredients} width={detail.detail.width} height={detail.detail.height} layout={detail.detail.layout} {...shared}/>
          {detail.detail.mirrored !== undefined && <p className="server-recipe-muted">{english ? 'Mirror allowed' : 'Зеркальность'}: {detail.detail.mirrored ? (english ? 'Yes' : 'Да') : (english ? 'No' : 'Нет')}</p>}
          {detail.detail.conditions && Object.keys(detail.detail.conditions as object).length > 0 && <details><summary>{english ? 'Reported conditions' : 'Условия сервера'}</summary><pre>{JSON.stringify(detail.detail.conditions,null,2)}</pre></details>}
        </> : <p className="server-recipe-no-composition">{detail.summary.detailsAvailable ? (english ? 'Recipe composition is not stored in the snapshot yet.' : 'Состав ещё не загружен в снимок.') : (english ? 'This recipe handler does not expose composition.' : 'Обработчик сервера не раскрывает состав этого рецепта.')}</p>}
      {onOpenInEditor&&(detail?.has_detail??item.has_detail)&&<div className="server-recipe-editor-status">
        {previewError?<p role="alert" className="recipe-catalog-error">{previewError}</p>:preview&&!preview.supported?<p className="server-recipe-no-composition">{english?'Cannot transfer safely: ':'Нельзя точно перенести в редактор: '}{english?(preview.reason_en||preview.reason):preview.reason}</p>:!preview?<p className="server-recipe-muted">{english?'Checking editor compatibility…':'Проверяю совместимость с редактором…'}</p>:<p className="server-recipe-muted">{english?'Saving creates a new site recipe or draft. The game snapshot remains unchanged.':'Сохранение создаст новый рецепт сайта или черновик. Серверный оригинал останется неизменным.'}</p>}
      </div>}
      <footer>{onOpenInEditor&&preview?.supported&&preview.recipe&&<button type="button" disabled={opening} onClick={()=>void openInEditor()}>{opening?(english?'Opening…':'Открываю…'):(english?'Open in editor':'Открыть в редакторе')}</button>}<button type="button" className="ghost-button" onClick={onClose}>{english ? 'Close' : 'Закрыть'}</button></footer>
    </article>
  </div>,document.body);
}

export function ServerRecipeCatalog({ serverId, onCount, ...shared }: Props) {
  return <ServerRecipeScope key={serverId} serverId={serverId} onCount={onCount} {...shared}/>;
}
function ServerRecipeScope({ serverId, onCount, onOpenInEditor, ...shared }: Props) {
  const english = shared.english;
  const [status,setStatus] = useState<ServerRecipeStatus|null>(null);
  const [statusError,setStatusError] = useState('');
  const [refresh,setRefresh] = useState(0);
  const [query,setQuery] = useState('');
  const [mod,setMod] = useState('');
  const [source,setSource] = useState('');
  const [missing,setMissing] = useState(false);
  const [page,setPage] = useState(1);
  const [result,setResult] = useState<ServerRecipeList|null>(null);
  const [modSuggestions,setModSuggestions] = useState<Array<{id:string;count:number}>>([]);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState('');
  const [selected,setSelected] = useState<ServerRecipeListItem|null>(null);
  const snapshotKey = status?.sources.map(run=>run.run_id).join('|') || '';
  useEffect(()=>{
    const controller = new AbortController();
    setStatusError(''); setStatus(null); setSelected(null); setResult(null); setLoading(false);
    void readServerRecipeStatus(serverId,controller.signal).then(data=>{
      if(!controller.signal.aborted){if(data.server_id===serverId)setStatus(data);else setStatusError(english?'Server identity changed.':'Идентификатор сервера изменился.');}
    }).catch(reason=>{if(!controller.signal.aborted)setStatusError(failure(reason));});
    return ()=>controller.abort();
  },[serverId,refresh]);
  useEffect(()=>{
    if(!snapshotKey)return;
    const controller = new AbortController();
    setLoading(true);setError('');setResult(null);
    const timer=window.setTimeout(()=>{
      void listServerRecipes(serverId,{q:query.trim(),mod:mod.trim(),source,missingSite:missing,offset:(page-1)*PAGE,limit:PAGE},controller.signal).then(value=>{
        if(!controller.signal.aborted){setResult(value);if(value.mods)setModSuggestions(value.mods);}
      }).catch(reason=>{if(!controller.signal.aborted)setError(failure(reason));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    },query||mod?180:0);
    return()=>{window.clearTimeout(timer);controller.abort();};
  },[serverId,snapshotKey,query,mod,source,missing,page]);
  useEffect(()=>{onCount?.(result?.total ?? null);},[result?.total,onCount]);
  const runTotals=status?.sources.reduce((total,run)=>({received:total.received+run.received,stored:total.stored+run.details_stored,uninspectable:total.uninspectable+run.uninspectable,available:total.available+run.details_available}),{received:0,stored:0,uninspectable:0,available:0});
  const pages=Math.max(1,Math.ceil((result?.total??0)/PAGE));
  return <div className="server-recipe-catalog" aria-label={english?'Server snapshot catalog':'Каталог снимка сервера'}>
    <div className="server-recipe-status">
      <div><strong>{english?'📡 Server snapshot':'📡 Снимок сервера'}</strong><p>{english?'Imported read-only catalog; existing cloud recipes are kept.':'Импортированный каталог только для чтения. Рецепты облака сохраняются.'}</p></div>
      <button type="button" className="ghost-button" onClick={()=>{setPage(1);setRefresh(n=>n+1);}} aria-label={english?'Refresh snapshot':'Обновить снимок'}>↻</button>
    </div>
    {statusError?<p role="alert" className="recipe-catalog-error">{english?'Snapshot unavailable: ':'Снимок недоступен: '}{statusError}</p>:!status?<p role="status">{english?'Checking snapshot…':'Проверяю снимок…'}</p>:status.sources.length===0?
      <div className="recipe-catalog-state">{english?'No published snapshot for this server.':'Для этого сервера ещё нет опубликованного снимка.'}
        {status.runs.filter(run=>!run.complete).map(run=><p key={run.run_id}>{sourceLabel(run.source,english)} · {num(run.received)} / {num(run.expected_total)} {english?'received':'получено'}</p>)}</div>:<>
      <div className="server-recipe-coverage">
        {runTotals && <><span>{english?'Recipes':'Рецептов'}: <b>{num(runTotals.received)}</b></span><span>{english?'Composition stored':'Состав сохранён'}: <b>{num(runTotals.stored)}</b></span><span>{english?'Not exposed':'Не раскрыто сервером'}: <b>{num(runTotals.uninspectable)}</b></span>{runTotals.available>runTotals.stored&&<span>{english?'Not saved':'Не загружено'}: <b>{num(runTotals.available-runTotals.stored)}</b></span>}</>}
        {status.sources.map(run=><small key={run.run_id}>{sourceLabel(run.source,english)} · {english?'Sync':'Снимок'}: {timeLabel(run.finalized_at??run.observed_at,english)}</small>)}
      </div>
      <div className="recipe-catalog-filters server-recipe-filters">
        <label><span>{english?'Search':'Поиск выхода'}</span><input aria-label={english?'Search server recipes':'Поиск рецептов сервера'} value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} placeholder={english?'Output name or ID':'Название или ID'}/></label>
        <label><span>{english?'Mod ID':'Мод результата'}</span><input aria-label={english?'Server recipe mod':'Мод рецепта сервера'} value={mod} onChange={event=>{setMod(event.target.value);setPage(1);}} placeholder="minecraft" list="server-recipe-mod-options"/>
          <datalist id="server-recipe-mod-options">{modSuggestions.map(option=><option key={option.id} value={option.id}>{option.id} ({num(option.count)})</option>)}</datalist></label>
        <label><span>{english?'Source':'Источник'}</span><select aria-label={english?'Server recipe source':'Источник рецептов сервера'} value={source} onChange={event=>{setSource(event.target.value);setPage(1);}}>
          <option value="">{english?'All sources':'Все источники'}</option>{status.sources.map(run=><option key={run.run_id} value={run.source}>{sourceLabel(run.source,english)}</option>)}
        </select></label>
        <label className="server-recipe-missing"><input type="checkbox" checked={missing} onChange={event=>{setMissing(event.target.checked);setPage(1);}}/><span>{english?'No matching output in cloud catalog':'Нет совпадения выхода в облачном каталоге'}</span></label>
      </div>
      <p className="server-recipe-muted" title={status.coverage}>{english?'Output comparison is not proof of identical recipes. Special managers depend on the game MCP.':'Сравниваем только выходы, не состав. Специальные менеджеры доступны лишь при поддержке игрового MCP.'}</p>
      {loading&&<p role="status" className="recipe-catalog-state">{english?'Loading recipes…':'Загружаю рецепты…'}</p>}
      {error&&<p role="alert" className="recipe-catalog-error">{error}</p>}
      {!loading&&!error&&result?.items.length===0&&<p className="recipe-catalog-state">{english?'No recipes found':'Рецептов не найдено'}</p>}
      <div className="recipe-catalog-list">
        {result?.items.map(item=>{
          const output=outputsOf(item)[0]?.stack;
          const resolved=output?stackTitle(output,shared.resolveOutputTitle):'';
          const name=output?(resolved===stackRaw(output)?(english?item.display_en||item.display_ru:item.display_ru||item.display_en)||resolved:resolved):english?'Output not exposed':'Выход не раскрыт';
          const raw=output?stackRaw(output):'';
          const title=name+(output&&output.count!==undefined&&output.count>0?` ×${output.count}`:'');
          return <button type="button" className="recipe-catalog-row" key={item.run_id+item.id} onClick={()=>setSelected(item)} aria-label={(english?'View ':'Просмотреть ')+title}>
            <span className="recipe-catalog-icon" aria-hidden="true">{output?(shared.renderOutputIcon?.(iconRaw(output),undefined,name)??<ItemSprite alt="" fallback={<span>?</span>}/>):'?'}</span>
            <span className="recipe-catalog-row-main"><strong title={title}>{title}</strong>{raw&&name!==raw&&<small className="recipe-catalog-raw" title={raw}>{raw}</small>}
              <small>{sourceLabel(item.source,english)} · {layoutLabel(item.layout,english)}</small><small>{missingLabel(item,english)}</small></span>
            <span className="recipe-catalog-row-meta"><small>{!output||item.site_output_match_status==='unavailable'?(english?'Static output unknown':'Статический выход неизвестен'):item.site_output_match?(english?'Output in cloud':'Выход есть в облаке'):(english?'No output match':'Нет совпадения выхода')}</small>
              {output?.tag?<small>NBT</small>:null}<code title={item.id}>{item.id}</code></span>
          </button>;
        })}
      </div>
      <div className="recipe-catalog-footer"><span>{result?.total?(english?`${result.offset+1}–${Math.min(result.offset+PAGE,result.total)} of ${result.total}`:`${result.offset+1}–${Math.min(result.offset+PAGE,result.total)} из ${result.total}`):''}</span>
        <div className="recipe-catalog-pages"><button type="button" className="ghost-button" aria-label={english?'Previous page':'Предыдущая страница'} disabled={page<=1||loading} onClick={()=>setPage(n=>Math.max(1,n-1))}>‹</button><span>{page} / {pages}</span>
          <button type="button" className="ghost-button" aria-label={english?'Next page':'Следующая страница'} disabled={page>=pages||loading} onClick={()=>setPage(n=>Math.min(pages,n+1))}>›</button></div></div>
    </>}
    {selected&&<SnapshotDetail key={selected.run_id+selected.id} item={selected} serverId={serverId} onClose={()=>setSelected(null)} onOpenInEditor={onOpenInEditor} {...shared}/>}
  </div>;
}
