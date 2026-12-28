import { useState,useEffect,useRef } from 'react';
import {groupNavigation,navIcon,type NavigationEntry,type NavigationDestination} from '../navigation/catalog';
import {NavIcon} from '../navigation/NavIcon';
import {NavigationSearch} from '../navigation/NavigationSearch';
import '../navigation/navigation.css';
import { setSpecialWorkspace, useSpecialWorkspace } from '../../app/specialWorkspace';

export interface MobileAppMenuTab {
  id: string;
  label: string;
  description?:string;
}

interface MobileAppMenuProps {
  appName: string;
  userEmail: string;
  userRole: string;
  serverName?: string | null;
  tabs: MobileAppMenuTab[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  searchEntries?:NavigationEntry[];
  onNavigate?:(destination:NavigationDestination)=>void;
  onResetServer?: () => void;
  language: 'ru' | 'en';
  canManageSettings: boolean;
  canOpenSettings: boolean;
  onLanguageChange: (language: 'ru' | 'en') => void;
  onOpenSettings: () => void;
  onLogout: () => Promise<void>;
}

export function MobileAppMenu({
  appName,
  userEmail,
  userRole,
  serverName,
  tabs,
  activeTab,
  onSelectTab,
  searchEntries=[],onNavigate,
  onResetServer,
  language,
  canManageSettings,
  canOpenSettings,
  onLanguageChange,
  onOpenSettings,
  onLogout
}: MobileAppMenuProps) {
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const buttonRef=useRef<HTMLButtonElement>(null);
  const groups=groupNavigation(tabs,language);
  useEffect(()=>{
    if(!open)return;
    const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);buttonRef.current?.focus()}};
    document.addEventListener('keydown',fn);return()=>document.removeEventListener('keydown',fn);
  },[open]);
  const specialWorkspace = useSpecialWorkspace();
  const displayed=specialWorkspace||activeTab;

  const handleSelectTab = (tabId: string) => {
    if (tabId === 'itemdb') {
      setSpecialWorkspace(tabId);
      setOpen(false);
      return;
    }
    if (specialWorkspace) setSpecialWorkspace(null);
    onSelectTab(tabId);
    setOpen(false);
  };

  function choose(destination:NavigationDestination){
    if('tab'in destination&&!destination.section){handleSelectTab(destination.tab);return;}
    if(specialWorkspace)setSpecialWorkspace(null);
    setOpen(false);setQuery('');onNavigate?.(destination);
  }
  useEffect(()=>{if(!open)setQuery('')},[open]);
  return (
    <div className={`mobile-app-menu ${open ? 'is-open' : ''}`.trim()}>
      <button
        type="button"
        className="mobile-app-menu-button" ref={buttonRef}
        aria-label="mobile-app-menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path d="M3 5h14M3 10h14M3 15h14" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      </button>
      {open ? (
        <button
          type="button"
          className="mobile-app-menu-backdrop"
          aria-label="mobile-app-menu-close"
          onClick={() => setOpen(false)}
        />
      ) : null}
      {open ? (
        <aside className="mobile-app-menu-panel" aria-label="mobile-app-navigation">
          <div className="mobile-app-menu-head">
            <div>
              <strong>{appName}</strong>
              <span>{userEmail}</span>
            </div>
            <button type="button" className="ghost-button" aria-label="Закрыть меню" onClick={() => setOpen(false)}><NavIcon name="close"/></button>
          </div>

          {onNavigate&&<div className="mobile-menu-search"><NavigationSearch entries={searchEntries} onNavigate={choose} onQueryChange={setQuery}/></div>}
          <div className="mobile-nav-stack" hidden={!!query.trim()}>
            {groups.map(g=>{
              const active=g.tabs.find(t=>t.id===displayed);
              if(g.tabs.length===1){const tab=g.tabs[0];return <div className="mobile-nav-group" key={g.id}><button type="button" className={'workspace-popover-item mobile-menu-tab '+(tab.id===displayed?'active':'')} aria-label={tab.label} aria-current={tab.id===displayed?'page':undefined} onClick={()=>handleSelectTab(tab.id)}><NavIcon name={navIcon(tab.id)}/><span><b>{tab.label.replace(/^📖\s*/,'')}</b></span></button></div>}
              return <details key={g.id+':'+displayed} className="mobile-nav-group" open={!!active}>
                <summary aria-label={g.label+' · разделы'}><NavIcon name={g.icon}/><span>{g.label}</span>{active&&<small className="mobile-active-label">{('· '+active.label.replace(/^📖\s*/,''))}</small>}<NavIcon name="chevron" className="workspace-chevron"/></summary>
                {g.tabs.map(tab=><button type="button" key={tab.id}
                    className={'workspace-popover-item mobile-menu-tab '+(tab.id===displayed?'active':'')} aria-label={tab.label} aria-current={tab.id===displayed?'page':undefined} onClick={()=>handleSelectTab(tab.id)}>
                    <NavIcon name={navIcon(tab.id)}/><span><b>{tab.label.replace(/^📖\s*/,'')}</b></span></button>)}
              </details>
            })}
          </div>
          <section className="mobile-menu-section" hidden={!!query.trim()}>
            <span className="mobile-menu-section-title">Сервер</span>
            <div className="mobile-menu-items">
              <div className="mobile-menu-info">
                <span>Активный сервер</span>
                <strong>{serverName || 'не выбран'}</strong>
              </div>
              {onResetServer ? (
                <button type="button" className="mobile-menu-item" onClick={() => { setOpen(false); onResetServer(); }}>
                  <span>Сменить сервер</span>
                </button>
              ) : null}
            </div>
          </section>

          <section className="mobile-menu-section" hidden={!!query.trim()}>
            <span className="mobile-menu-section-title">Система</span>
            <div className="mobile-menu-items">
              <div className="mobile-menu-info">
                <span>Пользователь</span>
                <strong>{userRole}</strong>
              </div>
              <label className="mobile-menu-field">
                <span>Язык</span>
                <select disabled={!canManageSettings} value={language} onChange={(event) => onLanguageChange(event.target.value as 'ru' | 'en')}>
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                </select>
              </label>
              {canOpenSettings ? (
                <button type="button" className="mobile-menu-item" onClick={() => { setOpen(false); onOpenSettings(); }}>
                  <span>Настройки</span>
                </button>
              ) : null}
              <button type="button" className="mobile-menu-item mobile-menu-logout" onClick={() => { setOpen(false); void onLogout(); }}>
                <span>Logout</span>
              </button>
            </div>
          </section>
        </aside>
      ) : null}
    </div>
  );
}
