import {useState} from 'react';
import {roleNames,slotNames,type MachineSlotRole,type MachineSlotType} from './model';
export const slotGlyph:Record<MachineSlotType,string>={item:'◇',fluid:'◈',number:'#',text:'Aa',select:'☷',list:'≡',group:'▤',aspect:'✦',research:'⌕'};
const roles:MachineSlotRole[]=['input','output','parameter','display'];
const types:Record<MachineSlotRole,MachineSlotType[]>={input:['item','fluid','list','aspect','research','text','number','select'],output:['item','fluid','list','aspect','text','number','select','research'],parameter:['number','select','text','item','fluid','list','research','aspect'],display:['group']};
const title:Record<MachineSlotRole,string>={input:'Вход',output:'Результат',parameter:'Параметр',display:'Оформление'};
export function MachineConstructorPalette({onAdd,onClose}:{onAdd:(role:MachineSlotRole,type:MachineSlotType)=>void;onClose:()=>void}){
  const [role,setRole]=useState<MachineSlotRole>('input');
  return <section className="mach-constructor-palette">
    <div className="mach-palette-roles" role="group" aria-label="Назначение элемента">{roles.map(r=><button type="button" className={'mach-role-color-'+r} aria-pressed={r===role} key={r} onClick={()=>setRole(r)}>{title[r]}</button>)}</div>
    <p className="mach-muted">Выберите тип {role==='input'?'входа':role==='output'?'результата':role==='parameter'?'параметра':'оформления'}.</p>
    <div className="mach-palette-types">{types[role].map(t=><button type="button" className={'mach-role-color-'+role} key={t} onClick={()=>{onAdd(role,t);onClose()}}><span aria-hidden="true">{slotGlyph[t]}</span><strong>{slotNames[t]}</strong></button>)}</div>
  </section>
}
