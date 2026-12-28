import {useState,useEffect,type ReactNode} from 'react';
import {TechnicalSubnav} from './TechnicalSubnav';

type View='status'|'logs'|'staff';
type NavRequest={view?:string;revision:number};
const views:readonly {id:View;label:string}[]=[{id:'status',label:'Состояние'},{id:'logs',label:'Журнал событий'},{id:'staff',label:'Персонал'}];

/** Health, log feed and rare owner-only integration maintenance in one section. */
export function DiagnosticsConsolePanel({status,logs,staff,navRequest}:{status:ReactNode;logs?:ReactNode;staff?:(request?:NavRequest)=>ReactNode;navRequest?:NavRequest}){
  const [active,setActive]=useState<View>(()=>navRequest?.view?.startsWith('staff-')&&staff?'staff':(navRequest?.view==='logs'||navRequest?.view==='debug')&&logs?'logs':'status');
  const [staffRequest,setStaffRequest]=useState<NavRequest|undefined>(()=>navRequest?.view?.startsWith('staff-')?navRequest:undefined);
  useEffect(()=>{
    if(navRequest?.view==='status')setActive('status');
    else if((navRequest?.view==='logs'||navRequest?.view==='debug')&&logs)setActive('logs');
    else if(navRequest?.view?.startsWith('staff-')&&staff){setStaffRequest(navRequest);setActive('staff');}
  },[navRequest?.revision]);
  const available=views.filter(v=>v.id==='status'||(v.id==='logs'&&logs)||(v.id==='staff'&&staff));
  const selected=available.some(v=>v.id===active)?active:'status';
  if(available.length===1)return <>{status}</>;
  return <div className="debug-section-grid">
    <TechnicalSubnav label="Диагностика" items={available} active={selected} onSelect={v=>{setStaffRequest(undefined);setActive(v);}} alwaysVisible/>
    {selected==='status'?status:selected==='logs'?logs:staff?.(staffRequest)}
  </div>;
}
