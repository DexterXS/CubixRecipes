import { useEffect, useRef } from 'react';
import type { NeiFavoritesProfile, UiPreferences, UiScale } from '../../types';
import type { MobilePanelBehavior } from '../recipe-editor/mobile/useMobileItemPlacement';
import './AppSettingsModal.css';

type BooleanRecord = Record<string, boolean>;

type AppSettingsModalProps = {
  open: boolean;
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
  mobilePanelBehavior: MobilePanelBehavior;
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
  onMobilePanelBehaviorChange: (value: MobilePanelBehavior) => void;
};

const neiPageSizeOptions = [16, 32, 64, 96, 128, 256, 512];

export function AppSettingsModal({
  open,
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
  mobilePanelBehavior,
  onClose,
  onUiScaleChange,
  onNeiPageSizeChange,
  onSharedCraftDraftChange,
  onIconSettingsEnabledChange,
  onHotkeyDebugEnabledChange,
  onDebugFilterChange,
  onDebugLevelChange,
  onFavoriteHotkeyChange,
  onHiddenPatternsChange,
  onMobilePanelBehaviorChange
}: AppSettingsModalProps) {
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
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      ));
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
          <section className="settings-section mobile-panel-behavior-settings">
            <div className="settings-section-title">
              <h3>После выбора предмета</h3>
              <span>Как вести себя каталогу NEI и избранному после выбора ингредиента.</span>
            </div>
            <div className="settings-radio-list">
              <label className="settings-radio-option">
                <input
                  type="radio"
                  name="mobile-panel-behavior"
                  value="auto"
                  aria-label="mobile-panel-behavior-auto"
                  checked={mobilePanelBehavior === 'auto'}
                  onChange={() => onMobilePanelBehaviorChange('auto')}
                />
                <span><strong>🔄 Автоматически</strong><small>Скрывать каталог при выборе предмета и возвращать его после освобождения предмета</small></span>
              </label>
              <label className="settings-radio-option">
                <input
                  type="radio"
                  name="mobile-panel-behavior"
                  value="persistent"
                  aria-label="mobile-panel-behavior-persistent"
                  checked={mobilePanelBehavior === 'persistent'}
                  onChange={() => onMobilePanelBehaviorChange('persistent')}
                />
                <span><strong>📌 Оставлять открытым</strong><small>Каталог остаётся открытым после выбора предмета</small></span>
              </label>
              <label className="settings-radio-option">
                <input
                  type="radio"
                  name="mobile-panel-behavior"
                  value="single"
                  aria-label="mobile-panel-behavior-single"
                  checked={mobilePanelBehavior === 'single'}
                  onChange={() => onMobilePanelBehaviorChange('single')}
                />
                <span><strong>✕ Закрывать</strong><small>Закрывать каталог после выбора предмета без автоматического возврата</small></span>
              </label>
            </div>
          </section>
          {canManageSettings ? (
            <>
              <label className="field-block settings-scale-control">
                <span>Масштаб интерфейса</span>
                <select aria-label="ui-scale" value={uiPreferences.ui_scale} onChange={(event) => onUiScaleChange(Number(event.target.value) as UiScale)}>
                  <option value={1}>100%</option>
                  <option value={1.15}>115%</option>
                  <option value={1.3}>130%</option>
                  <option value={1.5}>150%</option>
                </select>
              </label>
              <label className="field-block">
                <span>Иконок NEI на страницу</span>
                <select
                  aria-label="nei-page-size"
                  value={uiPreferences.nei_page_size}
                  onChange={(event) => onNeiPageSizeChange(Number(event.target.value))}
                >
                  {neiPageSizeOptions.map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
              </label>
              <label className="switch-field">
                <span>Общий крафтовый стол между серверами</span>
                <input
                  aria-label="shared-craft-draft-enabled"
                  type="checkbox"
                  checked={sharedCraftDraftEnabled}
                  onChange={(event) => onSharedCraftDraftChange(event.target.checked)}
                />
              </label>
              <label className="switch-field">
                <span>Показывать шестерёнки настройки иконок</span>
                <input
                  aria-label="icon-settings-enabled"
                  type="checkbox"
                  checked={iconSettingsEnabled}
                  onChange={(event) => onIconSettingsEnabledChange(event.target.checked)}
                />
              </label>
              <section className="settings-section">
                <div className="settings-section-title">
                  <h3>Debug режим</h3>
                  <span>События интерфейса, рецепта, API и загрузок видны только админам. Фильтры защищают ленту от лишнего шума.</span>
                </div>
                <label className="switch-field">
                  <span>Включить debug</span>
                  <input
                    aria-label="hotkey-debug-enabled"
                    type="checkbox"
                    checked={isHotkeyDebugEnabled}
                    onChange={(event) => onHotkeyDebugEnabledChange(event.target.checked)}
                  />
                </label>
                <div className="settings-section-title compact">
                  <h3>Категории</h3>
                  <span>{Object.values(debugFilters).filter(Boolean).length}/{Object.keys(debugFilters).length}</span>
                </div>
                <div className="debug-filter-grid">
                  {Object.entries(debugCategoryLabels).map(([category, label]) => (
                    <label key={category} className="view-toggle">
                      <input type="checkbox" checked={Boolean(debugFilters[category])} onChange={(event) => onDebugFilterChange(category, event.target.checked)} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
                <div className="settings-section-title compact">
                  <h3>Уровни</h3>
                  <span>{Object.values(debugLevelFilters).filter(Boolean).length}/{Object.keys(debugLevelFilters).length}</span>
                </div>
                <div className="debug-filter-grid">
                  {Object.entries(debugLevelLabels).map(([level, label]) => (
                    <label key={level} className="view-toggle">
                      <input type="checkbox" checked={Boolean(debugLevelFilters[level])} onChange={(event) => onDebugLevelChange(level, event.target.checked)} />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </section>
            </>
          ) : null}
          {canUseNeiFavorites ? (
            <section className="settings-section">
              <div className="settings-section-title">
                <h3>NEI избранное и фильтр</h3>
                <span>Сохраняется на backend в data по email пользователя.</span>
              </div>
              <label className="field-block">
                <span>Клавиша избранного</span>
                <input aria-label="nei-favorite-hotkey" type="text" value={neiFavorites.favoriteHotkey} onChange={(event) => onFavoriteHotkeyChange(event.target.value)} placeholder="A или Ctrl+A" />
              </label>
              <label className="field-block">
                <span>Скрывать из NEI</span>
                <textarea
                  aria-label="nei-hidden-patterns"
                  className="compact-textarea"
                  value={neiHiddenPatternsDraft}
                  onChange={(event) => onHiddenPatternsChange(event.target.value)}
                  placeholder={'<botany:pigment:*>\n<mod:item:*>'}
                />
              </label>
              <div className="inline-status inline-status-default">
                <span>Фильтров: {neiFavorites.hiddenPatterns.length}. Вкладок: {neiFavorites.tabs.length}.</span>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
