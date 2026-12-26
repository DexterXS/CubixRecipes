import {useState} from 'react';
import {slotNames,type MachineSlot,type MachineSlotRole,type MachineSlotType,type MachineTemplateDraft} from './model';
import {slotGlyph} from './MachineConstructorPalette';

export const MAX_MACHINE_SLOTS=128;
type QuickRole='input'|'output'|'parameter';
type Counts=Record<QuickRole,number>;
type Types=Record<QuickRole,MachineSlotType>;
const roles:QuickRole[]=['input','parameter','output'];
const label:Record<QuickRole,string>={input:'Вход',output:'Результат',parameter:'Параметр'};
export function generateQuickLayout(counts:Counts,types:Types,initial:MachineTemplateDraft['layout']):{layout:MachineTemplateDraft['layout'];slots:MachineSlot[]}{
  const columns=roles.map(role=>({role,count:counts[role],cols:Math.ceil(counts[role]/8)})).filter(g=>g.count>0);
  const totalCols=columns.reduce((sum,g)=>sum+g.cols,0);
  if(!totalCols||Object.values(counts).some(n=>!Number.isInteger(n)||n<0)||Object.values(counts).reduce((a,b)=>a+b,0)>MAX_MACHINE_SLOTS)throw Error('Допустимо от 1 до 128 элементов.');
  const width=Math.max(initial.width,360,80+Math.max(0,totalCols-1)*60),height=Math.max(initial.height,180,35+Math.max(...columns.map(g=>Math.min(g.count,8)-1))*50+45);
  const slots:MachineSlot[]=[];
  let col=0;
  for(const g of columns){
    for(let i=0;i<g.count;i++){
      const column=col+Math.floor(i/8),row=i%8;
      const x=totalCols>1?Math.round(40+column*(width-80)/(totalCols-1)):g.role==='input'?40:g.role==='output'?width-40:Math.round(width/2);
      slots.push({id:'slot'+(slots.length+1),label:label[g.role]+' '+(i+1),type:types[g.role],role:g.role,x,y:35+row*50,required:true});
    }
    col+=g.cols;
  }
  return {layout:{width,height},slots};
}
function QuickCount({role,count,type,onCount,onType,limit}:{role:QuickRole;count:number;type:MachineSlotType;onCount:(v:number)=>void;onType:(v:MachineSlotType)=>void;limit:number}){
  return <section className={'mach-quick-card mach-role-color-'+role}>
    <h3>{role==='input'?'Входы':role==='output'?'Результаты':'Параметры'}</h3>
    <div className="mach-quick-stepper">
      <button type="button" disabled={!count} aria-label={'Уменьшить: '+label[role]} onClick={()=>onCount(count-1)}>−</button>
      <input type="number" aria-label={'Количество: '+label[role]} min={0} max={limit} value={count} onChange={e=>onCount(e.target.valueAsNumber||0)}/>
      <button type="button" disabled={count>=limit} aria-label={'Увеличить: '+label[role]} onClick={()=>onCount(count+1)}>+</button>
    </div>
    <label className="mach-field"><span>Тип</span><select aria-label={'Тип: '+label[role]} value={type} onChange={e=>onType(e.target.value as MachineSlotType)}>{(['item','fluid','number','text','select','list','aspect','research'] as const).map(t=><option key={t} value={t}>{slotNames[t]}</option>)}</select></label>
    <div className="mach-quick-icons" aria-hidden="true">{Array.from({length:Math.min(count,12)},(_,i)=><span key={i}>{slotGlyph[type]}</span>)}{count>12&&<small>+{count-12}</small>}</div>
  </section>;
}
export function MachineQuickStart({onCreate}:{onCreate:(counts:Counts,types:Types)=>void}){
  const [counts,setCounts]=useState<Counts>({input:1,output:1,parameter:0});
  const [types,setTypes]=useState<Types>({input:'item',output:'item',parameter:'number'});
  const total=Object.values(counts).reduce((sum,n)=>sum+n,0);
  return <section className="mach-quick-start">
    <p className="mach-muted">Укажите количество элементов. Их можно будет перемещать и настраивать по отдельности.</p>
    <div className="mach-quick-grid">{(['input','output','parameter'] as const).map(role=><QuickCount key={role} role={role} count={counts[role]} type={types[role]} limit={MAX_MACHINE_SLOTS-total+counts[role]} onCount={v=>setCounts(c=>({...c,[role]:Math.max(0,Math.min(MAX_MACHINE_SLOTS-total+c[role],Math.round(v)))}))} onType={v=>setTypes(t=>({...t,[role]:v}))}/>)}</div>
    <div className="mach-quick-summary"><strong>{total} элементов</strong><small>Максимум {MAX_MACHINE_SLOTS}</small></div>
    <button type="button" className="mach-primary" disabled={!total||total>MAX_MACHINE_SLOTS} onClick={()=>onCreate(counts,types)}>Создать схему</button>
  </section>
}
