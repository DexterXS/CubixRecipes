import {useRef,type PointerEvent,type ReactNode} from 'react';
import {isStack,itemRaw,roleNames,slotNames,valueLabel,type MachineTemplateDraft,type MachineValue,type MachineSlot} from './model';
type Props={
  template:Pick<MachineTemplateDraft,'layout'|'slots'>;
  selected?:string;values?:Record<string,MachineValue>;onSelect?:(id:string)=>void;
  onMove?:(id:string,x:number,y:number)=>void;renderIcon?:(raw:string)=>ReactNode;
  resolveItemName?:(raw:string)=>string|null;
};
export function MachineCanvas({template,selected,values,onSelect,onMove,renderIcon,resolveItemName}:Props){
  const area=useRef<HTMLDivElement>(null);
  const drag=useRef<{id:string;sx:number;sy:number;x:number;y:number;rect:DOMRect}|null>(null);
  const width=Math.max(1,template.layout.width),height=Math.max(1,template.layout.height);
  const dense=template.slots.length>25;
  function handleDown(e:PointerEvent<HTMLButtonElement>,slot:MachineSlot){
    if(!onMove||e.pointerType!=='mouse'||e.button!==0||!area.current)return;
    const rect=area.current.getBoundingClientRect();
    drag.current={id:slot.id,sx:e.clientX,sy:e.clientY,x:slot.x,y:slot.y,rect};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function handleMove(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;if(!d||!onMove||d.rect.width<=0||d.rect.height<=0)return;
    if(Math.abs(e.clientX-d.sx)+Math.abs(e.clientY-d.sy)<3)return;
    onMove(d.id,Math.round(Math.max(0,Math.min(width,d.x+(e.clientX-d.sx)/d.rect.width*width))),
      Math.round(Math.max(0,Math.min(height,d.y+(e.clientY-d.sy)/d.rect.height*height))));
  }
  const pos=(n:number,total:number)=>Math.max(3,Math.min(97,n/total*100));
  return <div className="mach-canvas-wrap">
    <div className={'mach-canvas'+(dense?' mach-canvas-dense':'')} ref={area} style={{aspectRatio:`${width} / ${height}`}} aria-label="Схема механизма">
      <svg className="mach-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {template.slots.map(slot=>{const target=template.slots.find(s=>s.id===slot.next);return target?<line key={slot.id} x1={pos(slot.x,width)} x2={pos(target.x,width)} y1={pos(slot.y,height)} y2={pos(target.y,height)} stroke="currentColor" strokeDasharray="1 1"/>:null})}
      </svg>
      {template.slots.map(slot=>{
        const value=values?.[slot.id]??slot.defaultValue;
        const stack=isStack(value)&&value.type==='item'?value:null;
        return <button key={slot.id} type="button" className={`mach-slot mach-slot--${slot.role} ${selected===slot.id?'selected':''}`} style={{left:`clamp(20px, ${pos(slot.x,width)}%, calc(100% - 20px))`,top:`clamp(20px, ${pos(slot.y,height)}%, calc(100% - 31px))`}}
          title={`${slot.label||slot.id} · ${roleNames[slot.role]} · ${slotNames[slot.type]}: ${valueLabel(value,resolveItemName)}`}
          aria-label={`Слот ${slot.label||slot.id} (${slot.id})`} onClick={()=>onSelect?.(slot.id)}
          onPointerDown={e=>handleDown(e,slot)} onPointerMove={handleMove} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}>
          {stack?<span className="mach-icon">{renderIcon?.(itemRaw(stack))||'◇'}</span>:<span aria-hidden="true">{slot.type==='number'?'#':slot.type==='fluid'?'💧':slot.type==='item'?'◇':slot.role==='display'?'▤':'≡'}</span>}
          <small>{slot.label||slot.id}</small>
        </button>
      })}
      {!template.slots.length&&<p className="mach-canvas-empty">Добавьте входные, выходные и служебные слоты</p>}
    </div>
    {dense&&<p className="mach-muted mach-dense-note">Крупная схема: подписи открываются при выборе слота. Для точного выбора используйте список полей.</p>}
    <div className="mach-legend"><span>● Вход</span><span>● Выход</span><span>● Параметр</span><span>● Декор</span></div>
  </div>;
}
