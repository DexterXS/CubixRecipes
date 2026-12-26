import {useState,type ReactNode} from 'react';
import {TechnicalSubnav} from './TechnicalSubnav';

type View='status'|'logs';
const views:readonly {id:View;label:string}[]=[{id:'status',label:'Состояние'},{id:'logs',label:'Журнал событий'}];

/** Health and actual log feed, replacing four overlapping diagnostic screens. */
export function DiagnosticsConsolePanel({status,logs}:{status:ReactNode;logs?:ReactNode}){
  const [active,setActive]=useState<View>('status');
  if(!logs)return <>{status}</>;
  return <div className="debug-section-grid">
    <TechnicalSubnav label="Диагностика" items={views} active={active} onSelect={setActive} alwaysVisible/>
    {active==='status'?status:logs}
  </div>;
}
