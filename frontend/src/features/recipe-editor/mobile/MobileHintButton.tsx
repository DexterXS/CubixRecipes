import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type PointerEvent as ReactPointerEvent } from 'react';

const LONG_PRESS_DELAY_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;
const HINT_VISIBLE_MS = 1800;

type MobileHintButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  hint: string;
  hintPlacement?: 'above' | 'below';
};

/**
 * A normal button with a keyboard/hover tooltip and a short touch-hold hint.
 * The hint is kept inside the button so it cannot change layout or steal input.
 */
export const MobileHintButton = forwardRef<HTMLButtonElement, MobileHintButtonProps>(function MobileHintButton({ hint, hintPlacement = 'above', children, className, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onPointerLeave, onBlur, onClick, ...buttonProps }, ref) {
  const hintId = useId();
  const [hintVisible, setHintVisible] = useState(false);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const pointerRef = useRef<{ id: number; x: number; y: number; longPressed: boolean } | null>(null);
  const suppressClickRef = useRef(false);

  function clearTimers() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }

  function hideHint() {
    clearTimers();
    suppressClickRef.current = false;
    setHintVisible(false);
  }

  function showTouchHint() {
    setHintVisible(true);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      suppressClickRef.current = false;
      setHintVisible(false);
    }, HINT_VISIBLE_MS);
  }

  useEffect(() => () => clearTimers(), []);

  function handlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, longPressed: false };
    if (event.pointerType === 'touch' || event.pointerType === 'pen') {
      clearTimers();
      timerRef.current = window.setTimeout(() => {
        const pointer = pointerRef.current;
        if (!pointer || pointer.id !== event.pointerId) return;
        pointer.longPressed = true;
        suppressClickRef.current = true;
        showTouchHint();
      }, LONG_PRESS_DELAY_MS);
    }
    onPointerDown?.(event);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const pointer = pointerRef.current;
    if (pointer && pointer.id === event.pointerId && !pointer.longPressed
      && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > LONG_PRESS_MOVE_TOLERANCE_PX) {
      clearTimers();
    }
    onPointerMove?.(event);
  }

  function finishPointer(event: ReactPointerEvent<HTMLButtonElement>) {
    const pointer = pointerRef.current;
    if (pointer?.id === event.pointerId) {
      if (!pointer.longPressed) clearTimers();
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
    if (pointerRef.current?.id === event.pointerId && !pointerRef.current.longPressed) clearTimers();
    onPointerLeave?.(event);
  }

  function handleBlur(event: React.FocusEvent<HTMLButtonElement>) {
    hideHint();
    onBlur?.(event);
  }

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  }

  const describedBy = [buttonProps['aria-describedby'], hintId].filter(Boolean).join(' ') || undefined;

  return (
    <button
      {...buttonProps}
      ref={ref}
      className={className}
      aria-describedby={describedBy}
      data-hint-visible={hintVisible ? 'true' : undefined}
      data-hint-placement={hintPlacement}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onBlur={handleBlur}
      onClick={handleClick}
    >
      {children}
      <span id={hintId} className="mobile-crafts-action-hint" role="tooltip" aria-hidden={!hintVisible}>{hint}</span>
    </button>
  );
});
