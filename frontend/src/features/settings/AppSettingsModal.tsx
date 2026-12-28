import { useEffect, useRef, useState } from 'react';
import {NavIcon} from '../navigation/NavIcon';
import {DebugPreferenceControls,IconEditVisibilityControl} from './TechnicalPreferenceControls';
import type { NeiFavoritesProfile, UiPreferences, UiScale } from '../../types';
import './AppSettingsModal.css';

type BooleanRecord = Record<string, boolean>;

type AppSettingsModalProps = {
  open: boolean;
  focusControl?:string;
  technicalAvailable?:boolean;
  onOpenTechnical?:(section:'icons'|'debug')=>void;
  uiPreferences: UiPreferences;
  canManageSettings: boolean;
  canUseNeiFavorites: boolean;
  sharedCraftDraftEnabled: boolean;
  iconSettingsEnabled: boolean;
  isHotkeyDebugEnabled: boolean;
  debugFilters: BooleanRecord;
  debugLevelFilters: BooleanRecord;
  debugCategoryLabels: Record<string, string>;
  debugLevelLabels: Record<string, string>;
  neiFavorites: NeiFavoritesProfile;
  neiHiddenPatternsDraft: string;
  onClose: () => void;
  onUiScaleChange: (value: UiScale) => void;
  onNeiPageSizeChange: (value: number) => void;
  onSharedCraftDraftChange: (enabled: boolean) => void;
  onIconSettingsEnabledChange: (enabled: boolean) => void;
  onHotkeyDebugEnabledChange: (enabled: boolean) => void;
  onDebugFilterChange: (category: string, enabled: boolean) => void;
  onDebugLevelChange: (level: string, enabled: boolean) => void;
  onFavoriteHotkeyChange: (value: string) => void;
  onHiddenPatternsChange: (value: string) => void;
};

const neiPageSizeOptions = [16, 32, 64, 96, 128, 256, 512];

