import { createPortal } from 'react-dom';
import { type CSSProperties, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { ModSelection, NeiModOption } from './useNeiModFilter';
import './NeiModFilter.css';

type FilterCopy = {
  allMods: string;
  selectedMods: string;
  noMods: string;
  title: string;
  searchPlaceholder: string;
  searchLabel: string;
  clearSearch: string;
  selectAll: string;
  clearAll: string;
  invert: string;
  selectFound: string;
  clearFound: string;
  invertFound: string;
  selectAllShort: string;
  clearAllShort: string;
  invertShort: string;
  selectFoundShort: string;
  clearFoundShort: string;
  invertFoundShort: string;
  only: string;
  noResults: string;
  reset: string;
  done: string;
  resetQuick: string;
};

const russianCopy: FilterCopy = {
  allMods: 'Все моды',
  selectedMods: 'Выбрано модов',
  noMods: 'Моды не выбраны',
  title: 'Фильтр по модам',
  searchPlaceholder: 'Найти мод...',
  searchLabel: 'Поиск модов',
  clearSearch: 'Очистить поиск модов',
  selectAll: 'Выбрать все',
  clearAll: 'Снять все',
  invert: 'Инвертировать',
  selectFound: 'Выбрать найденные',
  clearFound: 'Снять с найденных',
  invertFound: 'Инвертировать найденные',
  selectAllShort: 'Все',
  clearAllShort: 'Снять',
  invertShort: 'Инверсия',
  selectFoundShort: 'Найденные',
  clearFoundShort: 'Снять',
  invertFoundShort: 'Инверсия',
  only: 'Только',
  noResults: 'Моды не найдены',
  reset: 'Сбросить',
  done: 'Готово',
  resetQuick: 'Сбросить фильтр модов'
};

const englishCopy: FilterCopy = {
  allMods: 'All mods',
  selectedMods: 'Selected mods',
  noMods: 'No mods selected',
  title: 'Filter by mods',
  searchPlaceholder: 'Find a mod...',
  searchLabel: 'Search mods',
  clearSearch: 'Clear mod search',
  selectAll: 'Select all',
  clearAll: 'Clear all',
  invert: 'Invert selection',
  selectFound: 'Select found',
  clearFound: 'Clear found',
  invertFound: 'Invert found',
  selectAllShort: 'All',
  clearAllShort: 'Clear',
  invertShort: 'Invert',
  selectFoundShort: 'Found',
  clearFoundShort: 'Clear',
  invertFoundShort: 'Invert',
  only: 'Only',
  noResults: 'No mods found',
  reset: 'Reset',
  done: 'Done',
  resetQuick: 'Reset mod filter'
};

export interface NeiModFilterProps<T> {
  availableMods: NeiModOption<T>[];
  filteredMods: NeiModOption<T>[];
  modFilterQuery: string;
  setModFilterQuery: (query: string) => void;
  selection: ModSelection;
  selectedIds: ReadonlySet<string>;
  selectedCount: number;
  isFilterActive: boolean;
  toggleMod: (id: string) => void;
  selectOnly: (id: string) => void;
  selectAll: () => void;
  clearAll: () => void;
  invertSelection: () => void;
  resetFilter: () => void;
  renderIcon: (entry: T) => ReactNode;
  english?: boolean;
}

type MenuPosition = CSSProperties & { '--nei-mod-filter-max-height'?: string };

const MENU_ANIMATION_MS = 130;
const VIEWPORT_GUTTER = 8;
const MENU_MIN_HEIGHT = 190;
const MENU_MAX_HEIGHT = 460;

function isMobileFilterViewport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia('(max-width: 1024px), (pointer: coarse)').matches;
  } catch {
    return window.innerWidth <= 1024;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

function scheduleFrame(callback: () => void): number {
  if (typeof window.requestAnimationFrame === 'function') {
    return window.requestAnimationFrame(callback);
  }
  return window.setTimeout(callback, 0);
}

function useMenuPosition(anchorRef: RefObject<HTMLElement>, isMounted: boolean): MenuPosition {
  const [position, setPosition] = useState<MenuPosition>({});

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor || !isMounted) return;
    const rect = anchor.getBoundingClientRect();
    const visualViewport = window.visualViewport;
    const viewportWidth = visualViewport?.width || window.innerWidth;
    const viewportHeight = visualViewport?.height || window.innerHeight;
    const viewportTop = visualViewport?.offsetTop || 0;
    const availableViewportWidth = Math.max(1, viewportWidth - VIEWPORT_GUTTER * 2);

    if (isMobileFilterViewport()) {
      const width = Math.min(availableViewportWidth, Math.max(280, availableViewportWidth));
      const minHeight = Math.min(280, Math.max(1, viewportHeight - VIEWPORT_GUTTER * 2));
      const height = clamp(Math.floor(viewportHeight * 0.92), minHeight, Math.max(minHeight, viewportHeight - VIEWPORT_GUTTER * 2));
      const top = viewportTop + Math.max(VIEWPORT_GUTTER, Math.floor((viewportHeight - height) / 2));
      setPosition({
        left: VIEWPORT_GUTTER,
        top,
        width,
        height,
        maxHeight: height,
        '--nei-mod-filter-max-height': `${height}px`
      });
      return;
    }

    const width = Math.min(Math.max(rect.width, 280), availableViewportWidth);
    const left = clamp(rect.left, VIEWPORT_GUTTER, Math.max(VIEWPORT_GUTTER, viewportWidth - width - VIEWPORT_GUTTER));
    const spaceBelow = Math.max(0, viewportHeight - rect.bottom - VIEWPORT_GUTTER);
    const spaceAbove = Math.max(0, rect.top - VIEWPORT_GUTTER);
    const placeAbove = spaceBelow < MENU_MIN_HEIGHT && spaceAbove > spaceBelow;
    const availableSpace = placeAbove ? spaceAbove : spaceBelow;
    const availableViewportHeight = Math.max(1, viewportHeight - VIEWPORT_GUTTER * 2);
    const maxHeight = Math.min(
      MENU_MAX_HEIGHT,
      availableViewportHeight,
      Math.max(140, availableSpace || availableViewportHeight)
    );
    const top = placeAbove
      ? clamp(rect.top - maxHeight - 6, VIEWPORT_GUTTER, Math.max(VIEWPORT_GUTTER, viewportHeight - maxHeight - VIEWPORT_GUTTER))
      : clamp(rect.bottom + 6, VIEWPORT_GUTTER, Math.max(VIEWPORT_GUTTER, viewportHeight - maxHeight - VIEWPORT_GUTTER));
    setPosition({
      left,
      top,
      width,
      maxHeight,
      '--nei-mod-filter-max-height': `${maxHeight}px`
    });
  }, [anchorRef, isMounted]);

  useEffect(() => {
    if (!isMounted) return undefined;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.visualViewport?.addEventListener('resize', updatePosition);
    window.visualViewport?.addEventListener('scroll', updatePosition);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      window.visualViewport?.removeEventListener('resize', updatePosition);
      window.visualViewport?.removeEventListener('scroll', updatePosition);
    };
  }, [isMounted, updatePosition]);

  return position;
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M3 4h14l-5.3 6.1v4.1l-3.4 1.8v-5.9L3 4Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}
export function NeiModFilter<T>({
  availableMods,
  filteredMods,
  modFilterQuery,
  setModFilterQuery,
  selection,
  selectedIds,
  selectedCount,
  isFilterActive,
  toggleMod,
  selectOnly,
  selectAll,
  clearAll,
  invertSelection,
  resetFilter,
  renderIcon,
  english = false
}: NeiModFilterProps<T>) {
  const copy = english ? englishCopy : russianCopy;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [menuMounted, setMenuMounted] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const position = useMenuPosition(triggerRef, menuMounted);

  const closeMenu = useCallback(() => {
    if (!menuMounted) return;
    setMenuVisible(false);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      setMenuMounted(false);
      closeTimerRef.current = null;
      triggerRef.current?.focus();
    }, MENU_ANIMATION_MS);
  }, [menuMounted]);

  const openMenu = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setMenuMounted(true);
    scheduleFrame(() => {
      setMenuVisible(true);
      if (!isMobileFilterViewport()) {
        scheduleFrame(() => searchRef.current?.focus());
      }
    });
  }, []);

  const toggleMenu = () => {
    if (menuMounted) closeMenu();
    else openMenu();
  };

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  }, []);

  useEffect(() => {
    const forceCloseMenu = () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setMenuVisible(false);
      setMenuMounted(false);
    };
    window.addEventListener('cubixrecipes:mobile-surface-change', forceCloseMenu);
    return () => window.removeEventListener('cubixrecipes:mobile-surface-change', forceCloseMenu);
  }, []);

  useEffect(() => {
    if (!menuMounted) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeMenu, menuMounted]);

  const summary = selection.mode === 'all'
    ? copy.allMods
    : selectedCount === 0
      ? copy.noMods
      : selectedCount <= 2
        ? availableMods.filter((mod) => selectedIds.has(mod.id)).map((mod) => mod.displayName).join(', ')
        : copy.selectedMods;

  const actionLabels = modFilterQuery.trim()
    ? { select: copy.selectFound, clear: copy.clearFound, invert: copy.invertFound }
    : { select: copy.selectAll, clear: copy.clearAll, invert: copy.invert };
  const triggerTop = triggerRef.current?.getBoundingClientRect().top;
  const isPlacedAbove = typeof position.top === 'number'
    && typeof triggerTop === 'number'
    && position.top < triggerTop;

  const menu = menuMounted ? createPortal(
      <>
        <button type="button" className="nei-mod-filter-backdrop" aria-label={copy.done} onClick={closeMenu} tabIndex={-1} />
        <div
          ref={menuRef}
          className={`nei-mod-filter-menu ${menuVisible ? 'is-open' : 'is-closing'}`}
          data-placement={isPlacedAbove ? 'above' : 'below'}
          role="dialog"
          aria-label={copy.title}
          aria-modal={isMobileFilterViewport() || undefined}
          style={position}
        >
      <div className="nei-mod-filter-menu-header">
        <strong>{copy.title} <span className="nei-mod-filter-header-count" aria-live="polite">{selectedCount}/{availableMods.length}</span></strong>
        <button type="button" className="nei-mod-filter-close" aria-label={copy.done} onClick={closeMenu}>×</button>
      </div>
      <div className="nei-mod-filter-search-wrap">
        <input
          ref={searchRef}
          type="search"
          aria-label={copy.searchLabel}
          placeholder={copy.searchPlaceholder}
          value={modFilterQuery}
          onChange={(event) => setModFilterQuery(event.target.value)}
          onKeyDown={(event) => event.stopPropagation()}
        />
        {modFilterQuery ? <button type="button" className="nei-mod-filter-clear-search" aria-label={copy.clearSearch} onClick={() => {
          setModFilterQuery('');
          searchRef.current?.focus();
        }}>×</button> : null}
      </div>
      <div className="nei-mod-filter-actions" role="group" aria-label={copy.title}>
        <button type="button" aria-label={actionLabels.select} onClick={selectAll}><span className="nei-mod-filter-action-full">{actionLabels.select}</span><span className="nei-mod-filter-action-short">{modFilterQuery.trim() ? copy.selectFoundShort : copy.selectAllShort}</span></button>
        <button type="button" aria-label={actionLabels.clear} onClick={clearAll}><span className="nei-mod-filter-action-full">{actionLabels.clear}</span><span className="nei-mod-filter-action-short">{modFilterQuery.trim() ? copy.clearFoundShort : copy.clearAllShort}</span></button>
        <button type="button" aria-label={actionLabels.invert} onClick={invertSelection}><span className="nei-mod-filter-action-full">{actionLabels.invert}</span><span className="nei-mod-filter-action-short">{modFilterQuery.trim() ? copy.invertFoundShort : copy.invertShort}</span></button>
      </div>
      <div className="nei-mod-filter-options" role="listbox" aria-label={copy.title}>
        {filteredMods.length ? filteredMods.map((mod) => {
          const selected = selectedIds.has(mod.id);
          return (
            <div
              key={mod.id}
              className={`nei-mod-filter-option ${selected ? 'is-selected' : ''}`}
              role="option"
              aria-selected={selected}
              tabIndex={0}
              onClick={() => toggleMod(mod.id)}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  toggleMod(mod.id);
                }
              }}
            >
              <input
                type="checkbox"
                checked={selected}
                aria-label={mod.displayName}
                onClick={(event) => event.stopPropagation()}
                onChange={() => toggleMod(mod.id)}
              />
              <span className="nei-mod-filter-option-icon" aria-hidden="true">{renderIcon(mod.first) || mod.displayName.slice(0, 2)}</span>
              <span className="nei-mod-filter-option-name" title={`${mod.displayName} · ${mod.id}`}>{mod.displayName}</span>
              <span className="nei-mod-filter-option-count">{mod.count}</span>
              <button
                type="button"
                className="nei-mod-filter-only"
                aria-label={`${copy.only} ${mod.displayName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  selectOnly(mod.id);
                }}
              >
                {copy.only}
              </button>
            </div>
          );
        }) : <div className="nei-mod-filter-no-results">{copy.noResults}</div>}
      </div>
      <div className="nei-mod-filter-footer">
        <button type="button" className="secondary-button" onClick={resetFilter}>{copy.reset}</button>
        <button type="button" className="primary-button" onClick={closeMenu}>{copy.done}</button>
      </div>
        </div>
      </>,
    document.body
  ) : null;

  return (
    <div className="nei-mod-filter">
      <div className="nei-mod-filter-trigger-row">
        <button
          ref={triggerRef}
          type="button"
          className={`nei-mod-filter-trigger ${isFilterActive ? 'is-active' : ''}`}
          aria-expanded={menuMounted}
          aria-haspopup="dialog"
          aria-label={`${copy.title}: ${summary}`}
          onClick={toggleMenu}
        >
          <span className="nei-mod-filter-trigger-icon"><FilterIcon /></span>
          <span className="nei-mod-filter-trigger-text" title={summary}>{summary}</span>
          <span className="nei-mod-filter-trigger-count">{selectedCount}</span>
          <span className="nei-mod-filter-trigger-arrow" aria-hidden="true">⌄</span>
        </button>
        {isFilterActive ? <button type="button" className="nei-mod-filter-quick-reset" aria-label={copy.resetQuick} onClick={resetFilter}>×</button> : null}
      </div>
      {menu}
    </div>
  );
}
