import {useEffect,useRef,useState} from 'react';
import {searchNavigation,type NavigationEntry,type NavigationDestination} from './catalog';
import {NavIcon} from './NavIcon';

export function NavigationSearch({entries,onNavigate,autoFocus=false,onQueryChange,label='Найти раздел или настройку'}:{entries:NavigationEntry[];onNavigate:(destination:NavigationDestination)=>void;autoFocus?:boolean;onQueryChange?:(query:string)=>void;label?:string}){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState(0);
 const input=useRef<HTMLInputElement>(null);const results=searchNavigation(entries,query);
 useEffect(()=>{if(autoFocus)input.current?.focus()},[autoFocus]);
 useEffect(()=>setSelected(0),[query]);
 function choose(index:number){const e=results[index];if(e){setQuery('');onQueryChange?.('');onNavigate(e.destination);}}
 return <div className="workspace-search">
 <label className="workspace-search-field"><NavIcon name="search"/><input ref={input} aria-label={label} placeholder={label} value={query} onChange={e=>{setQuery(e.target.value);onQueryChange?.(e.target.value)}}
 onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setSelected(x=>Math.min(Math.max(0,results.length-1),x+1));}else if(e.key==='ArrowUp'){e.preventDefault();setSelected(x=>Math.max(0,x-1));}else if(e.key==='Enter'){e.preventDefault();choose(Math.min(selected,results.length-1));}}}/>{query&&<button type="button" aria-label="Очистить поиск" onClick={()=>{setQuery('');onQueryChange?.('');input.current?.focus()}}><NavIcon name="close"/></button>}</label>
 {query.trim()?<div className="workspace-search-results" role="region" aria-label="Результаты поиска">
 {results.length?results.map((e,i)=><button type="button" key={e.id} className={'workspace-search-result '+(selected===i?'selected':'')} onClick={()=>choose(i)} onMouseEnter={()=>setSelected(i)}><NavIcon name={e.icon}/><span><b>{e.label}</b><small>{e.path}</small></span><NavIcon name="arrow"/></button>):<p className="workspace-no-results">Ничего не найдено</p>}
 </div>:autoFocus?<p className="workspace-no-results">Например: атласы, права ролей, ники, масштаб</p>:null}
 </div>;
}
