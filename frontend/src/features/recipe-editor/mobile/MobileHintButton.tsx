import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type FocusEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';

const LONG_PRESS_DELAY_MS = 500;
const HOVER_DELAY_MS = 280;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;
const HINT_VISIBLE_MS = 1800;

type MobileHintButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  hint: string;
  hintPlacement?: 'above' | 'below';
};

/**
 * A button with an explicit input-aware hint policy:
 * - touch gets a hint only after a long press;
 * - mouse and pen hover get a short delayed hint;
 * - keyboard focus remains accessible without inheriting sticky touch hover.
 */
export const MobileHintButton = forwardRef<HTMLButtonElement, MobileHintButtonProps>(function MobileHintButton({
  hint,
  hintPlacement = 'above',
  children,
  className,
  title: _title,
  onPointerEnter,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onFocus,
  onBlur,
  onKeyDown,
  onClick,
  ...buttonProps
}, ref) {
  const hintId = useId();
  const [longPressVisible, setLongPressVisible] = useState(false);
  const [hoverVisible, setHoverVisible] = useState(false);
  const [focusVisible, setFocusVisible] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const pointerRef = useRef<{ id: number; x: number; y: number; longPressed: boolean } | null>(null);
  const lastPointerTypeRef = useRef<'touch' | 'pen' | 'mouse' | 'keyboard' | null>(null);
  const suppressClickRef = useRef(false);

  function clearTimer(timerRef: { current: number | null }) {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function clearTimers() {
    clearTimer(longPressTimerRef);
    clearTimer(hoverTimerRef);
    clearTimer(hideTimerRef);
  }

  function hideHint() {
    clearTimers();
    suppressClickRef.current = false;
    setLongPressVisible(false);
    setHoverVisible(false);
    setFocusVisible(false);
  }

  function showLongPressHint() {
    setLongPressVisible(true);
    clearTimer(hideTimerRef);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      suppressClickRef.current = false;
      setLongPressVisible(false);
    }, HINT_VISIBLE_MS);
  }

  function scheduleHoverHint(event: ReactPointerEvent<HTMLButtonElement>) {
    const buttons = Number.isFinite(event.buttons) ? event.buttons : 0;
    if ((event.pointerType !== 'mouse' && event.pointerType !== 'pen') || buttons !== 0) return;
    clearTimer(hoverTimerRef);
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHoverVisible(true);
    }, HOVER_DELAY_MS);
  }

  useEffect(() => () => clearTimers(), []);

  function handlePointerEnter(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
      lastPointerTypeRef.current = event.pointerType;
      scheduleHoverHint(event);
    }
    onPointerEnter?.(event);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'touch' || event.pointerType === 'pen' || event.pointerType === 'mouse') {
      lastPointerTypeRef.current = event.pointerType;
      (window as Window & { __cubixLastPointerType?: string }).__cubixLastPointerType = event.pointerType;
    }
    clearTimer(hoverTimerRef);
    setHoverVisible(false);
    setFocusVisible(false);
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, longPressed: false };
    if (event.pointerType === 'touch') {
      clearTimer(longPressTimerRef);
      longPressTimerRef.current = window.setTimeout(() => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.id !== event.pointerId) return;
        pointer.longPressed = true;
        suppressClickRef.current = true;
        showLongPressHint();
      }, LONG_PRESS_DELAY_MS);
    }
    onPointerDown?.(event);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const pointer = pointerRef.current;
    if (pointer && pointer.id === event.pointerId && !pointer.longPressed
      && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > LONG_PRESS_MOVE_TOLERANCE_PX) {
      clearTimer(longPressTimerRef);
    }
    if (event.pointerType === 'pen' && event.buttons === 0) {
      scheduleHoverHint(event);
    }
    onPointerMove?.(event);
  }

  function finishPointer(event: ReactPointerEvent<HTMLButtonElement>) {
    const pointer = pointerRef.current;
    if (pointer?.id === event.pointerId) {
      if (!pointer.longPressed) clearTimer(longPressTimerRef);
      pointerRef.current = null;
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    finishPointer(event);
    onPointerUp?.(event);
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    finishPointer(event);
    hideHint();
    onPointerCancel?.(event);
  }

  function handlePointerLeave(event: ReactPointerEvent<HTMLButtonElement>) {
    clearTimer(hoverTimerRef);
    setHoverVisible(false);
    if (pointerRef.current?.id === event.pointerId && !pointerRef.current.longPressed) clearTimer(longPressTimerRef);
    onPointerLeave?.(event);
  }

  function handleFocus(event: FocusEvent<HTMLButtonElement>) {
    const globalPointerType = (window as Window & { __cubixLastPointerType?: string }).__cubixLastPointerType;
    const fromKeyboard = lastPointerTypeRef.current === 'keyboard'
      || globalPointerType === 'keyboard'
      || (lastPointerTypeRef.current === null && !globalPointerType);
    setFocusVisible(fromKeyboard);
    onFocus?.(event);
  }

  function handleBlur(event: FocusEvent<HTMLButtonElement>) {
    setFocusVisible(false);
    setLongPressVisible(false);
    setHoverVisible(false);
    clearTimers();
    onBlur?.(event);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    lastPointerTypeRef.current = 'keyboard';
    (window as Window & { __cubixLastPointerType?: string }).__cubixLastPointerType = 'keyboard';
    onKeyDown?.(event);
  }

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    setHoverVisible(false);
    clearTimer(hoverTimerRef);
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  }

  const describedBy = [buttonProps['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined;
  const hintVisible = longPressVisible || hoverVisible || focusVisible;

  return (
    <button
      {...buttonProps}
      ref={ref}
      className={className}
      aria-describedby={describedBy}
      data-hint-visible={longPressVisible ? 'true' : undefined}
      data-hint-hover-visible={hoverVisible ? 'true' : undefined}
      data-hint-focus-visible={focusVisible ? 'true' : undefined}
      data-hint-placement={hintPlacement}
      onPointerEnter={handlePointerEnter}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
    >
      {children}
      <span id={hintId} className="mobile-crafts-action-hint" role="tooltip" aria-hidden={!hintVisible}>{hint}</span>
    </button>
  );
});
