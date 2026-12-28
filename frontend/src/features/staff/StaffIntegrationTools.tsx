import {useEffect,useRef,useState} from 'react';
import {NavIcon} from '../navigation/NavIcon';
import {StaffDirectSourcePreview} from './StaffDirectSourcePreview';
import StaffTelegramMigration from './StaffTelegramMigration';
import {StaffTelegramArchiveReview} from './StaffTelegramArchive';
import './staff.css';
import './staff-dossier.css';
import './staff-integration-tools.css';

type Tool='source'|'migration'|'archive';
const tools: readonly {id:Tool;title:string;description:string;icon:string}[]=[
  {id:'source',title:'Прямое чтение таблицы',description:'Проверка подключения Google Sheets',icon:'diagnostics'},
  {id:'migration',title:'Старые привязки Telegram',description:'Исторические пакеты переноса',icon:'staff'},
  {id:'archive',title:'Полный архив Telegram',description:'Контрольные суммы и квитанции',icon:'folder'},
];
const fromView=(v:string|undefined):Tool|null=>v==='staff-source'?'source':v==='staff-migration'?'migration':v==='staff-archive'?'archive':null;
/** Rare owner-only diagnostics. Merely opening a tool never fetches or writes data. */
export default function StaffIntegrationTools({isRoot,navRequest}:{isRoot:boolean;navRequest?:{view?:string;revision:number}}){
  const [active,setActive]=useState<Tool|null>(()=>fromView(navRequest?.view));
  const targets=useRef<Partial<Record<Tool,HTMLButtonElement|null>>>({});
  useEffect(()=>{
    const next=fromView(navRequest?.view);setActive(next);
    if(next){const button=targets.current[next];button?.focus({preventScroll:true});button?.scrollIntoView?.({block:'start',behavior:'smooth'});}
  },[navRequest?.revision]);
  if(!isRoot)return null;
  return <section className='staff-page staff-integration-tools' aria-label='Интеграции персонала'>
    <header className='staff-integration-head'><h2>Интеграции персонала</h2><p>Служебные проверки и архив миграции. Не влияют на обычную работу персонала.</p></header>
    <div className='staff-integration-list'>{tools.map(tool=><section className='staff-integration-item' key={tool.id}>
      <button ref={el=>{targets.current[tool.id]=el;}} className='staff-integration-toggle' type='button' aria-expanded={active===tool.id} aria-controls={'staff-integration-'+tool.id} onClick={()=>setActive(current=>current===tool.id?null:tool.id)}>
        <NavIcon name={tool.icon}/><span><strong>{tool.title}</strong><small>{tool.description}</small></span><span className='staff-integration-chevron' aria-hidden='true'>{active===tool.id?'⌃':'⌄'}</span>
      </button>
      {active===tool.id&&<div id={'staff-integration-'+tool.id} className='staff-integration-content'>
        {tool.id==='source'?<StaffDirectSourcePreview/>:tool.id==='migration'?<StaffTelegramMigration/>:<StaffTelegramArchiveReview/>}
      </div>}
    </section>)}</div>
  </section>;
}
