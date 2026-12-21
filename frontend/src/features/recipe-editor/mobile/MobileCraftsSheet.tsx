import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import type { MobileCraftsTab } from './MobileCraftsNavigation';

export type MobileCraftsSheetSize = 'compact' | 'medium' | 'expanded';

interface MobileCraftsSheetProps {
  id: Exclude<MobileCraftsTab, 'craft'>;
  open: boolean;
  title: string;
  children: ReactNode;
  size: MobileCraftsSheetSize;
  onSizeChange: (size: MobileCraftsSheetSize) => void;
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
  onClose: () => void;
}

const SHEET_FRACTIONS: Record<MobileCraftsSheetSize, number> = {
  compact: 0.4,
  medium: 0.7,
  expanded: 0.94
};

const SIZE_LABELS: Record<MobileCraftsSheetSize, string> = {
  compact: 'Свернуть панель',
  medium: 'Развернуть панель',
  expanded: 'Уменьшить панель'
};

const DEFAULT_SHEET_SIZES: Record<Exclude<MobileCraftsTab, 'craft'>, MobileCraftsSheetSize> = {
  nei: 'medium',
  favorites: 'compact',
  drafts: 'medium',
  more: 'medium'
};

function nextSize(size: MobileCraftsSheetSize): MobileCraftsSheetSize {
  if (size === 'compact') return 'medium';
  if (size === 'medium') return 'expanded';
  return 'compact';
}

function loadSheetSize(id: string): MobileCraftsSheetSize {
  const fallback = id in DEFAULT_SHEET_SIZES
    ? DEFAULT_SHEET_SIZES[id as Exclude<MobileCraftsTab, 'craft'>]
    : 'medium';
  try {
    const value = window.sessionStorage.getItem(`cubixrecipes:mobile-sheet-size:v1:${id}`);
    return value === 'compact' || value === 'medium' || value === 'expanded' ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveSheetSize(id: string, size: MobileCraftsSheetSize) {
  try {
    window.sessionStorage.setItem(`cubixrecipes:mobile-sheet-size:v1:${id}`, size);
  } catch {
    // A session preference is best effort only.
  }
}

export function MobileCraftsSheet({
  id,
  open,
  title,
  children,
  size,
  onSizeChange,
  pinned,
  onPinnedChange,
  onClose
}: MobileCraftsSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [previousOpen, setPreviousOpen] = useState(false);

  useEffect(() => {
    if (open && !previousOpen) {
      closeButtonRef.current?.focus({ preventScroll: true });
    }
    setPreviousOpen(open);
  }, [open, previousOpen, size]);

  function commitSize(next: MobileCraftsSheetSize) {
    onSizeChange(next);
    saveSheetSize(id, next);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: sheet.getBoundingClientRect().height
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !sheet) return;
    const workspaceHeight = sheet.parentElement?.getBoundingClientRect().height ?? window.innerHeight;
    const minHeight = Math.min(220, workspaceHeight);
    const maxHeight = Math.max(minHeight, workspaceHeight * 0.96);
    const nextHeight = Math.max(minHeight, Math.min(maxHeight, drag.startHeight + drag.startY - event.clientY));
    setDragHeight(nextHeight);
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = drag.startY - event.clientY;
    dragRef.current = null;
    setDragHeight(null);
    if (delta < -72) {
      onClose();
      return;
    }
    const workspaceHeight = sheetRef.current?.parentElement?.getBoundingClientRect().height ?? window.innerHeight;
    const currentHeight = Math.max(0, drag.startHeight + delta);
    const nearest = (Object.entries(SHEET_FRACTIONS) as Array<[MobileCraftsSheetSize, number]>)
      .sort(([, left], [, right]) => Math.abs(currentHeight - workspaceHeight * left) - Math.abs(currentHeight - workspaceHeight * right))[0]?.[0];
    commitSize(nearest ?? size);
  }

  function handlePointerCancel(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragHeight(null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || size !== 'expanded') return;
    const focusable = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    ) ?? []).filter((element) => {
      const style = window.getComputedStyle(element);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const height = dragHeight === null ? `${SHEET_FRACTIONS[size] * 100}%` : `${dragHeight}px`;

  return (
    <section
      ref={sheetRef}
      className="mobile-crafts-sheet"
      data-open={open ? 'true' : 'false'}
      data-size={size}
      data-sheet-id={id}
      aria-hidden={!open}
      aria-modal={open && size === 'expanded' ? true : undefined}
      style={{ height }}
      role="dialog"
      aria-label={title}
      onKeyDown={handleKeyDown}
    >
      <div
        className="mobile-crafts-sheet-handle-area"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        aria-label="Изменить высоту панели"
      >
        <span className="mobile-crafts-sheet-handle" aria-hidden="true" />
      </div>
      <header className="mobile-crafts-sheet-header">
        <strong>{title}</strong>
        <div className="mobile-crafts-sheet-actions">
          <button
            ref={closeButtonRef}
            type="button"
            className={`mobile-crafts-sheet-icon-button ${pinned ? 'is-active' : ''}`.trim()}
            aria-label={pinned ? 'Открепить панель' : 'Закрепить панель'}
            aria-pressed={pinned}
            onClick={() => onPinnedChange(!pinned)}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="m7 3 6 6-2 2 3 3-1.5 1.5-3-3-2 2-1-6L3 6l1-1 3.5 1.5L9 5l-2-2L7 3Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
          </button>
          <button
            type="button"
            className="mobile-crafts-sheet-icon-button"
            aria-label={SIZE_LABELS[size]}
            title={SIZE_LABELS[size]}
            onClick={() => commitSize(nextSize(size))}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d={size === 'expanded' ? 'M4 8V4h4M16 12v4h-4M4 4l5 5M16 16l-5-5' : 'M4 12v4h4M16 8V4h-4M4 16l5-5M16 4l-5 5'} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" className="mobile-crafts-sheet-close" aria-label="Закрыть панель" onClick={onClose}>×</button>
        </div>
      </header>
      <div className="mobile-crafts-sheet-content">{children}</div>
    </section>
  );
}

export function getInitialMobileCraftsSheetSize(id: string): MobileCraftsSheetSize {
  return loadSheetSize(id);
}
