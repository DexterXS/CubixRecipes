import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ApiConflictError} from '../../services/api/client';
import {changeMachines,loadMachineAdapters,loadMachines,previewMachine,type MachineAction,type MachineMutation} from './api';
import {adapterNames,blankTemplate,cloneTemplate,filterTemplates,matchingRecipes,modTitle,recipeFor,roleNames,slotNames,valueLabel,writeDownload,type MachineCatalog,type MachineCatalogItem,type MachineImport,type MachinePreview,type MachineRecipe,type MachineRecipeDraft,type MachineTemplate,type MachineTemplateDraft} from './model';
import {MachineCanvas} from './MachineCanvas';
import {MachineTemplateEditor} from './MachineTemplateEditor';
import {MachineRecipeEditor} from './MachineRecipeEditor';
import {MachineList} from './MachineList';
import {MachinePreviewResult} from './MachinePreviewResult';
import {createMachineIdentityResolver} from './machineIdentity';
import {MachineIdentityIcon,machineSubtitle} from './MachineIdentityBadge';
import {compressorQuantity,displayedRecipeSlots,recipeSlotLabel,presentedRecipeValue,displayedRecipeMissingSlots} from './recipePresentation';
import './machines.css';

type Props={serverId:string;canEdit:boolean;catalog:readonly MachineCatalogItem[];identityCatalog?:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;renderMachineIdentityIcon?:(raw:string)=>ReactNode;resolveItemName?:(raw:string)=>string|null;language?:'ru'|'en'};
type Editor={kind:'template';value:MachineTemplateDraft}|{kind:'recipe';value:MachineRecipeDraft}|null;
type PendingImport={action:'importLegacy'|'importCatalog';value:MachineImport|unknown[];description:string};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
export function MachineWorkspace(props:Props){
  return <MachineScope key={props.serverId} {...props}/>;
}
function MachineScope({serverId,canEdit,catalog,identityCatalog=catalog,renderIcon,renderMachineIdentityIcon=renderIcon,resolveItemName}:Props){
  const [data,setData]=useState<MachineCatalog|null>(null),[adapters,setAdapters]=useState<MachineTemplate[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[adapterError,setAdapterError]=useState('');
  const [mode,setMode]=useState<'recipes'|'constructor'>('recipes');
  const advanced=mode==='constructor';
  const [query,setQuery]=useState(''),[mod,setMod]=useState(''),[status,setStatus]=useState('active'),[kind,setKind]=useState(''),[recipeQuery,setRecipeQuery]=useState(''),[includeArchived,setIncludeArchived]=useState(false);
  const [selected,setSelected]=useState(''),[recipeId,setRecipeId]=useState(''),[mobileDetail,setMobileDetail]=useState(false),[editor,setEditor]=useState<Editor>(null);
  const [pending,setPending]=useState<PendingImport|null>(null);
  const [preview,setPreview]=useState<MachinePreview|null>(null),[previewBusy,setPreviewBusy]=useState(false),[previewError,setPreviewError]=useState('');
  const [conflict,setConflict]=useState(false);
  const mounted=useRef(false),file=useRef<HTMLInputElement>(null),loadAbort=useRef<AbortController|null>(null),previewAbort=useRef<AbortController|null>(null),mutationLock=useRef(false);
  const available=useMemo(()=>advanced?(data?.templates??[]):(data?.templates??[]).filter(t=>t.status==='active'&&t.adapter.kind!=='legacy'),[data,advanced]);
  const mods=useMemo(()=>[...new Set(available.map(t=>t.modId))].sort(),[available]);
  const resolveIdentity=useMemo(()=>createMachineIdentityResolver(identityCatalog),[identityCatalog]);
  const identities=useMemo(()=>new Map(available.map(t=>[t.id,resolveIdentity(t)])),[available,resolveIdentity]);
  const identityFor=useMemo(()=>(t:MachineTemplate)=>identities.get(t.id)??resolveIdentity(t),[identities,resolveIdentity]);
  const filtered=useMemo(()=>filterTemplates(available,query,mod,advanced?status:'active',advanced?kind:'',identityFor),[available,query,mod,status,kind,advanced,identityFor]);
  const template=filtered.find(t=>t.id===selected)??filtered[0];
  const identity=template?identityFor(template):null;
  const quantity=template?compressorQuantity(template):null;
  const missingStandard=adapters.filter(a=>!data?.templates.some(t=>t.id===a.id||t.adapter.operationId===a.adapter.operationId));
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
    try{const result=await loadMachines(serverId,abort.signal);if(!abort.signal.aborted&&mounted.current){setData(result);setSelected(id=>result.templates.some(t=>t.id===id)?id:result.templates.find(t=>t.status==='active'&&t.adapter.kind!=='legacy')?.id??'');setRecipeId('');clearPreview()}}
    catch(e){if(!abort.signal.aborted&&mounted.current)setError(errorText(e))}
    finally{if(!abort.signal.aborted&&mounted.current)setBusy(false)}
  }
  function clearPreview(){previewAbort.current?.abort();setPreview(null);setPreviewError('');setPreviewBusy(false)}
  function showTemplate(id:string){setSelected(id);setRecipeId('');setRecipeQuery('');setIncludeArchived(false);setMobileDetail(true);clearPreview()}
  function showRecipe(id:string){
    setRecipeId(id);clearPreview();
    const chosen=recipes.find(r=>r.id===id);
    if(!advanced&&canEdit&&chosen?.status==='active'&&template?.status==='active')beginEdit({kind:'recipe',value:chosen});
  }
  function resetFilters(){setQuery('');setMod('');setKind('');setStatus('active')}
  function selectMode(next:'recipes'|'constructor'){
    if(next===mode)return;
    setMode(next);resetFilters();setMobileDetail(false);setSelected('');setRecipeId('');setRecipeQuery('');setIncludeArchived(false);clearPreview();
  }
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
        const created=changed.templates.find(t=>!previousTemplateIds.has(t.id));if(created){resetFilters();showTemplate(created.id);}
      }else if(action==='createRecipe'){
        const created=changed.recipes.find(r=>!previousRecipeIds.has(r.id));if(created){setSelected(created.templateId);setRecipeId(created.id);setMobileDetail(true)}
      }
      setNotice('Сохранено на сайте.');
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
  function confirmArchive(t:MachineTemplate){if(window.confirm('Архивировать механизм? Рецепты сохранятся, но новый экспорт будет заблокирован.'))void mutate('archiveTemplate',{id:t.id,revision:t.revision})}
  function confirmArchiveRecipe(r:MachineRecipe){if(window.confirm('Архивировать этот рецепт?'))void mutate('archiveRecipe',{id:r.id,revision:r.revision})}
  return <section className={'mach-workspace mach-simple '+(advanced?'mach-constructor ':'mach-recipes-mode ')+(mobileDetail?'mach-show-detail':'')} aria-label="Механизмы">
    {!editor&&<header className="mach-head mach-simple-head">
      <div><h1>Механизмы</h1><p className="mach-muted">{advanced?'Настройка схем и импорт.':'Выберите механизм и создайте рецепт.'}</p></div>
      <div className="mach-mode-switch" aria-label="Режим работы">
        <button type="button" aria-pressed={!advanced} onClick={()=>selectMode('recipes')}>Рецепты</button>
        <button type="button" aria-pressed={advanced} onClick={()=>selectMode('constructor')}>{canEdit?'Конструктор':'Архив и схемы'}</button>
      </div>
    </header>}
    {error&&<div role="alert" className="mach-error">{error}{conflict&&<p>Облачные данные изменились. Ваш черновик остаётся на экране. <button type="button" onClick={()=>{setEditor(null);setPending(null);void reload()}}>Закрыть черновик и перечитать</button></p>}</div>}
    {adapterError&&canEdit&&advanced&&<p className="mach-warning">Список документированных адаптеров недоступен: {adapterError}</p>}
    {notice&&<p role="status" className="mach-good">{notice}</p>}
    {!data&&!editor?<div><p role="status">{busy?'Загрузка механизмов…':'Каталог недоступен.'}</p>{!busy&&<button type="button" onClick={()=>void reload()}>Повторить</button>}</div>:null}
    {editor&&canEdit?(editor.kind==='template'?
      <MachineTemplateEditor initial={editor.value} adapters={adapters} catalog={catalog} identityCatalog={identityCatalog} renderIcon={renderIcon} renderMachineIdentityIcon={renderMachineIdentityIcon} busy={busy||conflict} onCancel={()=>setEditor(null)} onSave={v=>void mutate(v.id?'updateTemplate':'createTemplate',v)}/>
      :template?<MachineRecipeEditor serverId={serverId} initial={editor.value} template={template} identity={identity!} renderMachineIdentityIcon={renderMachineIdentityIcon} catalog={catalog} renderIcon={renderIcon} resolveItemName={resolveItemName} busy={busy||conflict} onCancel={()=>setEditor(null)} onSave={v=>void mutate(v.id?'updateRecipe':'createRecipe',v)}/>:null
    ):data&&<>
      {!advanced&&canEdit&&available.length===0&&missingStandard.length>0&&<div className="mach-standard-setup"><strong>Нет сохранённых механизмов</strong><p>Добавьте готовый набор для этого сервера.</p><button className="mach-primary" type="button" disabled={busy} onClick={()=>void mutate('importCatalog',{templates:missingStandard,recipes:[]})}>Добавить стандартные механизмы</button></div>}
      {advanced&&<div className="mach-constructor-tools mach-actions">
        {canEdit&&<button type="button" className="mach-primary" disabled={busy} onClick={()=>beginEdit({kind:'template',value:blankTemplate()})}>+ Механизм</button>}
        <details className="mach-more-tools"><summary>Дополнительно</summary><div className="mach-actions">
          <button type="button" disabled={busy} onClick={()=>void reload()}>Обновить</button>
          <button type="button" onClick={()=>writeDownload('CubixMachines.json',JSON.stringify(data,null,2),'application/json')}>Резервная копия JSON</button>
          {canEdit&&<button type="button" disabled={busy} onClick={()=>file.current?.click()}>Импорт проекта</button>}
        </div></details>
        <input hidden ref={file} type="file" accept=".json,application/json" onChange={e=>void readImport(e.target.files?.[0])}/>
      </div>}
      <div className="mach-workspace-grid">
        <MachineList identityFor={identityFor} renderIcon={renderMachineIdentityIcon} templates={filtered} recipes={data.recipes} advanced={advanced} mods={mods} selected={template?.id??''} query={query} mod={mod} status={status} kind={kind} onQuery={setQuery} onMod={setMod} onStatus={setStatus} onKind={setKind} onSelect={showTemplate} onReset={resetFilters}/>
        <section className="mach-detail-pane">
          <button type="button" className="mach-mobile-back" onClick={()=>{setMobileDetail(false);setRecipeId('');clearPreview()}}>← Все механизмы</button>
          {!template?<div className="mach-empty"><h2>Выберите механизм</h2><p>Откройте его в списке слева.</p>{!advanced&&canEdit&&available.length===0&&<button type="button" onClick={()=>selectMode('constructor')}>Открыть конструктор</button>}</div>:<>
            <header className="mach-row mach-machine-head"><div className="mach-machine-identity"><MachineIdentityIcon identity={identity!} renderIcon={renderMachineIdentityIcon}/><div className="mach-selected-name"><small>{modTitle(template.modId)}{advanced?' · v'+template.revision:''}</small><h2>{identity!.title}</h2>{machineSubtitle(identity!,template.name)&&<small>{machineSubtitle(identity!,template.name)}</small>}{!identity!.raw&&<small>Предмет не привязан</small>}{advanced&&<span className={`mach-badge kind-${template.adapter.kind}`}>{template.status==='archived'?'Архив':adapterNames[template.adapter.kind]}</span>}</div></div>
              {canEdit&&template.status==='active'&&<button type="button" className="mach-primary mach-add-recipe" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:recipeFor(template)})}>+ Рецепт</button>}
            </header>
            {advanced&&<>
              {canEdit&&<div className="mach-actions">
                {template.status==='active'&&<button type="button" disabled={busy} onClick={()=>beginEdit({kind:'template',value:template})}>Редактировать</button>}
                <button type="button" disabled={busy} onClick={()=>beginEdit({kind:'template',value:cloneTemplate(template)})}>Дублировать</button>
                {template.status==='active'?<button type="button" disabled={busy} className="mach-danger" onClick={()=>confirmArchive(template)}>Архив</button>:<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Восстановить механизм? Версия схемы обновится.'))void mutate('updateTemplate',{...template,status:'active'})}}>Восстановить</button>}
              </div>}
              <details className="mach-source"><summary>Схема и технические данные ({template.slots.length})</summary>
                {template.description&&<p>{template.description}</p>}
                <MachineCanvas template={template} values={recipe?.values} renderIcon={renderIcon} resolveItemName={resolveItemName}/>
                <ul>{template.slots.map(s=><li key={s.id}>{s.label} · {roleNames[s.role]} · {slotNames[s.type]} <code>{s.id}</code></li>)}</ul>{template.adapter.template&&<pre>{template.adapter.template}</pre>}
              </details>
            </>}
            <section className="mach-recipe-section">
              <h3>{advanced?'Рецепты механизма':'2. Выберите рецепт'}</h3>
              <label className="mach-field"><span className="mach-sr">Поиск рецептов</span><input value={recipeQuery} onChange={e=>setRecipeQuery(e.target.value)} placeholder="Найти рецепт…"/></label>
              {advanced&&<label className="mach-check"><input type="checkbox" checked={includeArchived} onChange={e=>setIncludeArchived(e.target.checked)}/> С архивом</label>}
              <div className="mach-recipes">
                {recipes.map(r=><button type="button" className={'mach-recipe-card '+(recipeId===r.id?'selected':'')} key={r.id} onClick={()=>showRecipe(r.id)}><strong>{r.name}</strong><small>{r.status==='archived'?'Архив':r.templateRevision!==template.revision?'Нужно обновить':displayedRecipeMissingSlots(template,r.values,quantity).length?'Черновик':advanced?'v'+r.templateRevision:'›'}</small></button>)}
                {!recipes.length&&<div className="mach-empty-list"><p className="mach-muted">{recipeQuery?'Рецепты не найдены.':'Рецептов пока нет.'}{!recipeQuery&&canEdit&&template.status==='active'?' Нажмите «+ Рецепт», чтобы добавить первый.':''}</p></div>}
              </div>
            </section>
            {recipe&&<article className="mach-recipe-detail">
              <div className="mach-row"><h3>{recipe.name}</h3>{canEdit&&recipe.status==='active'&&template.status==='active'&&<button type="button" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:recipe})}>Редактировать рецепт</button>}</div>
              {advanced&&canEdit&&recipe.status==='active'&&template.status==='active'&&<button type="button" disabled={busy} className="mach-danger" onClick={()=>confirmArchiveRecipe(recipe)}>Архивировать рецепт</button>}
              {canEdit&&recipe.status==='archived'&&template.status==='active'&&<button type="button" disabled={busy} onClick={()=>beginEdit({kind:'recipe',value:{...recipe,status:'active'}})}>Восстановить рецепт</button>}
              {recipe.templateRevision!==template.revision&&<p className="mach-warning">Схема изменилась. Откройте рецепт для обновления.</p>}
              {(['input','output','parameter'] as const).map(role=>{
                const slots=displayedRecipeSlots(template,role,quantity).filter(s=>recipe.values[s.id]!==undefined);return slots.length>0&&<section key={role} className="mach-recipe-details-group"><h4>{role==='input'?'Вход':role==='output'?'Результат':'Параметры'}</h4>
                <dl className="mach-recipe-values">{slots.map(s=><div key={s.id}><dt>{recipeSlotLabel(s,quantity)||roleNames[s.role]}</dt><dd>{presentedRecipeValue(s,recipe.values[s.id],quantity,resolveItemName)}</dd></div>)}</dl></section>
              })}
              {advanced&&Object.keys(recipe.values).some(id=>!template.slots.some(s=>s.id===id))&&<details className="mach-source"><summary>Поля прежней схемы</summary><dl>{Object.entries(recipe.values).filter(([id])=>!template.slots.some(s=>s.id===id)).map(([id,v])=><div key={id}><dt>{id}</dt><dd>{valueLabel(v,resolveItemName)}</dd></div>)}</dl></details>}
              {canEdit&&template.status==='active'&&template.adapter.kind!=='legacy'&&recipe.status==='active'&&recipe.templateRevision===template.revision&&<div className="mach-preview">
                {!preview&&<button type="button" className="mach-primary" disabled={previewBusy} onClick={()=>void generate()}>{previewBusy?'Проверяю…':template.adapter.kind==='custom'?'Подготовить черновик кода':'Получить файл'}</button>}
                {previewError&&<p className="mach-error" role="alert">{previewError}</p>}
                {preview&&<MachinePreviewResult preview={preview} modId={template.modId} onNotice={setNotice}/>}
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
