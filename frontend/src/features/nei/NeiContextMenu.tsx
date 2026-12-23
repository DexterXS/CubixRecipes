import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import './NeiContextMenu.css';

export type NeiMenuAction = {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  detail?: string;
  help?: string;
  ariaLabel?: string;
  children?: NeiMenuAction[];
  onSelect?: () => void;
  separatorBefore?: boolean;
};

export type NeiContextMenuProps = {
  x: number;
  y: number;
  raw: string;
  title?: string;
  status?: string;
  actions: NeiMenuAction[];
  onClose: () => void;
  mobile?: boolean;
};

type Position = { left: number; top: number; side: 'root' | 'left' | 'right' };
const MARGIN = 8;
const WIDTH = 248;
const GAP = 2;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
function mobileViewport() {
  return window.innerWidth <= 640 || Boolean(window.matchMedia?.('(hover: none), (pointer: coarse)').matches);
}

export default function NeiContextMenu({
  x, y, raw, title, status, actions, onClose, mobile
}: NeiContextMenuProps) {
  const [touchMode, setTouchMode] = useState(mobileViewport);
  const isMobile = mobile ?? touchMode;
  const [path, setPath] = useState<string[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [layoutVersion, setLayoutVersion] = useState(0);
  const panels = useRef(new Map<number, HTMLDivElement>());
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<{ level: number; id?: string } | null>(null);
  const leaveTimer = useRef<number | null>(null);

  const groups: NeiMenuAction[] = [];
  let nextActions = actions;
  for (const id of path) {
    const group = nextActions.find((item) => item.id === id && item.children?.length && !item.disabled);
    if (!group) break;
    groups.push(group);
    nextActions = group.children!;
  }
  const levels = [actions, ...groups.map((group) => group.children!)];

  const cancelLeave = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
  };
  useLayoutEffect(() => {
    const onResize = () => {
      setTouchMode(mobileViewport());
      setLayoutVersion((value) => value + 1);
    };
    window.addEventListener('resize', onResize);
    const media = window.matchMedia?.('(hover: none), (pointer: coarse)');
    media?.addEventListener?.('change', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      media?.removeEventListener?.('change', onResize);
      cancelLeave();
    };
  }, []);
  useLayoutEffect(() => {
    pendingFocus.current = { level: 0 };
    setPath([]);
  }, [x, y, raw, isMobile]);

  // Place each panel from its actual dimensions after rendering; flyout triggers
  // are measured within their parent panel, and every panel stays in this DOM.
  useLayoutEffect(() => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const panelWidth = Math.min(WIDTH, Math.max(0, viewportWidth - MARGIN * 2));
    const measured = (level: number) => panels.current.get(level)?.getBoundingClientRect();
    const rootLevel = isMobile ? groups.length : 0;
    const rootHeight = Math.min(measured(rootLevel)?.height || 0, viewportHeight - 2 * MARGIN);
    const root: Position = {
      left: clamp(x, MARGIN, viewportWidth - MARGIN - panelWidth),
      top: clamp(y, MARGIN, viewportHeight - MARGIN - rootHeight),
      side: 'root'
    };
    const updated: Position[] = [root];
    if (!isMobile) {
      for (let level = 1; level <= groups.length; level++) {
        const parent = updated[level - 1];
        const parentRect = measured(level - 1);
        const triggerRect = triggers.current.get(`${level - 1}:${groups[level - 1].id}`)?.getBoundingClientRect();
        // Relative offset avoids lag when a parent panel was itself just clamped.
        const triggerOffset = triggerRect && parentRect ? triggerRect.top - parentRect.top : 0;
        const height = Math.min(measured(level)?.height || 0, viewportHeight - 2 * MARGIN);
        const right = parent.left + panelWidth + GAP;
        const left = parent.left - panelWidth - GAP;
        const preferRight = right + panelWidth <= viewportWidth - MARGIN || left < MARGIN && viewportWidth - right >= parent.left;
        updated.push({
          left: clamp(preferRight ? right : left, MARGIN, viewportWidth - MARGIN - panelWidth),
          top: clamp(parent.top + triggerOffset, MARGIN, viewportHeight - MARGIN - height),
          side: preferRight ? 'right' : 'left'
        });
      }
    }
    setPositions((previous) => JSON.stringify(previous) === JSON.stringify(updated) ? previous : updated);
    const focus = pendingFocus.current;
    if (focus) {
      const row = focus.id
        ? triggers.current.get(`${focus.level}:${focus.id}`)
        : panels.current.get(focus.level)?.querySelector<HTMLButtonElement>('button:not(:disabled)');
      if (row) {
        row.focus({ preventScroll: true });
        pendingFocus.current = null;
      }
    }
  }, [x, y, raw, title, status, actions, path, isMobile, layoutVersion]);

  const open = (level: number, item: NeiMenuAction, moveFocus: boolean) => {
    cancelLeave();
    if (item.disabled || !item.children?.length) return;
    if (moveFocus) pendingFocus.current = { level: level + 1 };
    setPath((previous) => [...previous.slice(0, level), item.id]);
  };
  const collapse = (level: number, returnFocus: boolean) => {
    const group = groups[level - 1];
    if (returnFocus && group) pendingFocus.current = { level: level - 1, id: group.id };
    setPath((previous) => previous.slice(0, Math.max(0, level - 1)));
  };
  const activate = (level: number, item: NeiMenuAction) => {
    if (item.disabled) return;
    if (item.children?.length) open(level, item, true);
    else {
      onClose();
      item.onSelect?.();
    }
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>, level: number) => {
    const panel = panels.current.get(level);
    const rows = [...(panel?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [])];
    const current = rows.indexOf(document.activeElement as HTMLButtonElement);
    const action = levels[level]?.find((item) => item.id === (document.activeElement as HTMLButtonElement)?.dataset.menuId);
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'Escape', 'Tab'].includes(event.key)) return;
    event.stopPropagation();
    if (event.key === 'Tab') {
      onClose();
      return;
    }
    event.preventDefault();
    switch (event.key) {
      case 'ArrowDown': rows[(current + 1) % rows.length]?.focus(); break;
      case 'ArrowUp': rows[(current < 0 ? 0 : current - 1 + rows.length) % rows.length]?.focus(); break;
      case 'Home': rows[0]?.focus(); break;
      case 'End': rows[rows.length - 1]?.focus(); break;
      case 'ArrowRight': if (action?.children?.length) open(level, action, true); break;
      case 'ArrowLeft': if (level > 0) collapse(level, true); else if (groups.length) setPath([]); break;
      case 'Escape': onClose(); break;
    }
  };
  const positionFor = (level: number) => positions[isMobile ? 0 : level] || {
    left: clamp(x, MARGIN, window.innerWidth - MARGIN - WIDTH),
    top: clamp(y, MARGIN, window.innerHeight - MARGIN),
    side: 'root'
  };
  const renderPanel = (items: NeiMenuAction[], level: number) => {
    const group = groups[level - 1];
    const position = positionFor(level);
    return (
      <div
        key={level}
        ref={(node) => { if (node) panels.current.set(level, node); else panels.current.delete(level); }}
        className="nei-menu-panel"
        role="menu"
        aria-label={group?.label || title || raw}
        data-side={position.side}
        style={{ left: position.left, top: position.top }}
        onKeyDown={(event) => onKey(event, level)}
        onScroll={() => { if (!isMobile && groups.length > level) setLayoutVersion((value) => value + 1); }}
      >
        {level === 0 && (
          <header className="nei-menu-header">
            {title && title !== raw && <strong title={title}>{title}</strong>}
            <code title={raw}>{raw}</code>
            {status && <span className="nei-menu-status" title={status}>{status}</span>}
          </header>
        )}
        {group && (isMobile ? (
          <button type="button" className="nei-menu-back" role="menuitem" onClick={() => collapse(level, true)}>
            <span aria-hidden="true">‹</span> {group.label}
          </button>
        ) : <div className="nei-menu-subtitle">{group.label}</div>)}
        {items.map((item) => {
          const hasChildren = Boolean(item.children?.length);
          const isOpen = hasChildren && groups[level]?.id === item.id;
          return (
            <div key={item.id} className={item.separatorBefore ? 'nei-menu-section-start' : undefined}>
              {item.separatorBefore && <div className="nei-menu-separator" role="separator" />}
              <button
                type="button"
                ref={(node) => { const key = `${level}:${item.id}`; if (node) triggers.current.set(key, node); else triggers.current.delete(key); }}
                data-menu-id={item.id}
                className={`nei-menu-row${isOpen ? ' is-open' : ''}${item.danger ? ' is-danger' : ''}${item.checked ? ' is-checked' : ''}`}
                role={item.checked !== undefined && !hasChildren ? 'menuitemcheckbox' : 'menuitem'}
                aria-checked={item.checked !== undefined && !hasChildren ? item.checked : undefined}
                aria-haspopup={hasChildren ? 'menu' : undefined}
                aria-expanded={hasChildren ? isOpen : undefined}
                disabled={item.disabled}
                aria-label={item.ariaLabel}
                title={item.help || (item.detail ? `${item.label} — ${item.detail}` : item.label)}
                onMouseEnter={() => {
                  if (isMobile || item.disabled) return;
                  cancelLeave();
                  if (hasChildren) open(level, item, false);
                  else setPath((previous) => previous.length > level ? previous.slice(0, level) : previous);
                }}
                onClick={() => activate(level, item)}
              >
                <span className="nei-menu-icon" aria-hidden="true">{item.icon || (item.checked ? '✓' : '')}</span>
                <span className="nei-menu-label">{item.label}</span>
                {item.detail && <span className="nei-menu-detail">{item.detail}</span>}
                {hasChildren ? <span className="nei-menu-chevron" aria-hidden="true">›</span> : item.checked ? <span className="nei-menu-check" aria-hidden="true">✓</span> : null}
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className={`nei-context-menu nei-menu${isMobile ? ' nei-menu-touch' : ''}`}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
      onMouseEnter={cancelLeave}
      onMouseLeave={() => {
        if (!isMobile && groups.length) {
          cancelLeave();
          leaveTimer.current = window.setTimeout(() => setPath([]), 250);
        }
      }}
    >
      {isMobile ? renderPanel(levels[groups.length], groups.length) : levels.map(renderPanel)}
    </div>
  );
}
