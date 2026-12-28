import {useEffect,useRef} from 'react';
import type {DebugEventCategory,DebugEventLevel} from '../diagnostics/DebugEventsList';
import './AppSettingsModal.css';

export function IconEditVisibilityControl({enabled,onChange,focusRevision}:{enabled:boolean;onChange:(value:boolean)=>void;focusRevision?:number}){
  const ref=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(focusRevision!==undefined){ref.current?.focus({preventScroll:true});ref.current?.scrollIntoView?.({block:'center',behavior:'smooth'});}},[focusRevision]);
  return <section className="settings-section technical-preference-control">
    <div className="settings-section-title"><h3>Редактирование иконок</h3><span>Включает быстрые шестерёнки рядом с иконками. Профили оформления работают независимо.</span></div>
    <label className="switch-field"><span>Показывать шестерёнки настройки иконок</span><input ref={ref} aria-label="icon-settings-enabled" type="checkbox" checked={enabled} onChange={e=>onChange(e.target.checked)}/></label>
  </section>;
}
export function DebugPreferenceControls({enabled,editable=true,categories,levels,categoryLabels,levelLabels,onEnabledChange,onCategoryChange,onLevelChange,showToggle=true,focusRevision}: {
  enabled:boolean;editable?:boolean;categories:Record<string,boolean>;levels:Record<string,boolean>;categoryLabels:Record<string,string>;levelLabels:Record<string,string>;
  onEnabledChange?:(value:boolean)=>void;onCategoryChange:(category:DebugEventCategory,enabled:boolean)=>void;onLevelChange:(level:DebugEventLevel,enabled:boolean)=>void;showToggle?:boolean;focusRevision?:number;
}){
  const ref=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(focusRevision!==undefined){ref.current?.focus({preventScroll:true});ref.current?.scrollIntoView?.({block:'center',behavior:'smooth'});}},[focusRevision]);
  return <section className="settings-section technical-preference-control" aria-label="Настройки отладки">
    <div className="settings-section-title"><h3>Режим отладки</h3><span>Сбор диагностических событий интерфейса и API. В обычной работе можно оставить выключенным.</span></div>
    {showToggle&&<label className="switch-field"><span>Включить debug</span><input ref={ref} aria-label="hotkey-debug-enabled" type="checkbox" checked={enabled} disabled={!editable} onChange={e=>onEnabledChange?.(e.target.checked)}/></label>}
    {!editable&&<p className="inline-hint">Изменение настроек недоступно для вашей роли.</p>}
    <details className="technical-debug-filters" open={enabled||undefined}>
      <summary>Фильтры вывода <small>{Object.values(categories).filter(Boolean).length}/{Object.keys(categories).length} категорий · {Object.values(levels).filter(Boolean).length}/{Object.keys(levels).length} уровней</small></summary>
      <div className="settings-section-title compact"><h3>Категории</h3></div>
      <div className="debug-filter-grid">{Object.entries(categoryLabels).map(([category,label])=><label key={category} className="view-toggle"><input type="checkbox" aria-label={`debug-category-${category}`} checked={!!categories[category]} disabled={!editable} onChange={e=>onCategoryChange(category as DebugEventCategory,e.target.checked)}/><span>{label}</span></label>)}</div>
      <div className="settings-section-title compact"><h3>Уровни</h3></div>
      <div className="debug-filter-grid">{Object.entries(levelLabels).map(([level,label])=><label key={level} className="view-toggle"><input type="checkbox" aria-label={`debug-level-${level}`} checked={!!levels[level]} disabled={!editable} onChange={e=>onLevelChange(level as DebugEventLevel,e.target.checked)}/><span>{label}</span></label>)}</div>
    </details>
  </section>;
}
