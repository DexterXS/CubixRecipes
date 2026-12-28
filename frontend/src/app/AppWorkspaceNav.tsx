import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type { WorkspaceNavigationItem, WorkspaceTab } from './workspaceNavigation';
import { setSpecialWorkspace, useSpecialWorkspace } from './specialWorkspace';
import {groupNavigation,navIcon,type NavigationEntry,type NavigationDestination,type NavigationLanguage} from '../features/navigation/catalog';
import {NavIcon} from '../features/navigation/NavIcon';
import {NavigationSearch} from '../features/navigation/NavigationSearch';
import '../features/navigation/navigation.css';

type AppWorkspaceNavProps = {
  tabs: WorkspaceNavigationItem[];
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  language?:NavigationLanguage;
  searchEntries?:NavigationEntry[];
  onNavigate?:(destination:NavigationDestination)=>void;
};
export function AppWorkspaceNav({ tabs, activeTab, onSelectTab,language='ru',searchEntries=[],onNavigate }: AppWorkspaceNavProps) {
  const specialWorkspace = useSpecialWorkspace();
  const displayed=specialWorkspace||activeTab;
  const [open,setOpen]=useState<string|null>(null);
  const [placement,setPlacement]=useState<{left:number;top:number;maxHeight:number}>();
  const nav=useRef<HTMLElement>(null);
  const groups=groupNavigation(tabs,language);
  const selectedRef=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{
    function down(e:PointerEvent){if(nav.current&&!nav.current.contains(e.target as Node))setOpen(null)}
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){setOpen(null);selectedRef.current?.focus()}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        if(!onNavigate||!nav.current?.getClientRects().length)return;
        e.preventDefault();setOpen('search')
      }
    }
    document.addEventListener('pointerdown',down);document.addEventListener('keydown',key);
    return ()=>{document.removeEventListener('pointerdown',down);document.removeEventListener('keydown',key)};
  },[onNavigate]);
  useLayoutEffect(()=>{
    if(!open||!nav.current)return;
    const position=()=>{
      const trigger=Array.from(nav.current?.querySelectorAll<HTMLButtonElement>('[data-popup-id]')||[]).find(el=>el.dataset.popupId===open);
      if(!trigger)return;
      const r=trigger.getBoundingClientRect(),width=Math.min(open==='search'?345:280,window.innerWidth-24);
      const left=Math.max(12,Math.min(r.left,window.innerWidth-width-12));
      const roomBelow=window.innerHeight-r.bottom-18;
      const top=roomBelow>=180?r.bottom+6:Math.max(12,r.top-Math.min(340,r.top-18)-6);
      setPlacement({left,top,maxHeight:Math.max(100,window.innerHeight-top-12)});
    };
    position();window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
    return()=>{window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true)};
  },[open]);
  function popStyle(id:string){return open===id&&placement?{position:'fixed' as const,left:placement.left,top:placement.top,maxHeight:placement.maxHeight,right:'auto'}:undefined}
  useEffect(()=>{setOpen(null)},[displayed]);
  const handleSelect=(tab:WorkspaceTab)=>{
    setOpen(null);
    if(tab==='itemdb'){setSpecialWorkspace(tab);return}
    if(specialWorkspace)setSpecialWorkspace(null);
    onSelectTab(tab)
  };
  function choose(destination:NavigationDestination){
    setOpen(null);
    if('tab'in destination&&!destination.section&&!destination.view&&!destination.action){handleSelect(destination.tab);return;}
    if(specialWorkspace)setSpecialWorkspace(null);
    onNavigate?.(destination);
  }
  return <nav className="main-tabs app-workspace-nav grouped-workspace-nav" aria-label="workspace-tabs" ref={nav}>
    {groups.map(g=>{
      const active=g.tabs.find(t=>t.id===displayed);
      const single=g.tabs.length===1;
      const buttonLabel=single?g.tabs[0].label:active?active.label:g.label;
      return <div key={g.id} className={'workspace-nav-group '+(open===g.id?'is-open':'')}>
        {single?<button type="button" className={'workspace-group-trigger '+(active?'active':'')} data-testid={'workspace-tab-'+g.tabs[0].id} onClick={()=>handleSelect(g.tabs[0].id as WorkspaceTab)} aria-current={active?'page':undefined} aria-label={g.tabs[0].label}><NavIcon name={navIcon(g.tabs[0].id)}/><span>{buttonLabel.replace(/^📖\s*/,'')}</span></button>:
        <button type="button" className={'workspace-group-trigger '+(active?'active':'')} data-popup-id={g.id} aria-label={g.label+' · разделы'} aria-expanded={open===g.id} onClick={e=>{selectedRef.current=e.currentTarget;setOpen(x=>x===g.id?null:g.id)}}><NavIcon name={active?navIcon(active.id):g.icon}/><span>{buttonLabel.replace(/^📖\s*/,'')}</span><NavIcon className="workspace-chevron" name="chevron"/></button>}
        {!single&&<div className="workspace-nav-popover" hidden={open!==g.id} style={popStyle(g.id)}><small className="workspace-group-heading">{g.label}</small>
          {g.tabs.map(t=><button type="button" key={t.id} data-testid={'workspace-tab-'+t.id} aria-label={t.label} aria-current={t.id===displayed?'page':undefined} className={'workspace-popover-item '+(t.id===displayed?'active':'')} onClick={()=>handleSelect(t.id as WorkspaceTab)}><NavIcon name={navIcon(t.id)}/><span><b>{t.label.replace(/^📖\s*/,'')}</b><small>{t.description}</small></span>{t.id===displayed&&<NavIcon name="arrow"/>}</button>)}
        </div>}
      </div>
    })}
    {onNavigate&&<div className="workspace-nav-group workspace-global-search"><button type="button" className="workspace-group-trigger workspace-search-trigger" data-popup-id="search" aria-label="Поиск по приложению" title="Поиск по приложению (Ctrl+K)" aria-expanded={open==='search'} onClick={e=>{selectedRef.current=e.currentTarget;setOpen(x=>x==='search'?null:'search')}}><NavIcon name="search"/><span>Поиск</span><kbd>Ctrl K</kbd></button>
    {open==='search'&&<div className="workspace-nav-popover workspace-search-popover" style={popStyle('search')}><NavigationSearch entries={searchEntries} onNavigate={choose} autoFocus/></div>}</div>}
  </nav>;
}
