import {useRef,type PointerEvent,type KeyboardEvent,type ReactNode,type CSSProperties} from 'react';
import {isStack,itemRaw,roleNames,slotNames,valueLabel,type MachineTemplateDraft,type MachineValue,type MachineSlot} from './model';
import './machineCanvas.css';

type Props={
  template:Pick<MachineTemplateDraft,'layout'|'slots'>;
  selected?:string;values?:Record<string,MachineValue>;onSelect?:(id:string)=>void;
  onMove?:(id:string,x:number,y:number)=>void;renderIcon?:(raw:string)=>ReactNode;
  resolveItemName?:(raw:string)=>string|null;
  /** Allows touch/stylus rearrangement without hijacking normal page scrolling. */
  moveMode?:boolean;
};
type Drag={id:string;pointerId:number;sx:number;sy:number;x:number;y:number;rect:DOMRect;moved:boolean};

const symbols:Record<MachineSlot['type'],string>={item:'◇',fluid:'💧',number:'#',text:'Aa',select:'⌄',list:'≡',group:'▤',aspect:'✧',research:'⌕'};
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

export function MachineCanvas({template,selected,values,onSelect,onMove,renderIcon,resolveItemName,moveMode=false}:Props){
  const area=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag|null>(null);
  const suppressClick=useRef<string|null>(null);
  const width=Math.max(1,template.layout.width),height=Math.max(1,template.layout.height);
  const dense=template.slots.length>25||height>500||width>700;
  function handleDown(e:PointerEvent<HTMLButtonElement>,slot:MachineSlot){
    suppressClick.current=null;
    if(!onMove||e.button!==0||!area.current||(!moveMode&&e.pointerType!=='mouse'))return;
    if(drag.current)return;
    const rect=area.current.getBoundingClientRect();
    if(rect.width<=0||rect.height<=0)return;
    drag.current={id:slot.id,pointerId:e.pointerId,sx:e.clientX,sy:e.clientY,x:slot.x,y:slot.y,rect,moved:false};
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function handleMove(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||!onMove||d.pointerId!==e.pointerId)return;
    if(!d.moved&&Math.abs(e.clientX-d.sx)+Math.abs(e.clientY-d.sy)<5)return;
    d.moved=true;
    onMove(d.id,Math.round(clamp(d.x+(e.clientX-d.sx)/d.rect.width*width,0,width)),
      Math.round(clamp(d.y+(e.clientY-d.sy)/d.rect.height*height,0,height)));
  }
  function handleEnd(e:PointerEvent<HTMLButtonElement>){
    const d=drag.current;
    if(!d||d.pointerId!==e.pointerId)return;
    if(d.moved)suppressClick.current=d.id;
    drag.current=null;
    if(e.currentTarget.hasPointerCapture?.(e.pointerId))e.currentTarget.releasePointerCapture?.(e.pointerId);
  }
  function handleKey(e:KeyboardEvent<HTMLButtonElement>,slot:MachineSlot){
    if(!onMove)return;
    const delta:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(!delta[e.key])return;
    e.preventDefault();
    const [dx,dy]=delta[e.key],step=e.shiftKey?1:10;
    onMove(slot.id,clamp(slot.x+dx*step,0,width),clamp(slot.y+dy*step,0,height));
  }
  const pos=(n:number,total:number)=>clamp(n/total*100,3,97);
  const byId=new Map(template.slots.map(slot=>[slot.id,slot]));
  return <div className="mach-canvas-wrap">
    <div className={'mach-canvas'+(dense?' mach-canvas-dense':'')+(moveMode&&onMove?' mach-canvas-moving':'')} ref={area} style={{aspectRatio:`${width} / ${height}`,'--mach-layout-height':height+'px'} as CSSProperties} aria-label="Схема механизма">
      <svg className="mach-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {template.slots.map(slot=>{const target=slot.next&&byId.get(slot.next);return target?<line key={slot.id} x1={pos(slot.x,width)} x2={pos(target.x,width)} y1={pos(slot.y,height)} y2={pos(target.y,height)} stroke="currentColor" strokeDasharray="1 1"/>:null})}
      </svg>
      {template.slots.map(slot=>{
        const value=values?.[slot.id]??slot.defaultValue;
        const stack=isStack(value)&&value.type==='item'?value:null;
        return <button key={slot.id} type="button" className={`mach-slot mach-slot--${slot.role} ${selected===slot.id?'selected':''}`} style={{left:`clamp(20px, ${pos(slot.x,width)}%, calc(100% - 20px))`,top:`clamp(20px, ${pos(slot.y,height)}%, calc(100% - 31px))`}}
          title={`${slot.label||slot.id} · ${roleNames[slot.role]} · ${slotNames[slot.type]}: ${valueLabel(value,resolveItemName)}`}
          aria-label={`Слот ${slot.label||slot.id} (${slot.id})`} aria-pressed={selected===slot.id} onClick={e=>{if(e.detail!==0&&suppressClick.current===slot.id){suppressClick.current=null;return}onSelect?.(slot.id)}}
          onPointerDown={e=>handleDown(e,slot)} onPointerMove={handleMove} onPointerUp={handleEnd} onPointerCancel={handleEnd} onLostPointerCapture={handleEnd} onKeyDown={e=>handleKey(e,slot)}>
          {stack?<span className="mach-icon">{renderIcon?.(itemRaw(stack))||'◇'}</span>:<span className="mach-slot-symbol" aria-hidden="true">{symbols[slot.type]}</span>}
          <small>{slot.label||slot.id}</small>
        </button>
      })}
      {!template.slots.length&&<p className="mach-canvas-empty">Добавьте входные, выходные и служебные слоты</p>}
    </div>
    {dense&&<p className="mach-muted mach-dense-note">Крупная схема: подписи открываются при выборе слота. Для точного выбора используйте список.</p>}
    <div className="mach-legend"><span>● Вход</span><span>● Выход</span><span>● Параметр</span><span>● Декор</span></div>
    {onMove&&moveMode&&<p className="mach-muted mach-canvas-hint">Перетаскивайте слоты. Точное перемещение: стрелки клавиатуры, Shift + стрелка.</p>}
  </div>;
}
