import {useState,useEffect,type ReactNode} from 'react';
import {TechnicalSubnav} from './TechnicalSubnav';

type View='status'|'logs';
const views:readonly {id:View;label:string}[]=[{id:'status',label:'Состояние'},{id:'logs',label:'Журнал событий'}];

/** Health and actual log feed, replacing four overlapping diagnostic screens. */
export function DiagnosticsConsolePanel({status,logs,navRequest}:{status:ReactNode;logs?:ReactNode;navRequest?:{view?:string;revision:number}}){
  const [active,setActive]=useState<View>('status');
  useEffect(()=>{if(navRequest?.view==='status')setActive('status');else if((navRequest?.view==='logs'||navRequest?.view==='debug')&&logs)setActive('logs');},[navRequest?.revision]);
  if(!logs)return <>{status}</>;
  return <div className="debug-section-grid">
    <TechnicalSubnav label="Диагностика" items={views} active={active} onSelect={setActive} alwaysVisible/>
    {active==='status'?status:logs}
  </div>;
}
