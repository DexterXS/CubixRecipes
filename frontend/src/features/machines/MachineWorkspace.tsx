import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ApiConflictError} from '../../services/api/client';
import {changeMachines,loadMachineAdapters,loadMachines,previewMachine,type MachineAction,type MachineMutation} from './api';
import {adapterNames,blankTemplate,cloneTemplate,copyText,filterTemplates,matchingRecipes,previewFilename,recipeFor,roleNames,slotNames,valueLabel,writeDownload,type MachineCatalog,type MachineCatalogItem,type MachineImport,type MachinePreview,type MachineRecipe,type MachineRecipeDraft,type MachineTemplate,type MachineTemplateDraft} from './model';
import {MachineCanvas} from './MachineCanvas';
import {MachineTemplateEditor} from './MachineTemplateEditor';
import {MachineRecipeEditor} from './MachineRecipeEditor';
import './machines.css';

type Props={serverId:string;canEdit:boolean;catalog:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;resolveItemName?:(raw:string)=>string|null;language?:'ru'|'en'};
type Editor={kind:'template';value:MachineTemplateDraft}|{kind:'recipe';value:MachineRecipeDraft}|null;
type PendingImport={action:'importLegacy'|'importCatalog';value:MachineImport|unknown[];description:string};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
export function MachineWorkspace(props:Props){
  return <MachineScope key={props.serverId} {...props}/>;
}
function MachineScope({serverId,canEdit,catalog,renderIcon,resolveItemName}:Props){
  const [data,setData]=useState<MachineCatalog|null>(null),[adapters,setAdapters]=useState<MachineTemplate[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[adapterError,setAdapterError]=useState('');
  const [query,setQuery]=useState(''),[mod,setMod]=useState(''),[status,setStatus]=useState('active'),[kind,setKind]=useState(''),[recipeQuery,setRecipeQuery]=useState(''),[includeArchived,setIncludeArchived]=useState(false);
  const [selected,setSelected]=useState(''),[recipeId,setRecipeId]=useState(''),[mobileDetail,setMobileDetail]=useState(false),[editor,setEditor]=useState<Editor>(null);
  const [pending,setPending]=useState<PendingImport|null>(null);
  const [preview,setPreview]=useState<MachinePreview|null>(null),[previewBusy,setPreviewBusy]=useState(false),[previewError,setPreviewError]=useState('');
  const [conflict,setConflict]=useState(false);
  const mounted=useRef(false),file=useRef<HTMLInputElement>(null),loadAbort=useRef<AbortController|null>(null),previewAbort=useRef<AbortController|null>(null),mutationLock=useRef(false);
  const count=useMemo(()=>({active:data?.templates.filter(t=>t.status==='active').length??0,recipes:data?.recipes.filter(r=>r.status==='active').length??0,verified:data?.templates.filter(t=>t.status==='active'&&t.adapter.kind==='verified').length??0}),[data]);
  const mods=useMemo(()=>[...new Set((data?.templates??[]).map(t=>t.modId))].sort(),[data]);
  const filtered=useMemo(()=>filterTemplates(data?.templates??[],query,mod,status,kind),[data,query,mod,status,kind]);
  const template=data?.templates.find(t=>t.id===selected);
  const recipe=template&&data?.recipes.find(r=>r.id===recipeId&&r.templateId===template.id);
  const recipes=useMemo(()=>template?matchingRecipes(data?.recipes??[],template,recipeQuery,includeArchived):[],[data,template,recipeQuery,includeArchived]);
  useEffect(()=>{
    mounted.current=true;void reload();return()=>{mounted.current=false;loadAbort.current?.abort();previewAbort.current?.abort()}
  },[]);
  useEffect(()=>{
    if(!canEdit){setEditor(null);setPending(null);return;}
    const abort=new AbortController();setAdapterError('');
    void loadMachineAdapters(serverId,abort.signal).then(result=>{if(!abort.signal.aborted)setAdapters(result.templates)}).catch(e=>{if(!abort.signal.aborted)setAdapterError(errorText(e))});
    return()=>abort.abort();
  },[canEdit,serverId]);
  async function reload(){
    loadAbort.current?.abort();const abort=new AbortController();loadAbort.current=abort;setBusy(true);setError('');setConflict(false);
    try{const result=await loadMachines(serverId,abort.signal);if(!abort.signal.aborted&&mounted.current){setData(result);setSelected(id=>result.templates.some(t=>t.id===id)?id:result.templates.find(t=>t.status==='active')?.id??'');setRecipeId('');clearPreview()}}
    catch(e){if(!abort.signal.aborted&&mounted.current)setError(errorText(e))}
    finally{if(!abort.signal.aborted&&mounted.current)setBusy(false)}
  }
  function clearPreview(){previewAbort.current?.abort();setPreview(null);setPreviewError('');setPreviewBusy(false)}
  function showTemplate(id:string){setSelected(id);setRecipeId('');setRecipeQuery('');setIncludeArchived(false);setMobileDetail(true);clearPreview()}
  function showRecipe(id:string){setRecipeId(id);clearPreview()}
  function beginEdit(e:Editor){setError('');setNotice('');setConflict(false);clearPreview();setEditor(e)}
  async function mutate(action:MachineAction,value:MachineMutation){
    if(!canEdit||!data||mutationLock.current||busy||conflict)return;
    mutationLock.current=true;setBusy(true);setError('');setNotice('');
    const previousTemplateIds=new Set(data.templates.map(t=>t.id)),previousRecipeIds=new Set(data.recipes.map(r=>r.id));
    try{
      const changed=await changeMachines(serverId,data.revision,action,value);
      if(!mounted.current)return;
      setData(changed);setEditor(null);setPending(null);clearPreview();
      if(action==='createTemplate'){
        const created=changed.templates.find(t=>!previousTemplateIds.has(t.id));if(created)showTemplate(created.id);
      }else if(action==='createRecipe'){
        const created=changed.recipes.find(r=>!previousRecipeIds.has(r.id));if(created){setSelected(created.templateId);setRecipeId(created.id);setMobileDetail(true)}
      }
      setNotice(`Сохранено в облаке · ревизия ${changed.revision}`);
    }catch(e){if(mounted.current){setError(errorText(e));setConflict(e instanceof ApiConflictError)}}
    finally{mutationLock.current=false;if(mounted.current)setBusy(false)}
  }
  async function readImport(f?:File){
    if(!f||!canEdit)return;setError('');
    try{
      if(f.size>8_000_000)throw Error('Файл больше 8 МБ.');
      const raw=JSON.parse(await f.text());
      if(Array.isArray(raw))setPending({action:'importLegacy',value:raw,description:`Старый проект: ${raw.length} корневых разделов. Шаблоны импортируются только для проверки; несовместимые операции не активируются.`});
      else if(raw&&raw.schemaVersion===1&&Array.isArray(raw.templates)&&Array.isArray(raw.recipes))setPending({action:'importCatalog',value:{templates:raw.templates,recipes:raw.recipes},description:`Шаблонов: ${raw.templates.length}, рецептов: ${raw.recipes.length}. Существующие ID не перезаписываются.`});
      else throw Error('Ожидается CubixProject.json или экспорт каталога механизмов версии 1.');
    }catch(e){setError(errorText(e))}
    finally{if(file.current)file.current.value=''}
  }
  async function generate(){
    if(!canEdit||!template||!recipe||template.adapter.kind==='legacy'||recipe.templateRevision!==template.revision||recipe.status!=='active'||template.status!=='active')return;
    clearPreview();const abort=new AbortController();previewAbort.current=abort;setPreviewBusy(true);
    try{const result=await previewMachine(serverId,template,recipe.values,abort.signal);if(!abort.signal.aborted)setPreview(result)}
    catch(e){if(!abort.signal.aborted)setPreviewError(errorText(e))}
    finally{if(!abort.signal.aborted)setPreviewBusy(false)}
  }
  function resultFile(){if(!preview||!template||!preview.verified||preview.draftOnly)return;writeDownload(previewFilename(preview,template.modId),preview.code,preview.format==='xml'?'application/xml':'application/octet-stream');}
  function confirmArchive(t:MachineTemplate){if(window.confirm('Архивировать механизм? Рецепты сохранятся, но новый экспорт будет заблокирован.'))void mutate('archiveTemplate',{id:t.id,revision:t.revision})}
  function confirmArchiveRecipe(r:MachineRecipe){if(window.confirm('Архивировать этот рецепт?'))void mutate('archiveRecipe',{id:r.id,revision:r.revision})}
  return <section className={'mach-workspace '+(mobileDetail?'mach-show-detail':'')} aria-label="Механизмы">
    {!editor&&<header className="mach-head">
      <div><p className="mach-eyebrow">CUBIXWORLD · {serverId}</p><h1>Механизмы</h1><p className="mach-muted">Шаблоны и рецепты обработки. Изменения хранятся на сайте, не применяются к игре автоматически.</p></div>
      <div className="mach-actions">
        <button type="button" disabled={busy} onClick={()=>void reload()}>Обновить</button>
        {data&&<button type="button" onClick={()=>writeDownload('CubixMachines.json',JSON.stringify(data,null,2),'application/json')}>JSON</button>}
        {canEdit&&data&&<><button type="button" disabled={busy} onClick={()=>file.current?.click()}>Импорт</button><button type="button" className="mach-primary" disabled={busy} onClick={()=>beginEdit({kind:'template',value:blankTemplate()})}>+ Механизм</button></>}
        <input hidden ref={file} type="file" accept=".json,application/json" onChange={e=>void readImport(e.target.files?.[0])}/>
      </div>
    </header>}
    {error&&<div role="alert" className="mach-error">{error}{conflict&&<p>Облачные данные изменились. Ваш черновик остаётся на экране. <button type="button" onClick={()=>{setEditor(null);setPending(null);void reload()}}>Закрыть черновик и перечитать</button></p>}</div>}
    {adapterError&&canEdit&&<p className="mach-warning">Список документированных адаптеров недоступен: {adapterError}</p>}
    {notice&&<p role="status" className="mach-good">{notice}</p>}
    {!data&&!editor?<p role="status">{busy?'Загрузка механизмов…':'Каталог недоступен.'}</p>:null}
    {editor&&canEdit?(editor.kind==='template'?
      <MachineTemplateEditor initial={editor.value} adapters={adapters} catalog={catalog} renderIcon={renderIcon} busy={busy||conflict} onCancel={()=>setEditor(null)} onSave={v=>void mutate(v.id?'updateTemplate':'createTemplate',v)}/>
      :template?<MachineRecipeEditor serverId={serverId} initial={editor.value} template={template} catalog={catalog} renderIcon={renderIcon} resolveItemName={resolveItemName} busy={busy||conflict} onCancel={()=>setEditor(null)} onSave={v=>void mutate(v.id?'updateRecipe':'createRecipe',v)}/>:null
    ):data&&<>
      <div className="mach-summary"><span><strong>{count.active}</strong> механизмов</span><span><strong>{count.recipes}</strong> рецептов</span><span><strong>{count.verified}</strong> с документированным форматом</span></div>
      <div className="mach-workspace-grid">
        <aside className="mach-list-pane" aria-label="Список механизмов">
          <div className="mach-filters">
            <label className="mach-field"><span className="mach-sr">Поиск механизмов</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название, мод, операция…"/></label>
            <div className="mach-fields two"><label className="mach-field"><span>Мод</span><select value={mod} onChange={e=>setMod(e.target.value)}><option value="">Все</option>{mods.map(m=><option key={m}>{m}</option>)}</select></label>
              <label className="mach-field"><span>Статус</span><select value={status} onChange={e=>setStatus(e.target.value)}><option value="active">Активные</option><option value="archived">Архив</option><option value="all">Все</option></select></label></div>
            <div className="mach-row"><label className="mach-field"><span className="mach-sr">Тип адаптера</span><select value={kind} onChange={e=>setKind(e.target.value)}><option value="">Все адаптеры</option>{Object.entries(adapterNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><button type="button" onClick={()=>{setQuery('');setMod('');setStatus('active');setKind('')}}>Сброс</button></div>
          </div>
          <p className="mach-muted">Найдено: {filtered.length}</p>
          <div className="mach-machine-list">
            {filtered.map(t=><button type="button" className={'mach-machine-card '+(selected===t.id?'selected':'')} key={t.id} onClick={()=>showTemplate(t.id)}>
              <div><strong>{t.name}</strong><small>{t.modId} · {data.recipes.filter(r=>r.templateId===t.id&&r.status==='active').length} рецептов</small></div>
              <span className={`mach-badge kind-${t.adapter.kind}`}>{t.status==='archived'?'Архив':t.adapter.kind==='verified'?'Документирован':t.adapter.kind==='legacy'?'Проверить':'Свой'}</span>
            </button>)}
            {!filtered.length&&<p className="mach-muted">Нет механизмов. Измените фильтры или создайте шаблон.</p>}
          </div>
        </aside>
        <section className="mach-detail-pane">
          <button type="button" className="mach-mobile-back" onClick={()=>{setMobileDetail(false);setRecipeId('');clearPreview()}}>← Все механизмы</button>
          {!template?<div className="mach-empty"><h2>Выберите механизм</h2><p>Откройте шаблон из списка или создайте новый.</p></div>:<>
            <header className="mach-row"><div><p className="mach-eyebrow">{template.modId} · v{template.revision}</p><h2>{template.name}</h2><span className={`mach-badge kind-${template.adapter.kind}`}>{template.status==='archived'?'Архив':adapterNames[template.adapter.kind]}</span></div>
              {canEdit&&<div className="mach-actions">
                {template.status==='active'&&<button type="button" disabled={busy} onClick={()=>beginEdit({kind:'template',value:template})}>Редактировать</button>}
                <button type="button" disabled={busy} onClick={()=>beginEdit({kind:'template',value:cloneTemplate(template)})}>Дублировать</button>
                {template.status==='active'?<button type="button" disabled={busy} className="mach-danger" onClick={()=>confirmArchive(template)}>Архив</button>:<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Восстановить механизм? Версия схемы обновится.'))void mutate('updateTemplate',{...template,status:'active'})}}>Восстановить</button>}
              </div>}
            </header>
            {template.description&&<p>{template.description}</p>}
            {template.adapter.kind!=='verified'&&<p className="mach-warning">Этот шаблон требует проверки. Собственные схемы не создают игровые блоки. Допустимый текстовый черновик можно посмотреть, но скачивание .zs заблокировано.</p>}
            <MachineCanvas template={template} values={recipe?.values} renderIcon={renderIcon} resolveItemName={resolveItemName}/>
            <details className="mach-source"><summary>Параметры схемы ({template.slots.length})</summary><ul>{template.slots.map(s=><li key={s.id}>{s.label} · {roleNames[s.role]} · {slotNames[s.type]} <code>{s.id}</code></li>)}</ul>{template.adapter.template&&<pre>{template.adapter.template}</pre>}</details>
            <div className="mach-row"><h3>Рецепты механизма</h3>{canEdit&&template.status==='active'&&<button type="button" className="mach-primary" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:recipeFor(template)})}>+ Рецепт</button>}</div>
            <div className="mach-row"><label className="mach-field"><span className="mach-sr">Поиск рецептов</span><input value={recipeQuery} onChange={e=>setRecipeQuery(e.target.value)} placeholder="Название или ID ингредиента…"/></label><label className="mach-check"><input type="checkbox" checked={includeArchived} onChange={e=>setIncludeArchived(e.target.checked)}/> С архивом</label></div>
            <div className="mach-recipes">
              {recipes.map(r=><button type="button" className={'mach-recipe-card '+(recipeId===r.id?'selected':'')} key={r.id} onClick={()=>showRecipe(r.id)}><strong>{r.name}</strong><small>{r.status==='archived'?'Архив':r.templateRevision!==template.revision?'Устаревшая схема':'Рецепт'} · v{r.templateRevision}</small></button>)}
              {!recipes.length&&<p className="mach-muted">Рецептов пока нет.</p>}
            </div>
            {recipe&&<article className="mach-recipe-detail">
              <div className="mach-row"><h3>{recipe.name}</h3>{canEdit&&recipe.status==='active'&&template.status==='active'&&<div className="mach-actions"><button type="button" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:recipe})}>Редактировать рецепт</button><button type="button" disabled={busy} className="mach-danger" onClick={()=>confirmArchiveRecipe(recipe)}>Архивировать рецепт</button></div>}</div>
              {canEdit&&recipe.status==='archived'&&template.status==='active'&&<button type="button" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:{...recipe,status:'active'}})}>Восстановить рецепт</button>}
              {recipe.templateRevision!==template.revision&&<p className="mach-warning">Шаблон изменился. Устаревший рецепт сохранён; для экспорта перенесите его на текущую версию.</p>}
              <dl className="mach-recipe-values">{Object.entries(recipe.values).map(([id,v])=><div key={id}><dt>{template.slots.find(s=>s.id===id)?.label??id}</dt><dd>{valueLabel(v,resolveItemName)}</dd></div>)}</dl>
              {canEdit&&template.status==='active'&&template.adapter.kind!=='legacy'&&recipe.status==='active'&&recipe.templateRevision===template.revision&&<div className="mach-preview">
                <button type="button" disabled={previewBusy} onClick={()=>void generate()}>{previewBusy?'Проверяю…':'Проверить и сгенерировать код'}</button>
                {previewError&&<p className="mach-error" role="alert">{previewError}</p>}
                {preview&&<><pre aria-label={preview.format==='xml'?'Готовый XML':preview.draftOnly?'Черновик текста':'Готовый ZenScript'}>{preview.code}</pre>{preview.warnings?.map(w=><p className="mach-warning" key={w}>{w}</p>)}<div className="mach-actions"><button type="button" onClick={()=>void copyText(preview.code).then(()=>setNotice('Скопировано.')).catch(e=>setNotice(errorText(e)))}>Копировать код</button>{preview.verified&&!preview.draftOnly&&<button type="button" onClick={resultFile}>Скачать .{preview.format==='xml'?'xml':'zs'}</button>}</div></>}
              </div>}
            </article>}
          </>}
        </section>
      </div>
    </>}
    {pending&&canEdit&&<div className="mach-overlay"><section className="mach-picker" role="dialog" aria-modal="true" aria-label="Импорт механизмов">
      <h2>Предпросмотр импорта</h2><p>{pending.description}</p>{error&&<p role="alert" className="mach-error">{error}</p>}<p className="mach-muted">Проверка схемы и конфликтов выполняется сервером при сохранении. Ничего не будет запущено в игре.</p><div className="mach-actions"><button type="button" disabled={busy} onClick={()=>setPending(null)}>Отмена</button>{conflict&&<button type="button" onClick={()=>{setPending(null);void reload()}}>Перечитать</button>}<button type="button" className="mach-primary" disabled={busy||conflict} onClick={()=>void mutate(pending.action,pending.value)}>Импортировать</button></div>
    </section></div>}
  </section>;
}
