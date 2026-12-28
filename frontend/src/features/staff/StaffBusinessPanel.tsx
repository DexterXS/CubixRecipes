import {useState,type ReactNode} from 'react';
import type {Data,Event} from './api';
import {StaffStats} from './StaffStats';
import {StaffCrystalTop} from './StaffCrystalTop';
import {StaffAutomationOverview} from './StaffAutomationOverview';
import {NavIcon} from '../navigation/NavIcon';
import './staff-business.css';

/** Keep operational statistics in one place without adding another main menu row. */
export function StaffBusinessPanel({data,events,filters,serverId,onChanged}:{data:Data;events:Event[];filters:ReactNode;serverId?:string;onChanged?:()=>void}){
  const [section,setSection]=useState<'events'|'crystals'|'automation'>('events');
  const canSee=!!(data.root||data.own.length||data.managed_servers.length);
  const serverName=serverId==='hitech-mobile'?'HiTech-Mobile':'HiTech';
  const canSeeAutomation=data.root||data.managed_servers.includes(serverName);
  return <>
    {canSee&&<nav aria-label="Разделы статистики" className="st-business-nav">
      <button type="button" aria-pressed={section==='events'} onClick={()=>setSection('events')}><NavIcon name="statistics"/>События</button>
      <button type="button" aria-pressed={section==='crystals'} onClick={()=>setSection('crystals')}><NavIcon name="prices"/>Кристаллы</button>
      {canSeeAutomation&&<button type="button" aria-pressed={section==='automation'} onClick={()=>setSection('automation')} aria-label="Автоматизация" title="Автоматизация"><NavIcon name="diagnostics"/><span className="st-business-nav-full">Автоматизация</span><span className="st-business-nav-short" aria-hidden="true">Проверки</span></button>}
    </nav>}
    {section==='crystals'&&canSee?<StaffCrystalTop/>:section==='automation'&&canSeeAutomation?<StaffAutomationOverview serverName={serverName} data={data} onChanged={onChanged}/>:<StaffStats events={events} filters={filters} members={data.members}/>}
  </>;
}
