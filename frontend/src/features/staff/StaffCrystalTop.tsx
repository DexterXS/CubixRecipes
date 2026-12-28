import {useEffect,useRef,useState} from 'react';
import {businessError,weeklyCrystalTop,type WeeklyCrystalTop,type CrystalWinner} from './staffBusinessApi';

function dateLabel(value:string){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);return m?`${m[3]}.${m[2]}.${m[1]}`:'—';}
function computedLabel(value:number){return Number.isFinite(value)&&value>0?new Intl.DateTimeFormat('ru-RU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Moscow'}).format(new Date(value*1000))+' МСК':null;}
function onlineLabel(minutes:number){return `${Math.floor(minutes/60)} ч ${String(minutes%60).padStart(2,'0')} мин`;}
function statusLabel(status:string){return ({complete:'Расчёт готов',no_winners:'Нет победителей',pending:'Ожидает расчёта',incomplete:'Недостаточно данных',unavailable:'Нет данных'} as Record<string,string>)[status]||'Статус не подтверждён';}
function validRow(row:CrystalWinner){return row&&[1,2,3].includes(row.rank)&&typeof row.nick==='string'&&typeof row.server==='string'&&Number.isInteger(row.minutes)&&row.minutes>=0&&Number.isInteger(row.prize)&&row.prize>=0;}
function validTop(value:WeeklyCrystalTop){if(!value||typeof value.first!=='string'||typeof value.end!=='string'||typeof value.status!=='string'||!Array.isArray(value.winners)||value.winners.length>3||!value.winners.every(validRow)||new Set(value.winners.map(row=>row.rank)).size!==value.winners.length||typeof value.scoped!=='boolean'||typeof value.saved!=='boolean'||!value.rules||!Number.isInteger(value.rules.days)||!Number.isInteger(value.rules.minimum_minutes)||!Array.isArray(value.rules.prizes)||!value.rules.prizes.every(n=>Number.isInteger(n)&&n>=0)||!Array.isArray(value.rules.excluded_roles))throw new Error('Invalid calculation response');return value;}

/** Values and eligibility are authoritative on the site. Only format them for display. */
export function StaffCrystalTop(){
  const [end,setEnd]=useState(''),[result,setResult]=useState<WeeklyCrystalTop|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const active=useRef<AbortController|null>(null);
  async function load(period?:string){
    active.current?.abort();const req=new AbortController();active.current=req;setBusy(true);setError('');setResult(null);
    try{const data=validTop(await weeklyCrystalTop(period,req.signal));if(active.current!==req||req.signal.aborted)return;setResult(data);setEnd(data.end);}
    catch(e){if(!req.signal.aborted&&active.current===req)setError(businessError(e));}
    finally{if(!req.signal.aborted&&active.current===req)setBusy(false);}
  }
  useEffect(()=>{void load();return()=>active.current?.abort();},[]);
  const validDate=/^\d{4}-\d{2}-\d{2}$/.test(end);
  return <section aria-label="Еженедельный топ кристаллов" className="st-business-shell">
    <div className="st-business-card">
      <header className="st-business-header"><div><h2>Топ кристаллов</h2><p className="st-business-caption">Еженедельный рейтинг · HiTech + HiTech Mobile</p></div>{result&&<span className="st-pill">{statusLabel(result.status)}</span>}</header>
      <details className="st-business-period-disclosure"><summary>Выбрать другой период</summary><form className="st-business-period" onSubmit={e=>{e.preventDefault();if(validDate)void load(end);}}>
        <label>Последний день периода (МСК)<input type="date" value={end} onChange={e=>setEnd(e.target.value)} aria-label="Последний день периода"/></label>
        <button type="submit" disabled={busy||!validDate}>Показать</button><button type="button" disabled={busy} onClick={()=>void load()}>Текущий период</button>
      </form></details>
      {busy&&<p role="status" className="st-business-caption">Загрузка расчёта…</p>}
      {error&&<div role="alert" className="st-business-error">{error} <button type="button" onClick={()=>void load(validDate?end:undefined)}>Повторить</button></div>}
      {result&&<>
        <div className="st-business-header"><div><strong>{dateLabel(result.first)} — {dateLabel(result.end)}</strong><p className="st-business-caption">{result.saved?'Сохранённый результат':'Предварительный результат'}{result.scoped?' · Только доступные вам записи':''}</p></div>{computedLabel(result.computed_at)&&<small>Рассчитано: {computedLabel(result.computed_at)}</small>}</div>
        <details className="st-business-note st-business-rules"><summary>Как определяется топ</summary><p>{result.rules.days} календарных дней включительно; онлайн от {onlineLabel(result.rules.minimum_minutes)}. {result.rules.excluded_roles.join(', ')} не участвуют. {result.rules.dedupe_nick?'Один ник — одно место среди двух серверов. ':''}Награды: {result.rules.prizes.join(' / ')} кристаллов. {result.rules.shortfall_rank==='right_aligned'?'Если один победитель, он получает третье место; если двое — второе и третье.':''}</p></details>
        {result.winners.length>0?<ol className="st-crystal-top-list" aria-label="Победители">{[...result.winners].sort((a,b)=>a.rank-b.rank).map(row=><li value={row.rank} data-rank={row.rank} key={row.member_id||`${row.rank}:${row.nick}:${row.server}`} className="st-crystal-top-row">
          <span className="st-crystal-rank" aria-label={`${row.rank} место`}>{row.rank}</span><div className="st-crystal-top-name"><strong>{row.nick}</strong><small>{row.server} · {onlineLabel(row.minutes)}</small></div><div className="st-crystal-amount"><strong>{row.prize}</strong><small>кристаллов</small></div>
        </li>)}</ol>:<p className="st-business-note">{result.status==='no_winners'?'За период никто не достиг условий участия.':result.status==='complete'?'В доступной вам части рейтинга нет победителей.':'Результат топа ещё не доступен.'}</p>}
        <p className="st-business-caption">Это список для ручной выдачи кристаллов в игре. Сайт не выдаёт их автоматически и не отмечает выдачу.</p>
      </>}
    </div>
  </section>;
}
