import {useCallback,useMemo,useState,type ReactNode} from 'react';
import {MachineCanvas} from './MachineCanvas';
import {createMachineIdentityResolver} from './machineIdentity';
import {MachineIdentityIcon} from './MachineIdentityBadge';
import {MachineItemPicker} from './MachineItemPicker';
import {adapterNames,cloneTemplate,isStack,itemRaw,nextSlot,roleNames,slotNames,type MachineCatalogItem,type MachineSlot,type MachineSlotRole,type MachineSlotType,type MachineTemplate,type MachineTemplateDraft} from './model';
type Props={initial:MachineTemplateDraft;adapters:MachineTemplate[];catalog:readonly MachineCatalogItem[];identityCatalog:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;renderMachineIdentityIcon:(raw:string)=>ReactNode;busy:boolean;onCancel:()=>void;onSave:(value:MachineTemplateDraft)=>void};
export function MachineTemplateEditor({initial,adapters,catalog,identityCatalog,renderIcon,renderMachineIdentityIcon,busy,onCancel,onSave}:Props){
  const [form,setForm]=useState<MachineTemplateDraft>(()=>JSON.parse(JSON.stringify(initial)));
  const [selected,setSelected]=useState(form.slots[0]?.id??'');
  const [error,setError]=useState(''),[picking,setPicking]=useState(false),[pickingIdentity,setPickingIdentity]=useState(false);
  const closeIdentityPicker=useCallback(()=>setPickingIdentity(false),[]);
  const resolveIdentity=useMemo(()=>createMachineIdentityResolver(identityCatalog),[identityCatalog]);
  const identity=resolveIdentity(form);
  const closePicker=useCallback(()=>setPicking(false),[]);
  const verified=form.adapter.kind==='verified';
  const slot=form.slots.find(s=>s.id===selected);
  const patch=(p:Partial<MachineTemplateDraft>)=>setForm(f=>({...f,...p}));
  function changeSlot(id:string,p:Partial<MachineSlot>){
    setForm(f=>({...f,slots:f.slots.map(s=>s.id===id?{...s,...p}:p.id&&s.next===id?{...s,next:p.id}:s)}));
    if(p.id)setSelected(p.id);
  }
  function add(role:MachineSlotRole){
    const same=form.slots.filter(s=>s.role===role).length;
    const n={...nextSlot(form.slots,form.layout),role,label:(role==='output'?'Результат':role==='parameter'?'Параметр':role==='display'?'Заголовок':'Вход')+' '+(same+1),type:(role==='parameter'?'number':role==='display'?'group':'item') as MachineSlotType,required:role!=='display'};
    n.x=role==='input'?40:role==='output'?form.layout.width-40:Math.round(form.layout.width/2);
    n.y=35+same*50;
    patch({slots:[...form.slots,n],layout:{...form.layout,height:Math.max(form.layout.height,n.y+45)}});setSelected(n.id);
  }
  function remove(){if(!slot)return;const next=form.slots.filter(s=>s.id!==slot.id).map(s=>s.next===slot.id?{...s,next:null}:s);patch({slots:next});setSelected(next[0]?.id??'')}
  function applyAdapter(operationId:string){
    const adapter=adapters.find(t=>t.adapter.operationId===operationId);
    if(!adapter)return;
    if(form.slots.length&&!window.confirm('Заменить текущую схему слотов канонической схемой адаптера?'))return;
    const copy=cloneTemplate(adapter);
    setForm({...copy,id:form.id,revision:form.revision,name:adapter.name,status:'active'});
    setSelected(copy.slots[0]?.id??'');
  }
  function setLayout(key:'width'|'height',value:number){
    if(!Number.isFinite(value))return;const n=Math.round(Math.max(100,Math.min(8192,value)));
    setForm(f=>({...f,layout:{...f.layout,[key]:n},slots:f.slots.map(s=>({...s,x:key==='width'?Math.min(n,s.x):s.x,y:key==='height'?Math.min(n,s.y):s.y}))}))
  }
  function move(slotId:string,x:number,y:number){changeSlot(slotId,{x:Math.max(0,Math.min(form.layout.width,x)),y:Math.max(0,Math.min(form.layout.height,y))})}
  function submit(e:React.FormEvent){e.preventDefault();setError('');
    if(!form.name.trim()||!form.modId.trim()||!form.slots.length){setError('Укажите название, ID мода и хотя бы один слот.');return;}
    if(new Set(form.slots.map(s=>s.id)).size!==form.slots.length||form.slots.some(s=>!s.id.trim())){setError('ID слотов должны быть уникальными и заполненными.');return}
    onSave({...form,name:form.name.trim(),modId:form.modId.trim(),slots:form.slots.map(s=>({...s,label:s.label.trim()||s.id,...(s.type==='select'?{options:(s.options??[]).map(o=>o.trim()).filter(Boolean)}:{})}))});
  }
  return <form className="mach-editor" onSubmit={submit}>
    <header className="mach-row"><div><p className="mach-eyebrow">КОНСТРУКТОР МЕХАНИЗМОВ</p><h2>{form.id?'Редактирование механизма':'Новый механизм'}</h2></div><button type="button" onClick={onCancel} disabled={busy}>← Назад</button></header>
    <p className="mach-muted">Выберите готовый механизм или укажите свои входы, результаты и параметры.</p>
    <div className="mach-fields two">
      <label className="mach-field span-all"><span>Механизм из библиотеки</span><select value={verified?form.adapter.operationId??'':form.adapter.kind} onChange={e=>{
        if(e.target.value==='custom'){if(verified&&!window.confirm('Отвязать документированный адаптер? Экспорт станет недоступен.'))return; patch({adapter:{kind:'custom',template:''}})}else if(e.target.value!=='legacy')applyAdapter(e.target.value);
      }}>
        <option value="custom">Создать свой</option>
        {form.adapter.kind==='legacy'&&<option value="legacy">Импортированный шаблон</option>}
        {adapters.map(a=><option key={a.adapter.operationId} value={a.adapter.operationId??''}>{a.modId} — {a.name}</option>)}
      </select></label>
      <label className="mach-field"><span>Название механизма</span><input aria-label="Название механизма" value={form.name} onChange={e=>patch({name:e.target.value})} required maxLength={150}/><small>Показывается как название операции рядом с предметом NEI.</small></label>
      <label className="mach-field"><span>ID мода</span><input value={form.modId} onChange={e=>patch({modId:e.target.value})} required disabled={verified}/></label>
    </div>
    <section className="mach-bind-machine">
      <h3>Предмет механизма</h3>
      <div className="mach-machine-identity"><MachineIdentityIcon identity={identity} renderIcon={renderMachineIdentityIcon}/><div>
        <strong>{identity.raw?identity.title:'Предмет не привязан'}</strong>
        <small>{identity.raw?(form.machineItem?'Выбран вручную':'Определён автоматически')+' · '+identity.raw:'Выберите сам блок механизма в NEI.'}</small>
      </div></div>
      <div className="mach-actions">
        <button type="button" onClick={()=>setPickingIdentity(true)}>{identity.raw?'Изменить предмет':'Выбрать предмет NEI'}</button>
        {form.machineItem!==undefined&&<button type="button" onClick={()=>{setForm(f=>{const {machineItem:_old,...rest}=f;return rest})}}>Определить автоматически</button>}
        {form.machineItem!==null&&(identity.raw||form.machineItem)&&<button type="button" onClick={()=>patch({machineItem:null})}>Отвязать предмет</button>}
      </div>
    </section>
    {pickingIdentity&&<MachineItemPicker catalog={identityCatalog} renderIcon={renderMachineIdentityIcon} catalogOnly onClose={closeIdentityPicker} onPick={v=>{if(v.type==='item'&&!v.code.endsWith(':*')){
      const machineItem={...v,type:'item' as const,count:1 as const};
      setForm(f=>{
        const bound={...f,machineItem};
        if(f.adapter.kind!=='custom')return bound;
        const chosen=resolveIdentity(bound);
        return {...bound,name:f.name.trim()?f.name:(chosen.raw?chosen.title:f.name),modId:f.modId.trim()?f.modId:v.code.split(':')[0]};
      });
      setPickingIdentity(false);
    }}}/>}
    {verified?<p className="mach-muted">Поля готового механизма уже настроены.</p>:<p className="mach-warning">Свой механизм можно хранить на сайте. Для файла игры нужен известный формат.</p>}
    <h3>Поля рецепта</h3>
    <div className="mach-template-grid mach-template-simple">
      <section>
        {(['input','output','parameter','display'] as const).map(role=><section className={'mach-slot-role mach-role-'+role} key={role}>
          <div className="mach-row"><strong>{role==='input'?'Входы':role==='output'?'Результаты':role==='parameter'?'Параметры':'Оформление'}</strong>
            {!verified&&<button type="button" className="mach-add" onClick={()=>add(role)}>+ {role==='input'?'Вход':role==='output'?'Результат':role==='parameter'?'Параметр':'Заголовок'}</button>}</div>
          <div className="mach-slot-list">{form.slots.filter(s=>s.role===role).map(s=><button type="button" key={s.id} aria-pressed={selected===s.id} onClick={()=>setSelected(s.id)}>{s.label||slotNames[s.type]}<small>{slotNames[s.type]}</small></button>)}</div>
        </section>)}
        <details className="mach-source"><summary>Визуальная схема (необязательно)</summary>
          <div className="mach-layout-head"><label>Ширина <input type="number" min={100} max={8192} value={form.layout.width} onChange={e=>setLayout('width',e.target.valueAsNumber)}/></label>
            <label>Высота <input type="number" min={100} max={8192} value={form.layout.height} onChange={e=>setLayout('height',e.target.valueAsNumber)}/></label></div>
          <MachineCanvas template={form} selected={selected} onSelect={setSelected} onMove={move}/>
        </details>
      </section>
      {slot&&<section className="mach-inspector" aria-label="Параметры слота">
        <h3>Настроить: {slot.label||slotNames[slot.type]}</h3>
        <div className="mach-fields two">
          <label className="mach-field"><span>Название слота</span><input value={slot.label} onChange={e=>changeSlot(slot.id,{label:e.target.value})}/></label>
          <label className="mach-field"><span>Тип</span><select value={slot.type} disabled={verified} onChange={e=>changeSlot(slot.id,{type:e.target.value as MachineSlotType,defaultValue:null,options:[],...(e.target.value==='group'?{role:'display' as const,required:false}:{})})}>{Object.entries(slotNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
          {slot.role!=='display'&&<label className="mach-check span-all"><input type="checkbox" checked={slot.required} disabled={verified} onChange={e=>changeSlot(slot.id,{required:e.target.checked})}/> Обязательный</label>}
          {!verified&&slot.type==='select'&&<label className="mach-field span-all"><span>Варианты (по одному в строке)</span><textarea value={(slot.options??[]).join('\n')} onChange={e=>changeSlot(slot.id,{options:e.target.value.split('\n')})}/></label>}
          {!verified&&slot.role!=='display'&&slot.type==='item'&&<div className="mach-field span-all"><span>Предмет по умолчанию</span><button type="button" className="mach-stack-picker" onClick={()=>setPicking(true)}>{isStack(slot.defaultValue)&&slot.defaultValue.type==='item'?<><span className="mach-icon">{renderIcon(itemRaw(slot.defaultValue))}</span>{itemRaw(slot.defaultValue)}</>:'Выбрать предмет NEI'}</button>{isStack(slot.defaultValue)&&<label className="mach-field"><span>Кол-во по умолчанию</span><input type="number" min={1} value={slot.defaultValue.count} onChange={e=>{const n=e.target.valueAsNumber;if(isStack(slot.defaultValue)&&Number.isSafeInteger(n)&&n>0)changeSlot(slot.id,{defaultValue:{...slot.defaultValue,count:n}})}}/></label>}{slot.defaultValue!=null&&<button type="button" onClick={()=>changeSlot(slot.id,{defaultValue:null})}>Очистить значение</button>}</div>}
          {!verified&&slot.role!=='display'&&slot.type==='fluid'&&<div className="mach-fields two span-all"><label className="mach-field"><span>Жидкость по умолчанию</span><input placeholder="water" value={isStack(slot.defaultValue)?slot.defaultValue.code:''} onChange={e=>changeSlot(slot.id,{defaultValue:e.target.value.trim()?{type:'fluid',code:e.target.value,count:isStack(slot.defaultValue)?slot.defaultValue.count:1000}:null})}/></label>{isStack(slot.defaultValue)&&<label className="mach-field"><span>Объём мБ</span><input type="number" min={1} value={slot.defaultValue.count} onChange={e=>{const n=e.target.valueAsNumber;if(isStack(slot.defaultValue)&&Number.isSafeInteger(n)&&n>0)changeSlot(slot.id,{defaultValue:{...slot.defaultValue,count:n}})}}/></label>}</div>}
          {!verified&&slot.role!=='display'&&slot.type==='number'&&<label className="mach-field span-all"><span>Значение по умолчанию</span><input type="number" value={typeof slot.defaultValue==='number'?slot.defaultValue:''} onChange={e=>changeSlot(slot.id,{defaultValue:e.target.value===''?null:e.target.valueAsNumber})}/></label>}
          {!verified&&slot.role!=='display'&&['text','research','select'].includes(slot.type)&&<label className="mach-field span-all"><span>Значение по умолчанию</span><input value={typeof slot.defaultValue==='string'?slot.defaultValue:''} onChange={e=>changeSlot(slot.id,{defaultValue:e.target.value})}/></label>}
          <details className="mach-source span-all"><summary>Технические настройки поля</summary><div className="mach-fields two">
          <label className="mach-field"><span>ID слота</span><input key={slot.id} defaultValue={slot.id} disabled={verified} onBlur={e=>{const id=e.target.value.trim();if(id===slot.id)return;if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id)||form.slots.some(s=>s.id===id)){e.target.value=slot.id;setError('ID слота должен быть уникальным и состоять из букв, цифр и подчёркиваний.');return}changeSlot(slot.id,{id});setError('')}}/></label>
          <label className="mach-field"><span>Назначение</span><select value={slot.role} disabled={verified||slot.type==='group'} onChange={e=>changeSlot(slot.id,{role:e.target.value as MachineSlotRole,...(e.target.value==='display'?{required:false,defaultValue:null}:{})})}>{Object.entries(roleNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
          <label className="mach-field"><span>X</span><input type="number" min={0} max={form.layout.width} value={slot.x} onChange={e=>Number.isFinite(e.target.valueAsNumber)&&move(slot.id,e.target.valueAsNumber,slot.y)}/></label>
          <label className="mach-field"><span>Y</span><input type="number" min={0} max={form.layout.height} value={slot.y} onChange={e=>Number.isFinite(e.target.valueAsNumber)&&move(slot.id,slot.x,e.target.valueAsNumber)}/></label>
          <div className="mach-directions span-all" aria-label="Перемещение слота">
            {([['←',-10,0,'Влево'],['↑',0,-10,'Вверх'],['↓',0,10,'Вниз'],['→',10,0,'Вправо']] as const).map(([text,x,y,label])=><button key={label} type="button" aria-label={label} onClick={()=>move(slot.id,slot.x+x,slot.y+y)}>{text}</button>)}
          </div>
          {!verified&&<label className="mach-field span-all"><span>Связь с другим слотом</span><select value={slot.next??''} onChange={e=>changeSlot(slot.id,{next:e.target.value||null})}><option value="">Нет</option>{form.slots.filter(s=>s.id!==slot.id).map(s=><option key={s.id} value={s.id}>{s.label} ({s.id})</option>)}</select></label>}
          {!verified&&slot.next&&<label className="mach-field span-all"><span>Разделитель списка</span><input value={slot.separator??''} onChange={e=>changeSlot(slot.id,{separator:e.target.value})}/></label>}
          </div></details>
        </div>
        {!verified&&<button type="button" className="mach-danger" onClick={remove}>Удалить поле</button>}
      </section>}
    </div>
    <details className="mach-source"><summary>Дополнительно</summary>
      <label className="mach-field"><span>Описание</span><textarea rows={2} value={form.description} onChange={e=>patch({description:e.target.value})}/></label>
      {form.adapter.kind==='custom'&&<label className="mach-field"><span>Черновик сигнатуры ZenScript (необязательно)</span><textarea rows={3} value={form.adapter.template} onChange={e=>patch({adapter:{kind:'custom',template:e.target.value}})} placeholder="mods.myMod.Machine.addRecipe({output}, {input});"/><small>Один вызов с ID полей в фигурных скобках. Только для просмотра текста.</small></label>}
      {form.adapter.kind!=='custom'&&form.adapter.template&&<details className="mach-source"><summary>Исходный шаблон</summary><pre>{form.adapter.template}</pre></details>}
    </details>
    {picking&&slot&&<MachineItemPicker catalog={catalog} renderIcon={renderIcon} onClose={closePicker} onPick={v=>{changeSlot(slot.id,{defaultValue:v});setPicking(false)}}/>}
    {error&&<p role="alert" className="mach-error">{error}</p>}
    <footer className="mach-editor-footer mach-simple-save"><button type="submit" className="mach-primary" disabled={busy}>Сохранить механизм</button></footer>
  </form>;
}
