import {useEffect,useRef,useState} from 'react';
import {businessAdminSummary,businessError,type BusinessAdminSummary,type BusinessQueue} from './staffBusinessApi';
import {allows,type Data} from './api';
import {StaffBusinessTasks} from './StaffBusinessTasks';
import {NavIcon} from '../navigation/NavIcon';

const counts=[
  {key:'salary_pending',label:'Зарплата',icon:'prices',hint:'Ожидают рассмотрения',queue:'salary_tasks',right:'staff:balance'},
  {key:'discipline_pending',label:'Взыскания',icon:'tasks',hint:'Предложения по дисциплине',queue:'discipline_tasks',right:'staff:discipline'},
  {key:'problem_pending',label:'Проблемы',icon:'diagnostics',hint:'Ожидают решения'},
  {key:'attendance_pending',label:'Онлайн',icon:'statistics',hint:'Проверки посещаемости',queue:'attendance_issues',right:'staff:days'},
] as const;
function lastRun(value?:BusinessAdminSummary['last_run']){if(value==null)return 'Нет подтверждённого запуска';const date=new Date(value.at*1000);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(date)+' (Берлин)':'Нет подтверждённого запуска';}
function validSummary(value:BusinessAdminSummary){if(!value||typeof value.automation_enabled!=='boolean'||counts.some(k=>!Number.isInteger(value[k.key])||value[k.key]<0))throw new Error('Invalid result');return value;}
export function StaffAutomationOverview({serverName,data,onChanged}:{serverName:string;data:Data;onChanged?:()=>void}){
 const [queue,setQueue]=useState<BusinessQueue|null>(null);
 const [result,setResult]=useState<BusinessAdminSummary|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');const active=useRef<AbortController|null>(null);
 async function load(){active.current?.abort();const req=new AbortController();active.current=req;setResult(null);setBusy(true);setError('');try{const data=validSummary(await businessAdminSummary(req.signal));if(active.current===req&&!req.signal.aborted)setResult(data);}catch(e){if(active.current===req&&!req.signal.aborted)setError(businessError(e));}finally{if(active.current===req&&!req.signal.aborted)setBusy(false);}}
 useEffect(()=>{void load();return()=>active.current?.abort()},[]);
 const selected=counts.find(c=>'queue' in c&&c.queue===queue);
 if(queue&&selected&&'right' in selected&&allows(data,selected.right,serverName))return <div className="st-business-shell"><StaffBusinessTasks key={queue+':'+serverName} queue={queue} serverName={serverName} enabled={result?.automation_enabled===true} onBack={()=>{setQueue(null);void load();}} onChanged={()=>{onChanged?.();}}/></div>;
 return <section className="st-business-shell" aria-label="Автоматизация персонала"><div className="st-business-card"><header className="st-business-header"><div><h2>Автоматизация персонала</h2><p className="st-business-caption">{serverName} · Сайт рассчитывает, Telegram доставляет уведомления.</p></div><button type="button" disabled={busy} onClick={load}>Обновить</button></header>{busy&&<p role="status">Загрузка…</p>}{error&&<p role="alert" className="st-business-error">{error}</p>}{result&&<><div className="st-business-header"><span className="st-pill">{result.automation_enabled?'Автоматизация включена':'Автоматизация отключена'}</span><small>Последний запуск: {lastRun(result.last_run)}</small></div>{result.last_run&&<p className="st-business-caption">Проверок: {result.last_run.jobs} · Отложено: {result.last_run.deferred} · Уведомлений: {result.last_run.notifications_enqueued}</p>}{result.automation_start&&<p className="st-business-caption">Учёт с {result.automation_start}</p>}<div className="st-business-kpis">{counts.map(c=><article key={c.key} className="st-business-kpi"><span><NavIcon name={c.icon}/>{c.label}</span><strong>{result[c.key]}</strong><small>{c.hint}</small>{'queue' in c&&'right' in c&&allows(data,c.right,serverName)&&<button type="button" className="ghost-button" aria-label={`Открыть задачи: ${c.label}`} onClick={()=>setQueue(c.queue)}>Открыть ›</button>}</article>)}</div><p className="st-business-note">Сводка показывает статус расчётов. Просмотр не начисляет баланс и не меняет взыскания.</p></>}</div></section>;
}
