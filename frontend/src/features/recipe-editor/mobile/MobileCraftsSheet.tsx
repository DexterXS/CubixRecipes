import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';

import type { MobileCraftsTab } from './MobileCraftsNavigation';
import { MobileHintButton } from './MobileHintButton';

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
  english?: boolean;
}

const SHEET_FRACTIONS: Record<MobileCraftsSheetSize, number> = {
  compact: 0.4,
  medium: 0.7,
  expanded: 0.94
};

const SIZE_LABELS_RU: Record<MobileCraftsSheetSize, string> = {
  compact: 'Развернуть панель до среднего размера',
  medium: 'Развернуть панель полностью',
  expanded: 'Уменьшить панель'
};

const SIZE_LABELS_EN: Record<MobileCraftsSheetSize, string> = {
  compact: 'Expand panel to medium size',
  medium: 'Expand panel fully',
  expanded: 'Reduce panel'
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

type SheetDragSample = { y: number; time: number };

type SheetDrag = {
  pointerId: number;
  startY: number;
  startHeight: number;
  workspaceHeight: number;
  minHeight: number;
  maxHeight: number;
  originSize: MobileCraftsSheetSize;
  lastY: number;
  lastTime: number;
  pendingY: number;
  samples: SheetDragSample[];
  frame: number | null;
};

type SheetDragPhase = 'idle' | 'dragging' | 'settling';

const FAST_SWIPE_PX_PER_MS = 0.6;
const DRAG_SAMPLE_WINDOW_MS = 180;
const CLOSE_DRAG_MIN_PX = 56;
const SETTLE_DURATION_MS = 220;

function nowForPointerEvent(event: PointerEvent<HTMLElement>): number {
  return Number.isFinite(event.timeStamp) && event.timeStamp > 0 ? event.timeStamp : performance.now();
}

function detentHeight(size: MobileCraftsSheetSize, workspaceHeight: number, minHeight: number, maxHeight: number): number {
  return Math.max(minHeight, Math.min(maxHeight, workspaceHeight * SHEET_FRACTIONS[size]));
}

function nearestSheetSize(height: number, workspaceHeight: number, minHeight: number, maxHeight: number): MobileCraftsSheetSize {
  return (Object.keys(SHEET_FRACTIONS) as MobileCraftsSheetSize[])
    .sort((left, right) => Math.abs(height - detentHeight(left, workspaceHeight, minHeight, maxHeight)) - Math.abs(height - detentHeight(right, workspaceHeight, minHeight, maxHeight)))[0] ?? 'medium';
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
  onClose,
  english = false
}: MobileCraftsSheetProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  const handleRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<SheetDrag | null>(null);
  const finalizeDragRef = useRef<(pointerId?: number, clientY?: number, time?: number, reason?: 'release' | 'cancel') => void>(() => undefined);
  const settleTimerRef = useRef<number | null>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [dragPhase, setDragPhase] = useState<SheetDragPhase>('idle');
  const [previousOpen, setPreviousOpen] = useState(false);

  useEffect(() => {
    if (open && !previousOpen) {
      closeButtonRef.current?.focus({ preventScroll: true });
    }
    setPreviousOpen(open);
  }, [open, previousOpen, size]);

  function clearSettleTimer() {
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
  }

  function markSettling() {
    clearSettleTimer();
    setDragPhase('settling');
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      if (!dragRef.current) setDragPhase('idle');
    }, SETTLE_DURATION_MS);
  }

  function commitSize(next: MobileCraftsSheetSize) {
    markSettling();
    onSizeChange(next);
    saveSheetSize(id, next);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0) || dragRef.current) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    event.preventDefault();
    (window as Window & { __cubixLastPointerType?: string }).__cubixLastPointerType = event.pointerType;
    clearSettleTimer();
    const workspaceHeight = sheet.parentElement?.getBoundingClientRect().height ?? window.innerHeight;
    const minHeight = Math.min(220, workspaceHeight);
    const maxHeight = Math.max(minHeight, workspaceHeight * 0.96);
    const currentHeight = Math.max(minHeight, Math.min(maxHeight, sheet.getBoundingClientRect().height));
    const time = nowForPointerEvent(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: currentHeight,
      workspaceHeight,
      minHeight,
      maxHeight,
      originSize: size,
      lastY: event.clientY,
      lastTime: time,
      pendingY: event.clientY,
      samples: [{ y: event.clientY, time }],
      frame: null
    };
    sheet.classList.add('is-dragging');
    sheet.style.height = `${currentHeight}px`;
    setDragHeight(currentHeight);
    setDragPhase('dragging');
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !sheet) return;
    const time = nowForPointerEvent(event);
    drag.lastY = event.clientY;
    drag.lastTime = time;
    drag.pendingY = event.clientY;
    drag.samples = [...drag.samples, { y: event.clientY, time }]
      .filter((sample) => time - sample.time <= DRAG_SAMPLE_WINDOW_MS)
      .slice(-8);
    if (drag.frame === null) {
      drag.frame = window.requestAnimationFrame(() => {
        const currentDrag = dragRef.current;
        if (!currentDrag || currentDrag !== drag) return;
        currentDrag.frame = null;
        const nextHeight = Math.max(currentDrag.minHeight, Math.min(currentDrag.maxHeight, currentDrag.startHeight + currentDrag.startY - currentDrag.pendingY));
        sheet.style.height = `${nextHeight}px`;
      });
    }
  }

  function releasePointerCapture(pointerId: number) {
    const handle = handleRef.current;
    if (handle?.hasPointerCapture(pointerId)) {
      try {
        handle.releasePointerCapture(pointerId);
      } catch {
        // The browser can release capture before this cleanup runs.
      }
    }
  }

  function finishDrag(pointerId?: number, clientY?: number, time = performance.now(), reason: 'release' | 'cancel' = 'release') {
    const drag = dragRef.current;
    if (!drag || (pointerId !== undefined && drag.pointerId !== pointerId)) return;
    if (drag.frame !== null) {
      window.cancelAnimationFrame(drag.frame);
      drag.frame = null;
    }
    const finalY = Number.isFinite(clientY) ? clientY as number : drag.lastY;
    const finalTime = Number.isFinite(time) && time > 0 ? time : performance.now();
    drag.pendingY = finalY;
    drag.lastY = finalY;
    drag.lastTime = finalTime;
    const currentHeight = Math.max(drag.minHeight, Math.min(drag.maxHeight, drag.startHeight + drag.startY - finalY));
    const sheet = sheetRef.current;
    if (sheet) sheet.style.height = `${currentHeight}px`;

    const samples = [...drag.samples, { y: finalY, time: finalTime }]
      .filter((sample) => finalTime - sample.time <= DRAG_SAMPLE_WINDOW_MS)
      .slice(-8);
    const first = samples[0];
    const last = samples[samples.length - 1];
    const elapsed = Math.max(1, (last?.time ?? finalTime) - (first?.time ?? finalTime));
    const velocity = first && last ? (first.y - last.y) / elapsed : 0;
    const delta = drag.startY - finalY;
    const detents = Object.keys(SHEET_FRACTIONS) as MobileCraftsSheetSize[];
    const currentIndex = detents
      .map((detent) => detentHeight(detent, drag.workspaceHeight, drag.minHeight, drag.maxHeight))
      .reduce((best, value, index, values) => Math.abs(currentHeight - value) < Math.abs(currentHeight - values[best]) ? index : best, 0);
    const movingFast = Math.abs(velocity) >= FAST_SWIPE_PX_PER_MS;
    let targetIndex = currentIndex;
    if (movingFast) targetIndex += velocity > 0 ? 1 : -1;
    targetIndex = Math.max(0, Math.min(detents.length - 1, targetIndex));

    const compactHeight = detentHeight('compact', drag.workspaceHeight, drag.minHeight, drag.maxHeight);
    const explicitCompactClose = drag.originSize === 'compact'
      && currentHeight <= compactHeight - Math.max(CLOSE_DRAG_MIN_PX, drag.workspaceHeight * .08)
      && (delta < 0 || velocity < -FAST_SWIPE_PX_PER_MS);
    const shouldClose = reason === 'release' && explicitCompactClose;

    dragRef.current = null;
    setDragHeight(null);
    if (sheet) sheet.classList.remove('is-dragging');
    if (shouldClose) {
      clearSettleTimer();
      setDragPhase('idle');
      releasePointerCapture(drag.pointerId);
      onClose();
      return;
    }
    commitSize(detents[targetIndex] ?? nearestSheetSize(currentHeight, drag.workspaceHeight, drag.minHeight, drag.maxHeight));
    releasePointerCapture(drag.pointerId);
  }

  finalizeDragRef.current = finishDrag;

  useEffect(() => {
    const interrupt = () => finalizeDragRef.current(undefined, undefined, performance.now(), 'cancel');
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') interrupt();
    };
    window.addEventListener('blur', interrupt);
    window.addEventListener('orientationchange', interrupt);
    window.addEventListener('resize', interrupt);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.visualViewport?.addEventListener('resize', interrupt);
    return () => {
      window.removeEventListener('blur', interrupt);
      window.removeEventListener('orientationchange', interrupt);
      window.removeEventListener('resize', interrupt);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.visualViewport?.removeEventListener('resize', interrupt);
      finalizeDragRef.current(undefined, undefined, performance.now(), 'cancel');
      clearSettleTimer();
    };
  }, []);

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    finishDrag(event.pointerId, event.clientY, nowForPointerEvent(event), 'release');
  }

  function handlePointerCancel(event: PointerEvent<HTMLDivElement>) {
    finishDrag(event.pointerId, event.clientY, nowForPointerEvent(event), 'cancel');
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
  const sizeLabels = english ? SIZE_LABELS_EN : SIZE_LABELS_RU;
  const pinLabel = english
    ? (pinned ? 'Unpin panel: close after selecting an item' : 'Pin panel: keep it open after selecting an item')
    : (pinned ? 'Открепить панель: закрывать после выбора предмета' : 'Закрепить панель: не закрывать после выбора предмета');
  const pinAriaLabel = english ? (pinned ? 'Unpin panel' : 'Pin panel') : (pinned ? 'Открепить панель' : 'Закрепить панель');
  const closeLabel = english ? 'Close panel' : 'Закрыть панель';
  const resizeLabel = english ? 'Resize panel' : 'Изменить высоту панели';

  return (
    <section
      ref={sheetRef}
      className={`mobile-crafts-sheet mobile-crafts-sheet-${dragPhase}`}
      data-open={open ? 'true' : 'false'}
      data-size={size}
      data-drag-phase={dragPhase}
      data-sheet-id={id}
      aria-hidden={!open}
      aria-modal={open && size === 'expanded' ? true : undefined}
      style={{ height }}
      role="dialog"
      aria-label={title}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={handleRef}
        className="mobile-crafts-sheet-handle-area"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={(event) => finalizeDragRef.current(event.pointerId, undefined, performance.now(), 'cancel')}
        aria-label={resizeLabel}
        role="separator"
        tabIndex={0}
      >
        <span className="mobile-crafts-sheet-handle" aria-hidden="true" />
      </div>
      <header className="mobile-crafts-sheet-header">
        <strong>{title}</strong>
        <div className="mobile-crafts-sheet-actions">
          <MobileHintButton
            ref={closeButtonRef}
            type="button"
            className={`mobile-crafts-sheet-icon-button ${pinned ? 'is-active' : ''}`.trim()}
            aria-label={pinAriaLabel}
            title={pinLabel}
            hint={pinLabel}
            hintPlacement="below"
            aria-pressed={pinned}
            onClick={() => onPinnedChange(!pinned)}
          >
            <span aria-hidden="true">📌</span>
            </MobileHintButton>
          <MobileHintButton
            type="button"
            className="mobile-crafts-sheet-icon-button"
            aria-label={sizeLabels[size]}
            title={sizeLabels[size]}
            hint={sizeLabels[size]}
            hintPlacement="below"
            onClick={() => commitSize(nextSize(size))}
          >
            <span aria-hidden="true">{size === 'expanded' ? '↙️' : '↗️'}</span>
            </MobileHintButton>
          <MobileHintButton type="button" className="mobile-crafts-sheet-close" aria-label={closeLabel} title={closeLabel} hint={closeLabel} hintPlacement="below" onClick={onClose}>✕</MobileHintButton>
        </div>
      </header>
      <div className="mobile-crafts-sheet-content">{children}</div>
    </section>
  );
}

export function getInitialMobileCraftsSheetSize(id: string): MobileCraftsSheetSize {
  return loadSheetSize(id);
}
