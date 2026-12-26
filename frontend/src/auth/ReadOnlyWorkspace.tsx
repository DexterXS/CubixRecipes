import {useState,useEffect} from 'react';
import {listRecipeTasks,listRecipeDraftTemplates,listZsCloudFiles,downloadZsCloudFile} from '../services/api';
import {getAuctionPlannerState} from '../services/api/auctions';
import {listDrafts,openDraft} from '../features/bestiary/cloud';
import {BookPreview} from '../features/bestiary/BookPreview';
import type {WorkspaceTab} from '../app/workspaceNavigation';
import type {ReactNode} from 'react';
type Row={id:string;title:string;subtitle?:string;body?:string;open?:()=>Promise<void>};
export function ReadOnlyWorkspace({tab,server,download=false}:{tab:WorkspaceTab;server:string;download?:boolean}){
  const [rows,setRows]=useState<Row[]>([]),[query,setQuery]=useState(''),[status,setStatus]=useState('Загрузка…'),[detail,setDetail]=useState<ReactNode>(null);
  useEffect(()=>{let active=true;setDetail(null);setStatus('Загрузка…');setRows([]);
    const run=async():Promise<Row[]>=>{
      if(tab==='tasks')return (await listRecipeTasks()).tasks.map(t=>({id:t.id,title:t.title||t.itemTitle,subtitle:t.status+' · '+t.priority+' · '+(t.deadlineDate||'без срока'),body:t.description}));
      if(tab==='auctions')return (await getAuctionPlannerState()).state.dayFolders.flatMap(f=>f.auctions.map(a=>({id:f.id+':'+a.id,title:a.name||f.title,subtitle:a.startLocal+' · '+a.currency+' · '+a.baseStartPrice,body:a.description+'\n'+a.items.map(i=>i.title+' × '+i.quantity).join('\n')})));
      if(tab==='recipe')return (await listRecipeDraftTemplates()).templates.map(d=>({id:d.id,title:d.name||d.outputRaw,subtitle:d.outputRaw,body:d.sourceText}));
      if(tab==='cloud')return (await listZsCloudFiles()).files.map(f=>({id:f.path,title:f.name,subtitle:f.recipeCount+' крафтов',open:download?async()=>{const r=await downloadZsCloudFile(f.path);const url=URL.createObjectURL(r.blob);const a=document.createElement('a');a.href=url;a.download=r.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}:undefined}));
      if(tab==='bestiary')return (await listDrafts(server)).drafts.map(d=>({id:d.id,title:d.filename,subtitle:d.updated_at,open:async()=>{const b=await openDraft(server,d.id);setDetail(<BookPreview source={b.source} filename={b.filename} lang="ru"/>);}}));
      return [];
    };void run().then(v=>{if(active){setRows(v);setStatus(v.length?'':'Нет записей');}}).catch(e=>{if(active)setStatus(String(e));});return()=>{active=false;};
  },[tab,server,download]);
  return <section className="rank-readonly"><h2>Только просмотр</h2>{detail?<><button onClick={()=>setDetail(null)}>‹ К списку</button>{detail}</>:<><input aria-label="Поиск" placeholder="Поиск" value={query} onChange={e=>setQuery(e.target.value)}/><div role="status">{status}</div>{rows.filter(r=>(r.title+' '+r.subtitle+' '+r.body).toLowerCase().includes(query.toLowerCase())).map(r=><article key={r.id}><strong>{r.title}</strong><p>{r.subtitle}</p>{r.body&&<details><summary>Подробнее</summary><pre>{r.body}</pre></details>}{r.open&&<button onClick={()=>void r.open?.().catch(e=>setStatus(String(e)))}>{tab==='cloud'?'Скачать':'Открыть'}</button>}</article>)}</>}</section>;
}
