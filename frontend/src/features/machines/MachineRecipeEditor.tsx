import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {MachineCanvas} from './MachineCanvas';
import {MachineItemPicker} from './MachineItemPicker';
import {MachinePreviewResult} from './MachinePreviewResult';
import {REPLACE_SUPPORTED,isStack,itemRaw,valueLabel,type MachineCatalogItem,type MachineItemValue,type MachinePreview,type MachineRecipeDraft,type MachineSlot,type MachineTemplate,type MachineValue} from './model';
import {MachineIdentityIcon,machineSubtitle,type MachineIdentity} from './MachineIdentityBadge';
import {previewMachine} from './api';
import {compressorQuantity,displayedRecipeSlots,recipeSlotLabel,recipeSlotRequired,displayedRecipeMissingSlots,stackQuantityLabel} from './recipePresentation';

type Props={serverId:string;template:MachineTemplate;identity:MachineIdentity;renderMachineIdentityIcon:(raw:string)=>ReactNode;initial:MachineRecipeDraft;catalog:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;resolveItemName?:(raw:string)=>string|null;busy:boolean;onCancel:()=>void;onSave:(value:MachineRecipeDraft)=>void};
type PickTarget={id:string;index?:number};
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
export function MachineRecipeEditor({serverId,template,identity,renderMachineIdentityIcon,initial,catalog,renderIcon,resolveItemName,busy,onCancel,onSave}:Props){
  const [form,setForm]=useState<MachineRecipeDraft>(()=>JSON.parse(JSON.stringify(initial)));
  const [selected,setSelected]=useState(''),[target,setTarget]=useState<PickTarget|null>(null);
  const [replace,setReplace]=useState(false),[confirmedOld,setConfirmedOld]=useState(false);
  const canReplace=Boolean(initial.id&&initial.templateRevision===template.revision&&template.adapter.kind==='verified'&&REPLACE_SUPPORTED.has(template.adapter.operationId??''));
  const [preview,setPreview]=useState<MachinePreview|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[previewBusy,setPreviewBusy]=useState(false);
  const previewAbort=useRef<AbortController|null>(null);
  const stale=form.templateRevision!==template.revision;
  const quantity=compressorQuantity(template);
  useEffect(()=>()=>previewAbort.current?.abort(),[]);
  function invalidate(){previewAbort.current?.abort();setPreviewBusy(false);setPreview(null);setNotice('');setError('')}
  function setValue(id:string,v:MachineValue|undefined){
    invalidate();setForm(f=>{let values={...f.values};if(v===undefined||v===null||v==='')delete values[id];else values[id]=v;return {...f,values}});
  }
  function rebind(){
    if(!window.confirm('Перенести рецепт на новую версию схемы? Слоты, удалённые из шаблона, перестанут использоваться.'))return;
    invalidate();
    setForm(f=>{
      const values:Record<string,MachineValue>={};
      for(const slot of template.slots){if(slot.role==='display')continue;if(f.values[slot.id]!==undefined)values[slot.id]=f.values[slot.id];else if(slot.defaultValue!==undefined&&slot.defaultValue!==null)values[slot.id]=slot.defaultValue;}
      return {...f,templateRevision:template.revision,values};
    });
  }
  const closePicker=useCallback(()=>setTarget(null),[]);
  function pick(value:MachineItemValue){
    if(!target)return;
    const prev=form.values[target.id];
    if(target.index!==undefined){
      const arr=Array.isArray(prev)?[...prev]:[];const old=arr[target.index];arr[target.index]={...value,count:isStack(old)?old.count:value.count};setValue(target.id,arr);
    }else setValue(target.id,{...value,count:target.id===quantity?.inputId?1:isStack(prev)?prev.count:value.count});
    setTarget(null);
  }
  function recipeName():string{
    if(form.name.trim())return form.name.trim();
    const out=template.slots.filter(s=>s.role==='output').map(s=>form.values[s.id]).find(v=>v!==undefined&&v!==null&&v!=='');
    return (out?valueLabel(out,resolveItemName):'Рецепт '+template.name).slice(0,150);
  }
  const missing=displayedRecipeMissingSlots(template,form.values,quantity);
  function validate(forExport=false):boolean{
    if(stale||template.status==='archived'){setError('Нужно обновить рецепт до текущей версии активного механизма.');return false;}
    if(forExport&&missing.length){setError('Заполните: '+missing.map(s=>recipeSlotLabel(s,quantity)).join(', '));return false}
    const invalid=template.slots.filter(s=>s.role!=='display'&&((s.type==='number'&&form.values[s.id]!==undefined&&(typeof form.values[s.id]!=='number'||!Number.isFinite(form.values[s.id])))||(['item','fluid'].includes(s.type)&&form.values[s.id]!==undefined&&(!isStack(form.values[s.id])||!Number.isSafeInteger((form.values[s.id] as MachineItemValue).count)||(form.values[s.id] as MachineItemValue).count<=0||!(form.values[s.id] as MachineItemValue).code.trim()))));
    if(invalid.length){setError('Проверьте значения: '+invalid.map(s=>s.label).join(', '));return false}
    if(quantity&&form.values[quantity.amountId]!==undefined&&(!Number.isSafeInteger(form.values[quantity.amountId])||Number(form.values[quantity.amountId])<1||Number(form.values[quantity.amountId])>2147483647)){
      setError('Количество исходных предметов должно быть целым числом от 1 до 2 147 483 647.');return false;
    }
    return true;
  }
  async function generate(){
    if(template.adapter.kind==='legacy'||!validate(true))return;
    if(replace&&!confirmedOld){setError('Подтвердите, что исходный рецепт полностью совпадает с текущим игровым рецептом.');return}
    previewAbort.current?.abort();const abort=new AbortController();previewAbort.current=abort;
    setError('');setPreviewBusy(true);setPreview(null);
    try{const response=await previewMachine(serverId,template,form.values,abort.signal,replace?initial.values:undefined);if(!abort.signal.aborted)setPreview(response)}
    catch(e){if(!abort.signal.aborted)setError(errorText(e))}
    finally{if(!abort.signal.aborted)setPreviewBusy(false)}
  }
  const jump=(id:string)=>{setSelected(id);const el=document.getElementById('mach-field-'+id);el?.scrollIntoView?.({behavior:'smooth',block:'nearest'});};
  return <section className="mach-editor mach-recipe-simple-editor">
    <header className="mach-row mach-recipe-editor-head"><div className="mach-machine-identity"><MachineIdentityIcon identity={identity} renderIcon={renderMachineIdentityIcon}/><div><p className="mach-muted">{identity.title}</p>{machineSubtitle(identity,template.name)&&<small>{machineSubtitle(identity,template.name)}</small>}{!identity.raw&&<small>Предмет не привязан</small>}<h2>{form.id?'Редактирование рецепта':'Новый рецепт'}</h2></div></div><button type="button" onClick={onCancel} disabled={busy}>← Назад</button></header>
    {stale&&<div className="mach-warning"><strong>Схема изменилась</strong><p>Обновите рецепт, прежде чем сохранять или получать файл.</p><button type="button" onClick={rebind}>Перенести на v{template.revision}</button></div>}
    {template.adapter.kind!=='verified'&&<p className="mach-warning">Можно сохранить рецепт на сайте. Файл для игры пока недоступен.</p>}
    <section className="mach-simple-recipe-fields">
      {(['input','output','parameter'] as const).map((role,step)=>{
        const slots=displayedRecipeSlots(template,role,quantity);return slots.length>0&&<section className={'mach-recipe-group mach-role-'+role} key={role}>
          <div className="mach-step-title"><span>{step+1}</span><div><h3>{role==='input'?'Что положить':role==='output'?'Что получить':'Параметры'}</h3><small>{role==='input'?'Ингредиенты рецепта':role==='output'?'Результат обработки':'Время, энергия и другие условия'}</small></div></div>
          {slots.map(slot=><div key={slot.id} id={'mach-field-'+slot.id} className={'mach-value-field '+(selected===slot.id?'selected':'')}>
            <div className="mach-row"><strong>{recipeSlotLabel(slot,quantity)||'Поле'}{recipeSlotRequired(slot,quantity)?' *':''}</strong>{!recipeSlotRequired(slot,quantity)&&<small>необязательно</small>}</div>
            <SlotValueEditor slot={slot} amountField={slot.id===quantity?.amountId} hideStackCount={slot.id===quantity?.inputId} verified={template.adapter.kind==='verified'} value={form.values[slot.id]} onChange={v=>setValue(slot.id,v)} onPick={index=>setTarget({id:slot.id,index})} renderIcon={renderIcon} resolveItemName={resolveItemName}/>
          </div>)}
        </section>
      })}
    </section>
    <label className="mach-field mach-recipe-name"><span>Название рецепта</span><input aria-label="Название рецепта" value={form.name} onChange={e=>{invalidate();setForm(f=>({...f,name:e.target.value}))}} maxLength={150} placeholder={recipeName()}/><small>Если не заполнить, название появится автоматически.</small></label>
    <details className="mach-recipe-advanced"><summary>Дополнительно</summary>
      <details className="mach-source"><summary>Схема механизма</summary><MachineCanvas template={template} selected={selected} values={form.values} onSelect={jump} renderIcon={renderIcon} resolveItemName={resolveItemName}/></details>
      {canReplace&&<><label className="mach-check"><input type="checkbox" checked={replace} onChange={e=>{invalidate();setReplace(e.target.checked);setConfirmedOld(false)}}/> Замена старого рецепта (удаление по точному входу, затем добавление)</label>{replace&&<div className="mach-warning"><p>Будут использованы исходные значения этого рецепта:</p><ul>{Object.entries(initial.values).map(([id,v])=><li key={id}>{template.slots.find(s=>s.id===id)?.label||id}: {valueLabel(v,resolveItemName)}</li>)}</ul><label className="mach-check"><input type="checkbox" checked={confirmedOld} onChange={e=>{invalidate();setConfirmedOld(e.target.checked)}}/> Я сверил: исходные значения совпадают с текущим рецептом в игре.</label></div>}</>}
    </details>
    {error&&<p className="mach-error" role="alert">{error}</p>}
    {replace&&<p className="mach-warning">Включена замена старого рецепта. {confirmedOld?'Старые значения подтверждены.':'Подтвердите старые значения в дополнительных настройках.'}</p>}
    {preview&&<MachinePreviewResult preview={preview} modId={template.modId} onNotice={setNotice}/>}
    {notice&&<p role="status">{notice}</p>}
    <footer className="mach-editor-footer mach-simple-save">
      {template.adapter.kind!=='legacy'&&<button type="button" disabled={busy||previewBusy||stale} onClick={()=>void generate()}>{previewBusy?'Проверяю…':template.adapter.kind==='custom'?'Подготовить черновик':'Получить файл'}</button>}
      <button type="button" disabled={busy||stale||template.status==='archived'} onClick={()=>{if(validate())onSave({...form,name:recipeName()})}} className="mach-primary">{missing.length?'Сохранить черновик':'Сохранить рецепт'}</button>
    </footer>
    {target&&<MachineItemPicker catalog={catalog} renderIcon={renderIcon} onPick={pick} onClose={closePicker}/>}
  </section>;
}
type ValueProps={slot:MachineSlot;amountField:boolean;hideStackCount:boolean;verified:boolean;value:MachineValue|undefined;onChange:(value:MachineValue|undefined)=>void;onPick:(index?:number)=>void;renderIcon:(raw:string)=>ReactNode;resolveItemName?:(raw:string)=>string|null};
function SlotValueEditor({slot,amountField,hideStackCount,verified,value,onChange,onPick,renderIcon,resolveItemName}:ValueProps){
  const clear=()=>onChange(undefined);
  if(slot.type==='item'){
    const stack=isStack(value)&&value.type==='item'?value:null;
    return <div className="mach-stack"><button type="button" className="mach-stack-picker" title={stack?itemRaw(stack):undefined} onClick={()=>onPick()}>
      {stack&&<span className="mach-icon">{renderIcon(itemRaw(stack))}</span>}<span>{stack?valueLabel(hideStackCount?{...stack,count:1}:stack,resolveItemName):'Выбрать предмет NEI'}</span>
      </button>{stack&&<>{!hideStackCount&&<label className="mach-count"><span>{stackQuantityLabel(slot.role)}</span><input type="number" min={1} value={stack.count} onChange={e=>onChange({...stack,count:e.target.valueAsNumber||0})}/></label>}<button type="button" aria-label={'Очистить '+slot.label} onClick={clear}>✕</button></>}</div>;
  }
  if(slot.type==='fluid'){
    const stack=isStack(value)&&value.type==='fluid'?value:{type:'fluid' as const,code:'',count:1000};
    return <div className="mach-fields two"><label className="mach-field"><span>ID жидкости</span><input value={stack.code} placeholder="water" onChange={e=>onChange({...stack,code:e.target.value})}/></label><label className="mach-field"><span>Объём, мБ</span><input type="number" min={1} value={stack.count} onChange={e=>onChange({...stack,count:e.target.valueAsNumber||0})}/></label>{value!==undefined&&<button type="button" onClick={clear}>Очистить</button>}</div>;
  }
  if(slot.type==='number')return <label className="mach-field"><span className="mach-sr">{amountField?'Расход на операцию, шт.':slot.label}</span><input type="number" step={amountField?1:'any'} min={amountField?1:undefined} max={amountField?2147483647:undefined} value={typeof value==='number'?value:''} onChange={e=>onChange(e.target.value===''?undefined:e.target.valueAsNumber)} /></label>;
  if(slot.type==='select')return <label className="mach-field"><span className="mach-sr">{slot.label}</span><select value={typeof value==='string'?value:''} onChange={e=>onChange(e.target.value)}><option value="">Не выбрано</option>{(slot.options??[]).map(o=><option key={o} value={o}>{o}</option>)}</select></label>;
  if(slot.type==='aspect'){
    const arr=Array.isArray(value)?value:[];const change=(i:number,v:MachineValue)=>onChange(arr.map((old,j)=>j===i?v:old));
    return <div className="mach-list-values">{arr.map((v,i)=>{const a=typeof v==='object'&&v!==null&&!Array.isArray(v)?v:{code:'',count:1};return <div key={i} className="mach-list-value"><input aria-label={`Аспект ${i+1}`} value={a.code} onChange={e=>change(i,{code:e.target.value,count:a.count})}/><input aria-label={`Количество аспекта ${i+1}`} type="number" min={1} value={a.count} onChange={e=>change(i,{code:a.code,count:e.target.valueAsNumber||0})}/><button type="button" onClick={()=>onChange(arr.filter((_,j)=>i!==j))}>✕</button></div>})}<button type="button" onClick={()=>onChange([...arr,{code:'',count:1}])}>+ Аспект</button></div>
  }
  if(slot.type==='list'){
    const arr=Array.isArray(value)?value:[];const change=(i:number,v:MachineValue)=>onChange(arr.map((old,j)=>j===i?v:old));
    return <div className="mach-list-values">{arr.map((v,i)=><div key={i} className="mach-list-value">
      {isStack(v)&&v.type==='item'?<><button type="button" className="mach-stack-picker" onClick={()=>onPick(i)}><span className="mach-icon">{renderIcon(itemRaw(v))}</span><span>{valueLabel(v,resolveItemName)}</span></button><input aria-label={`Количество предмета ${i+1}`} type="number" min={1} value={v.count} onChange={e=>change(i,{...v,count:e.target.valueAsNumber||0})}/></>
      :isStack(v)&&v.type==='fluid'?<><input aria-label={`Жидкость ${i+1}`} value={v.code} onChange={e=>change(i,{...v,code:e.target.value})}/><input aria-label={`Объём ${i+1}`} type="number" min={1} value={v.count} onChange={e=>change(i,{...v,count:e.target.valueAsNumber||0})}/></>
      :typeof v==='number'?<input aria-label={`Число ${i+1}`} type="number" step="any" value={v} onChange={e=>change(i,e.target.valueAsNumber||0)}/>:<input aria-label={`Значение ${i+1}`} value={typeof v==='string'?v:valueLabel(v)} onChange={e=>change(i,e.target.value)}/>}
      <button type="button" aria-label={`Удалить элемент ${i+1}`} onClick={()=>onChange(arr.filter((_,j)=>i!==j))}>✕</button></div>)}
      <div className="mach-actions">{(!verified||slot.id!=='fluids')&&<button type="button" onClick={()=>onPick(arr.length)}>+ Предмет</button>}{(!verified||slot.id==='fluids')&&<button type="button" onClick={()=>onChange([...arr,{type:'fluid',code:'',count:1000}])}>+ Жидкость</button>}{!verified&&<><button type="button" onClick={()=>onChange([...arr,0])}>+ Число</button><button type="button" onClick={()=>onChange([...arr,''])}>+ Текст</button></>}</div>
    </div>;
  }
  return <label className="mach-field"><span className="mach-sr">{slot.label}</span><input value={typeof value==='string'?value:''} onChange={e=>onChange(e.target.value)}/></label>;
}