export function AppSettingsModal({
  open,
  focusControl,
  technicalAvailable=false,
  onOpenTechnical,
  uiPreferences,
  canManageSettings,
  canUseNeiFavorites,
  sharedCraftDraftEnabled,
  iconSettingsEnabled,
  isHotkeyDebugEnabled,
  debugFilters,
  debugLevelFilters,
  debugCategoryLabels,
  debugLevelLabels,
  neiFavorites,
  neiHiddenPatternsDraft,
  onClose,
  onUiScaleChange,
  onNeiPageSizeChange,
  onSharedCraftDraftChange,
  onIconSettingsEnabledChange,
  onHotkeyDebugEnabledChange,
  onDebugFilterChange,
  onDebugLevelChange,
  onFavoriteHotkeyChange,
  onHiddenPatternsChange
}: AppSettingsModalProps) {
  const [advanced,setAdvanced]=useState(false);
  const [neiFilterOpen,setNeiFilterOpen]=useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])'
      )).filter(el=>!el.closest('[hidden]')&& !Array.from(dialog.querySelectorAll('details:not([open])')).some(d=>d.contains(el)&&d.querySelector('summary')!==el));
      if (!focusable.length) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const previous = previousFocusRef.current;
      if (previous?.isConnected) previous.focus();
      previousFocusRef.current = null;
    };
  }, [open]);

  useEffect(()=>{
    if(!open){setAdvanced(false);setNeiFilterOpen(false);return;}
    if(focusControl==='nei-hidden-patterns')setNeiFilterOpen(true);
    if(['shared-craft-draft-enabled','icon-settings-enabled','hotkey-debug-enabled'].includes(focusControl||''))setAdvanced(true);
  },[open,focusControl]);
  useEffect(()=>{
    if(!open||!focusControl)return;
    const field=Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('[aria-label]')||[]).find(el=>el.getAttribute('aria-label')===focusControl);
    if(field&&!field.closest('[hidden]')){field.focus({preventScroll:true});field.scrollIntoView?.({block:'center',behavior:'smooth'});}
  },[open,focusControl,advanced,neiFilterOpen]);

  if (!open) {
    return null;
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div ref={dialogRef} className="modal settings-modal" role="dialog" aria-modal="true" aria-label="Настройки" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>Настройки</h2>
          <div className="inline-actions">
            <button ref={closeButtonRef} type="button" onClick={onClose}>Закрыть</button>
          </div>
        </div>
        <div className="settings-modal-body">
          <p className="quick-settings-intro">{technicalAvailable?'Основные параметры работы. Технические инструменты отдельно.':'Основные и дополнительные параметры работы.'}</p>
          {canManageSettings && <section className="quick-settings-group">
            <h3><NavIcon name="image"/> Интерфейс</h3>
            <div className="quick-settings-grid">
              <label className="field-block settings-scale-control"><span>Масштаб интерфейса</span><select aria-label="ui-scale" value={uiPreferences.ui_scale} onChange={(event) => onUiScaleChange(Number(event.target.value) as UiScale)}>
                <option value={1}>100%</option><option value={1.15}>115%</option><option value={1.3}>130%</option><option value={1.5}>150%</option>
              </select></label>
              <label className="field-block"><span>Иконок NEI на страницу</span><select aria-label="nei-page-size" value={uiPreferences.nei_page_size} onChange={event=>onNeiPageSizeChange(Number(event.target.value))}>
                {neiPageSizeOptions.map(size=><option key={size} value={size}>{size}</option>)}
              </select></label>
            </div>
          </section>}
          {canUseNeiFavorites&&<section className="quick-settings-group">
            <h3><NavIcon name="itemdb"/> Избранное NEI</h3>
            <label className="field-block"><span>Клавиша избранного</span><input aria-label="nei-favorite-hotkey" type="text" value={neiFavorites.favoriteHotkey} onChange={event=>onFavoriteHotkeyChange(event.target.value)} placeholder="A или Ctrl+A"/></label>
            <button type="button" className="quick-setting-disclosure" aria-expanded={neiFilterOpen} onClick={()=>setNeiFilterOpen(v=>!v)}><span>Скрытые предметы NEI</span><small>{neiFavorites.hiddenPatterns.length} фильтров</small><span aria-hidden="true">{neiFilterOpen?'⌃':'⌄'}</span></button>
            <div hidden={!neiFilterOpen} className="quick-setting-details"><label className="field-block"><span>Скрывать по ID или шаблону</span><textarea aria-label="nei-hidden-patterns" className="compact-textarea" value={neiHiddenPatternsDraft} onChange={event=>onHiddenPatternsChange(event.target.value)} placeholder={'<botany:pigment:*>\n<mod:item:*>'}/></label><small>Список сохраняется в вашем аккаунте.</small></div>
          </section>}
          {canManageSettings&&<section className="quick-settings-group">
            <button type="button" className="quick-setting-disclosure" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}><span>Дополнительные параметры</span><span aria-hidden="true">{advanced?'⌃':'⌄'}</span></button>
            <div hidden={!advanced} className="quick-setting-details">
              <label className="switch-field"><span>Общий крафтовый стол между серверами</span><input aria-label="shared-craft-draft-enabled" type="checkbox" checked={sharedCraftDraftEnabled} onChange={event=>onSharedCraftDraftChange(event.target.checked)}/></label><small>Влияет на локальный черновик верстака при переключении сервера.</small>
              {!technicalAvailable&&<><IconEditVisibilityControl enabled={iconSettingsEnabled} onChange={onIconSettingsEnabledChange}/><DebugPreferenceControls enabled={isHotkeyDebugEnabled} categoryLabels={debugCategoryLabels} levelLabels={debugLevelLabels} categories={debugFilters} levels={debugLevelFilters} onEnabledChange={onHotkeyDebugEnabledChange} onCategoryChange={onDebugFilterChange} onLevelChange={onDebugLevelChange}/></>}
            </div>
          </section>}
          {canManageSettings&&technicalAvailable&&onOpenTechnical&&<section className="quick-settings-group quick-tech-shortcuts">
            <h3><NavIcon name="technical"/> Техраздел</h3>
            <button type="button" className="quick-tech-link" onClick={()=>onOpenTechnical('icons')}><NavIcon name="image"/><span><strong>Иконки</strong><small>Профили и шестерёнки</small></span><span aria-hidden="true">›</span></button>
            <button type="button" className="quick-tech-link" onClick={()=>onOpenTechnical('debug')}><NavIcon name="diagnostics"/><span><strong>Отладка</strong><small>Журнал и фильтры</small></span><span aria-hidden="true">›</span></button>
          </section>}
        </div>
      </div>
    </div>
  );
}
