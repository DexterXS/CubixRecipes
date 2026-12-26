import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import './TechnicalPanelShell.css';

export type DiagnosticsSectionId =
  | 'overview' | 'modIcons' | 'iconSettings' | 'iconLab' | 'access'
  | 'caseAliases' | 'itemPrices' | 'mcp' | 'oreDictPriority'
  | 'modReplacement' | 'recipe' | 'runtime' | 'logs' | 'raw';

export type TechnicalPanelSection = {
  id: DiagnosticsSectionId;
  label: string;
  description: string;
  visible: boolean;
};

type TechnicalPanelShellProps = {
  title: string;
  sections: TechnicalPanelSection[];
  activeSection: DiagnosticsSectionId;
  wipeUpdateVisible: boolean;
  wipeUpdateLabel: string;
  wipeUpdateDescription: string;
  children: ReactNode;
  onSelectSection: (section: DiagnosticsSectionId) => void;
  onOpenWipeUpdate: () => void;
};

const sectionGroups: readonly { label:string; ids: readonly DiagnosticsSectionId[] }[] = [
  {label:'Управление',ids:['access','itemPrices','mcp']},
  {label:'Каталог и оформление',ids:['modIcons','iconSettings','iconLab','caseAliases','oreDictPriority','modReplacement']},
  {label:'Диагностика',ids:['overview','runtime','logs','recipe','raw']}
];
const icons:Record<DiagnosticsSectionId,string>={overview:'◉',access:'🔐',itemPrices:'💰',mcp:'🤖',modIcons:'🖼',iconSettings:'⚙',iconLab:'◈',caseAliases:'Aa',oreDictPriority:'≡',modReplacement:'⇄',runtime:'◷',logs:'≣',recipe:'▦',raw:'{ }'};

export function TechnicalPanelShell({
  title, sections, activeSection, wipeUpdateVisible, wipeUpdateLabel,
  wipeUpdateDescription, children, onSelectSection, onOpenWipeUpdate
}: TechnicalPanelShellProps) {
  const [menuOpen,setMenuOpen]=useState(false);
  const navId=useId();
  const contentRef=useRef<HTMLElement>(null);
  const menuButtonRef=useRef<HTMLButtonElement>(null);
  const navRef=useRef<HTMLElement>(null);
  const visible=sections.filter(section=>section.visible);
  const active=visible.find(section=>section.id===activeSection);
  // Permission changes must not leave the previous section visible.
  useEffect(()=>{
    if(!active && visible.length) onSelectSection(visible[0].id);
  },[activeSection,visible.map(s=>s.id).join(',')]);
  useEffect(()=>{if(contentRef.current)contentRef.current.scrollTop=0;setMenuOpen(false);},[activeSection]);
  useEffect(()=>{
    if(!menuOpen)return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setMenuOpen(false);menuButtonRef.current?.focus();}};
    window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape);
  },[menuOpen]);
  function choose(section:DiagnosticsSectionId) {
    onSelectSection(section);setMenuOpen(false);
    if(contentRef.current)contentRef.current.scrollTop=0;
    // Return focus to the visible compact control rather than a hidden menu item.
    if(menuButtonRef.current?.getClientRects().length) menuButtonRef.current.focus({preventScroll:true});
  }
  function toggleMenu(){
    setMenuOpen(value=>!value);
    if(navRef.current)navRef.current.scrollTop=0;
  }
  function wipe(){setMenuOpen(false);onOpenWipeUpdate();}
  function sectionButton(section:TechnicalPanelSection){
    return <button key={section.id} type="button"
      style={{order:visible.indexOf(section)}}
      className={`debug-nav-button ${activeSection===section.id?'active':''}`.trim()}
      aria-label={`debug-section-${section.id}`} aria-current={activeSection===section.id?'page':undefined}
      onClick={()=>choose(section.id)}><span className="debug-nav-icon" aria-hidden="true">{icons[section.id]}</span>
      <span className="debug-nav-copy"><span>{section.label}</span><small>{section.description}</small></span></button>;
  }
  return <div className={`debug-shell${menuOpen?' debug-menu-open':''}`} aria-label="debug-workspace">
    <div className="debug-mobile-toolbar">
      <button ref={menuButtonRef} type="button" className="debug-mobile-menu" aria-label="Разделы технической панели" aria-controls={navId} aria-expanded={menuOpen} onClick={toggleMenu}>
        <span aria-hidden="true">{menuOpen?'✕':'☰'}</span><b>{menuOpen?'Закрыть':'Разделы'}</b>
      </button>
      <div className="debug-mobile-title"><small>Техраздел</small><strong>{active?.label||title}</strong></div>
    </div>
    <aside ref={navRef} id={navId} className="debug-sidebar" aria-label="debug-navigation">
      <strong>{title}</strong>
      {sectionGroups.map(group=>{
        const current=visible.filter(section=>group.ids.includes(section.id));
        const includeWipe=group.label==='Каталог и оформление'&&wipeUpdateVisible;
        if(!current.length&&!includeWipe)return null;
        return <div className="debug-nav-group" key={group.label}>
          <div className="debug-nav-group-title">{group.label}</div>
          {current.map(sectionButton)}
          {includeWipe&&<button type="button" className="debug-nav-button debug-nav-action" style={{order:visible.length}} aria-label={wipeUpdateLabel} onClick={wipe}>
            <span className="debug-nav-icon" aria-hidden="true">↻</span><span className="debug-nav-copy"><span>{wipeUpdateLabel}</span><small>{wipeUpdateDescription}</small></span>
          </button>}
        </div>;
      })}
    </aside>
    <section ref={contentRef} className="debug-content" aria-label={active?.label||title}>
      {active ? children : <p className="inline-hint">Нет доступных технических разделов.</p>}
    </section>
  </div>;
}
