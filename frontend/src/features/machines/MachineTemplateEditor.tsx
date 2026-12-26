import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {MachineCanvas} from './MachineCanvas';
import {createMachineIdentityResolver} from './machineIdentity';
import {MachineIdentityIcon} from './MachineIdentityBadge';
import {MachineItemPicker} from './MachineItemPicker';
import {cloneTemplate,nextSlot,roleNames,slotNames,type MachineCatalogItem,type MachineSlot,type MachineSlotRole,type MachineSlotType,type MachineTemplate,type MachineTemplateDraft} from './model';
import {MachineSlotInspector} from './MachineSlotInspector';
import {MachineSettingsPanel} from './MachineSettingsPanel';
import {MachineConstructorPalette,slotGlyph} from './MachineConstructorPalette';
import {MachineQuickStart,generateQuickLayout,MAX_MACHINE_SLOTS} from './MachineQuickStart';
import './machineConstructor.css';
type Props={initial:MachineTemplateDraft;adapters:MachineTemplate[];catalog:readonly MachineCatalogItem[];identityCatalog:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;renderMachineIdentityIcon:(raw:string)=>ReactNode;busy:boolean;onCancel:()=>void;onSave:(value:MachineTemplateDraft)=>void};
export function MachineTemplateEditor({initial,adapters,catalog,identityCatalog,renderIcon,renderMachineIdentityIcon,busy,onCancel,onSave}:Props){
  const [form,setForm]=useState<MachineTemplateDraft>(()=>JSON.parse(JSON.stringify(initial)));
  const [selected,setSelected]=useState('');
  const [menu,setMenu]=useState<'machine'|'palette'|'layout'|'quick'|null>(null);
  const [view,setView]=useState<'scheme'|'list'>('scheme');
  const [moveMode,setMoveMode]=useState(false),[slotQuery,setSlotQuery]=useState('');
  const [focused,setFocused]=useState(false),[linkSource,setLinkSource]=useState('');
  const [error,setError]=useState(''),[picking,setPicking]=useState(false),[pickingIdentity,setPickingIdentity]=useState(false);
  const closeIdentityPicker=useCallback(()=>setPickingIdentity(false),[]);
  const resolveIdentity=useMemo(()=>createMachineIdentityResolver(identityCatalog),[identityCatalog]);
  const identity=resolveIdentity(form);
  const closePicker=useCallback(()=>setPicking(false),[]);
  const verified=form.adapter.kind==='verified';
  const slot=form.slots.find(s=>s.id===selected);
  const patch=(p:Partial<MachineTemplateDraft>)=>setForm(f=>({...f,...p}));
  function changeSlot(id:string,p:Partial<MachineSlot>):boolean{
    if(p.next){
      const seen=new Set([id]);let next:string|null|undefined=p.next;
      while(next){if(seen.has(next)){setError('Связь создаёт цикл. Выберите другой элемент.');return false}seen.add(next);const target=form.slots.find(s=>s.id===next);if(!target){setError('Связь указывает на отсутствующий элемент.');return false}next=target.next;}
      setError('');
    }
    setForm(f=>({...f,slots:f.slots.map(s=>s.id===id?{...s,...p}:p.id&&s.next===id?{...s,next:p.id}:s)}));
    if(p.id)setSelected(p.id);
    return true;
  }
  function add(role:MachineSlotRole,type:MachineSlotType){
    if(form.slots.length>=MAX_MACHINE_SLOTS){setError('Максимум 128 элементов в схеме.');return}
    const same=form.slots.filter(s=>s.role===role).length;
    const n={...nextSlot(form.slots,form.layout),role,label:(role==='output'?'Результат':role==='parameter'?'Параметр':role==='display'?'Заголовок':'Вход')+' '+(same+1),type,required:role!=='display'};
    n.x=role==='input'?40:role==='output'?form.layout.width-40:Math.round(form.layout.width/2);
    // First free position in this column, including user-moved or decorative
    // nodes. A deleted element leaves a reusable gap instead of an overlap.
    n.y=35;
    while(n.y+45<=8192&&form.slots.some(s=>Math.abs(s.x-n.x)<44&&Math.abs(s.y-n.y)<44))n.y+=50;
    if(n.y+45>8192){setError('В схеме больше нет свободного места для элемента. Увеличьте ширину или переместите существующие элементы.');return}
    setError('');
    patch({slots:[...form.slots,n],layout:{...form.layout,height:Math.max(form.layout.height,n.y+45)}});setSelected(n.id);setFocused(true);setMoveMode(false);
  }
  function quickCreate(counts:Parameters<typeof generateQuickLayout>[0],types:Parameters<typeof generateQuickLayout>[1]){
    if(form.slots.length||form.adapter.kind!=='custom')return;
    try{patch(generateQuickLayout(counts,types,form.layout));setMenu(null);setView('scheme');setSelected('');setFocused(false);setMoveMode(false);setError('')}catch(e){setError(e instanceof Error?e.message:String(e))}
  }
  function remove(){if(!slot)return;const next=form.slots.filter(s=>s.id!==slot.id).map(s=>s.next===slot.id?{...s,next:null}:s);patch({slots:next});setSelected('');setFocused(false)}
  function applyAdapter(operationId:string){
    const adapter=adapters.find(t=>t.adapter.operationId===operationId);
    if(!adapter)return;
    if(form.slots.length&&!window.confirm('Заменить текущую схему слотов канонической схемой адаптера?'))return;
    const copy=cloneTemplate(adapter);
    setForm({...copy,id:form.id,revision:form.revision,name:adapter.name,status:'active'});
    setSelected('');setFocused(false);setView('scheme');setLinkSource('');
  }
  function setLayout(key:'width'|'height',value:number){
    if(!Number.isFinite(value))return;const n=Math.round(Math.max(100,Math.min(8192,value)));
    setForm(f=>({...f,layout:{...f.layout,[key]:n},slots:f.slots.map(s=>({...s,x:key==='width'?Math.min(n,s.x):s.x,y:key==='height'?Math.min(n,s.y):s.y}))}))
  }
  function move(slotId:string,x:number,y:number){changeSlot(slotId,{x:Math.max(0,Math.min(form.layout.width,x)),y:Math.max(0,Math.min(form.layout.height,y))})}
  function submit(e:React.FormEvent){e.preventDefault();if(menu||pickingIdentity||picking)return;setError('');
    if(!form.name.trim()||!form.modId.trim()){setError('Укажите название и ID мода в настройках механизма.');setMenu('machine');return;}
    if(linkSource){setError('Завершите или отмените выбор связи.');return;}
    if(!form.slots.length){setError('Добавьте хотя бы один элемент схемы.');setMenu(form.adapter.kind==='custom'?'quick':'palette');return;}
    if(new Set(form.slots.map(s=>s.id)).size!==form.slots.length||form.slots.some(s=>!s.id.trim())){setError('ID слотов должны быть уникальными и заполненными.');return}
    onSave({...form,name:form.name.trim(),modId:form.modId.trim(),slots:form.slots.map(s=>({...s,label:s.label.trim()||s.id,...(s.type==='select'?{options:(s.options??[]).map(o=>o.trim()).filter(Boolean)}:{})}))});
  }
  const closeMenu=useCallback(()=>setMenu(null),[]);
  function selectSlot(id:string){
    if(linkSource){
      if(changeSlot(linkSource,{next:id})){setLinkSource('');setSelected(linkSource);setFocused(true)}
      return;
    }
    setSelected(id);if(!moveMode)setFocused(true);
  }
  function beginLink(){if(!slot||verified)return;setLinkSource(slot.id);setView('scheme');setMoveMode(false);setFocused(false);setError('')}
  function cancelLink(){setSelected(linkSource);setLinkSource('');setFocused(true);setError('')}
  function showScheme(){setFocused(false);setSelected('')}
  const visibleSlots=form.slots.filter(s=>`${s.label} ${s.id} ${slotNames[s.type]} ${roleNames[s.role]}`.toLocaleLowerCase().includes(slotQuery.trim().toLocaleLowerCase()));
  const counts=useMemo(()=>Object.fromEntries((['input','output','parameter','display'] as const).map(role=>[role,form.slots.filter(s=>s.role===role).length])),[form.slots]);
  return <form className="mach-editor mach-graphical-constructor" onSubmit={submit}>
    <header className="mach-constructor-head">
      <div className="mach-machine-identity"><MachineIdentityIcon identity={identity} renderIcon={renderMachineIdentityIcon}/><div>
        <p className="mach-eyebrow">КОНСТРУКТОР</p><h2>{identity.raw?identity.title:form.name||'Новый механизм'}</h2>
        <small>{verified?'Готовая схема · поля защищены':form.adapter.kind==='legacy'?'Импортированная схема':'Своя схема'}</small>
      </div></div>
      <button type="button" onClick={onCancel} disabled={busy}>← Назад</button>
    </header>
    <div className="mach-constructor-tools-bar">
      <button type="button" onClick={()=>setMenu('machine')}>⚙ Настройки механизма</button>
      <button type="button" onClick={()=>setMenu('layout')}>▦ Размер схемы</button>
      {!form.machineItem&&!identity.raw&&!verified&&<button type="button" onClick={()=>setPickingIdentity(true)}>Выбрать предмет NEI</button>}
    </div>
    <div className={'mach-constructor-body '+(focused&&slot?'mach-focus-slot':'')}>
      <section className="mach-constructor-visual" aria-label="Графический редактор">
        <header className="mach-constructor-visual-head"><div className="mach-constructor-view-toggle" role="group" aria-label="Вид схемы">
          <button type="button" aria-pressed={view==='scheme'} onClick={()=>setView('scheme')}>Схема</button>
          <button type="button" disabled={!!linkSource} aria-pressed={view==='list'} onClick={()=>setView('list')}>Список ({form.slots.length})</button>
        </div>{!verified&&<button type="button" disabled={!!linkSource} className="mach-primary" onClick={()=>setMenu('palette')}>+ Элемент</button>}</header>
        <div className="mach-constructor-counts">{(['input','output','parameter','display'] as const).filter(role=>counts[role]>0).map(role=><span className={'mach-role-color-'+role} key={role}>{roleNames[role]} · {counts[role]}</span>)}</div>
        {!form.slots.length&&form.adapter.kind==='custom'&&<div className="mach-quick-empty"><strong>Создайте свою схему</strong><small>Задайте число входов, результатов и параметров.</small><button type="button" className="mach-primary" onClick={()=>setMenu('quick')}>Быстро создать схему</button></div>}
        {form.slots.length>0&&(view==='scheme'?<>
          <div className="mach-constructor-canvas-toolbar">{linkSource?<><button type="button" onClick={cancelLink}>Отмена связи</button><small>Выберите элемент, с которым нужно связать выбранный.</small></>:<><button type="button" aria-pressed={moveMode} onClick={()=>{setMoveMode(v=>!v);setFocused(false)}}>{moveMode?'✓ Перемещение':'↕ Переместить'}</button>
            <small>{moveMode?'Перетаскивайте элементы. Нажмите снова, чтобы закончить.':'Нажмите элемент, чтобы настроить.'}</small></>}</div>
          <MachineCanvas template={form} selected={selected} onSelect={selectSlot} onMove={linkSource?undefined:move} moveMode={moveMode} renderIcon={renderIcon}/>
        </>:<section className="mach-constructor-list">
          <label className="mach-field"><span className="mach-sr">Поиск элементов</span><input value={slotQuery} onChange={e=>setSlotQuery(e.target.value)} placeholder="Найти элемент…"/></label>
          {!visibleSlots.length&&<p className="mach-muted">Элементы не найдены.</p>}
          {(['input','output','parameter','display'] as const).map(role=>{const slots=visibleSlots.filter(s=>s.role===role);return slots.length>0&&<div className="mach-constructor-list-group" key={role}><h3>{roleNames[role]}</h3>{slots.map(s=><button type="button" key={s.id} className={'mach-role-color-'+role} aria-pressed={selected===s.id} onClick={()=>{setMoveMode(false);setSelected(s.id);setFocused(true)}}><span aria-hidden="true">{slotGlyph[s.type]}</span><div><strong>{s.label||s.id}</strong><small>{slotNames[s.type]}</small></div><b aria-hidden="true">›</b></button>)}</div>})}
        </section>)}
      </section>
      {slot&&focused?<MachineSlotInspector key={slot.id} form={form} slot={slot} verified={verified} renderIcon={renderIcon} changeSlot={changeSlot} move={move} remove={remove} setPicking={setPicking} setError={setError} onClose={showScheme} onLink={beginLink}/>:<aside className="mach-constructor-placeholder"><span aria-hidden="true">◇</span><strong>Выберите элемент</strong><small>Параметры выбранного элемента появятся здесь.</small></aside>}
    </div>
    <p className="mach-constructor-hint mach-muted">{verified?'Можно менять подписи, внешний вид и привязку предмета. Типы и ID защищены.':'Схема хранится на сайте. Для файла игры нужен известный формат.'}</p>
    {error&&<p role="alert" className="mach-error">{error}</p>}
    <footer className="mach-editor-footer mach-constructor-footer"><small>{form.slots.length} элементов</small><button type="submit" className="mach-primary" disabled={busy}>Сохранить механизм</button></footer>
    {menu&&<ConstructorDialog title={menu==='machine'?'Настройки механизма':menu==='palette'?'Добавить элемент':menu==='quick'?'Быстро создать схему':'Размер схемы'} onClose={closeMenu} nested={pickingIdentity||picking} done={menu==='machine'||menu==='layout'}>
      {menu==='machine'?<MachineSettingsPanel form={form} verified={verified} identity={identity} adapters={adapters} renderMachineIdentityIcon={renderMachineIdentityIcon} patch={patch} applyAdapter={applyAdapter} setPickingIdentity={setPickingIdentity} onAutomatic={()=>{setForm(f=>{const {machineItem:_old,...rest}=f;return rest})}}/>:
      menu==='palette'?<MachineConstructorPalette onAdd={add} onClose={closeMenu}/>:menu==='quick'?<MachineQuickStart onCreate={quickCreate}/>:
      <div className="mach-fields two"><label className="mach-field"><span>Ширина</span><input type="number" min={100} max={8192} value={form.layout.width} onChange={e=>setLayout('width',e.target.valueAsNumber)}/></label>
        <label className="mach-field"><span>Высота</span><input type="number" min={100} max={8192} value={form.layout.height} onChange={e=>setLayout('height',e.target.valueAsNumber)}/></label><p className="mach-muted span-all">Координаты элементов сохраняются в пределах схемы.</p></div>}
    </ConstructorDialog>}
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

    {picking&&slot&&<MachineItemPicker catalog={catalog} renderIcon={renderIcon} onClose={closePicker} onPick={v=>{changeSlot(slot.id,{defaultValue:v});setPicking(false)}}/>}
  </form>;
}
function ConstructorDialog({title,onClose,children,nested,done}:{title:string;onClose:()=>void;children:ReactNode;nested:boolean;done:boolean}){
  const panel=useRef<HTMLElement>(null),returnFocus=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    returnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    panel.current?.focus();return()=>returnFocus.current?.focus();
  },[]);
  useEffect(()=>{
    if(nested)return;
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();onClose();return}
      if(e.key!=='Tab'||!panel.current)return;
      const nodes=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')).filter(el=>el.offsetParent!==null);
      if(!nodes.length)return;
      const first=nodes[0],last=nodes[nodes.length-1];
      if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel.current)){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    };
    document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
  },[nested,onClose]);
  return <div className="mach-overlay mach-constructor-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!nested)onClose()}}>
    <section className="mach-picker mach-constructor-dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
      <header className="mach-row"><h2>{title}</h2><button type="button" aria-label="Закрыть настройки" onClick={onClose}>✕</button></header>
      {children}
      {done&&<footer><button type="button" className="mach-primary" onClick={onClose}>Готово</button></footer>}
    </section>
  </div>
}
