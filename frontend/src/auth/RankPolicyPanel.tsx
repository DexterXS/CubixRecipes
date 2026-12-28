import {useEffect,useState} from 'react';
import {request,apiPath} from '../services/api/client';
import type {UserRole} from '../types';
import type {RankPolicy} from './ranks';
import './rank-policy.css';
export function RankPolicyPanel(){
  const [policy,setPolicy]=useState<RankPolicy|null>(null),[draft,setDraft]=useState<RankPolicy['roles']|null>(null);
  const [selected,select]=useState<UserRole>('default'),[query,setQuery]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  async function load(){setBusy(true);try{const p=await request<RankPolicy>(apiPath('/admin/rank-policy'));setPolicy(p);setDraft(p.roles);setStatus('');}catch(e){setStatus(String(e));}finally{setBusy(false);}}
  useEffect(()=>{void load();},[]);
  const [expanded,setExpanded]=useState<Set<string>>(new Set());
  const toggleGroup=(id:string)=>setExpanded(old=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next;});
  const rights=new Set(draft?.[selected]||[]);
  const dirty=!!policy&&JSON.stringify(policy.roles)!==JSON.stringify(draft);
  function toggle(key:string,value:boolean){setDraft(old=>{if(!old)return old;const next=new Set(old[selected]);if(value)next.add(key);else next.delete(key);return {...old,[selected]:[...next].sort()};});}
  async function save(){if(!policy||!draft)return;setBusy(true);try{const p=await request<RankPolicy>(apiPath('/admin/rank-policy'),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:policy.revision,roles:draft})});setPolicy(p);setDraft(p.roles);setStatus('Права сохранены. Действуют на сервере со следующего запроса.');}catch(e){setStatus(String(e));}finally{setBusy(false);}}
  if(!policy||!draft)return <div role="status">{status||'Загрузка матрицы прав…'} <button onClick={()=>void load()} disabled={busy}>Обновить</button></div>;
  const craftTabs=['editor','recipe'].filter(id=>id in policy.tabs);
  const craftActions=Object.fromEntries(craftTabs.flatMap(id=>Object.entries(policy.groups[id]||{})));
  const searchText=query.trim().toLocaleLowerCase();
  const showCrafts=craftTabs.length>0&&['Крафты','Редактор крафтов','Черновики',...Object.values(craftActions)].join(' ').toLocaleLowerCase().includes(searchText);
  return <div className="rank-policy">
    <div className="rank-toolbar"><label>Звание<select value={selected} onChange={e=>select(e.target.value as UserRole)}>{Object.entries(policy.ranks).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>Поиск прав<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Вкладка или действие"/></label></div>
    <p>Права независимы для каждого звания. Скрытая вкладка отключает связанные действия. «Видна» без действий означает только просмотр. Владелец сайта не ограничивается матрицей.</p>
    <div className="rank-groups">{showCrafts&&<section className="rank-group rank-crafts-group" data-expanded={expanded.has('crafts')||!!query.trim()}>
       <div className="rank-group-heading"><strong>Крафты</strong><small>{craftTabs.filter(id=>rights.has('tab:'+id)).length}/{craftTabs.length} разделов</small></div>
       <div className="rank-craft-access">{craftTabs.map(id=><label key={id} className="rank-switch"><input type="checkbox" checked={rights.has('tab:'+id)} onChange={e=>toggle('tab:'+id,e.target.checked)}/>{id==='editor'?'Редактор крафтов':'Черновики'}</label>)}</div>
       <button type="button" className="rank-group-expand" aria-expanded={expanded.has('crafts')||!!query.trim()} onClick={()=>toggleGroup('crafts')}><span>Действия · {Object.keys(craftActions).filter(key=>rights.has(key)).length}/{Object.keys(craftActions).length}</span><span aria-hidden="true">{expanded.has('crafts')||query.trim()?'▴':'▾'}</span></button>
       <div className="rank-group-actions">{Object.entries(craftActions).map(([key,title])=><label key={key} className="rank-action"><input type="checkbox" checked={rights.has(key)} onChange={e=>toggle(key,e.target.checked)}/>{title}</label>)}</div>
       <small>Редактор и черновики открываются отдельно. Экспорт черновиков требует также права «Черновики».</small>
      </section>}{Object.entries(policy.tabs).filter(([id])=>!craftTabs.includes(id)).filter(([id,label])=>[label,...Object.values(policy.groups[id]||{})].join(' ').toLowerCase().includes(query.toLowerCase())).map(([id,label])=>
      <section key={id} className="rank-group" data-expanded={expanded.has(id)||!!query.trim()}>
       <div className="rank-group-heading"><strong>{label}</strong><label className="rank-switch"><input type="checkbox" checked={rights.has('tab:'+id)} onChange={e=>toggle('tab:'+id,e.target.checked)}/>Видна</label></div>
       {Object.keys(policy.groups[id]||{}).length>0&&<button type="button" className="rank-group-expand" aria-expanded={expanded.has(id)||!!query.trim()} onClick={()=>toggleGroup(id)}><span>Действия · {Object.keys(policy.groups[id]||{}).filter(key=>rights.has(key)).length}/{Object.keys(policy.groups[id]||{}).length}</span><span aria-hidden="true">{expanded.has(id)||query.trim()?"▴":"▾"}</span></button>}
       <div className="rank-group-actions">{Object.entries(policy.groups[id]||{}).map(([key,title])=><label key={key} className="rank-action"><input type="checkbox" checked={rights.has(key)} onChange={e=>toggle(key,e.target.checked)}/>{title}</label>)}
       {!rights.has('tab:'+id)&&<small>Скрыта. Права действий не вступят в силу без доступной связанной вкладки.</small>}</div>
      </section>)}</div>
    <div className="rank-footer"><button className="primary-button" disabled={!dirty||busy} onClick={()=>void save()}>Сохранить изменения</button><button disabled={busy||!dirty} onClick={()=>setDraft(policy.roles)}>Отменить</button><button disabled={busy} onClick={()=>void load()}>Загрузить актуальные</button><span role="status">{status}</span></div>
  </div>;
}
