import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const TOOLTIP_GAP = 10;
const VIEWPORT_GUTTER = 8;
const MOUSE_HOVER_DELAY_MS = 240;
const PEN_HOVER_DELAY_MS = 300;

export interface TooltipAnchorRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TooltipSize {
  width: number;
  height: number;
}

export interface TooltipViewport {
  width: number;
  height: number;
}

export interface TooltipPosition {
  left: number;
  top: number;
}

export function calculateItemTooltipPosition(
  anchor: TooltipAnchorRect,
  tooltip: TooltipSize,
  viewport: TooltipViewport
): TooltipPosition {
  const rightSpace = viewport.width - anchor.right;
  const leftSpace = anchor.left;
  const fitsRight = rightSpace >= tooltip.width + TOOLTIP_GAP;
  const fitsLeft = leftSpace >= tooltip.width + TOOLTIP_GAP;
  const placeRight = fitsRight || !fitsLeft;
  const preferredLeft = placeRight
    ? anchor.right + TOOLTIP_GAP
    : anchor.left - tooltip.width - TOOLTIP_GAP;
  const maxLeft = Math.max(VIEWPORT_GUTTER, viewport.width - tooltip.width - VIEWPORT_GUTTER);
  const left = Math.min(Math.max(preferredLeft, VIEWPORT_GUTTER), maxLeft);
  const preferredTop = anchor.top + (anchor.height - tooltip.height) / 2;
  const maxTop = Math.max(VIEWPORT_GUTTER, viewport.height - tooltip.height - VIEWPORT_GUTTER);
  const top = Math.min(Math.max(preferredTop, VIEWPORT_GUTTER), maxTop);
  return { left, top };
}

interface HoveredItem {
  element: HTMLElement;
  raw: string;
}

interface ItemTooltipLayerProps {
  renderTooltip: (raw: string) => ReactNode;
}

function itemElementFromTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) {
    return null;
  }
  const element = target.closest<HTMLElement>('[data-item-raw]');
  if (!element || element.dataset.itemTooltipDisabled === 'true') {
    return null;
  }
  return element.dataset.itemRaw?.trim() ? element : null;
}

function anchorRectFromElement(element: HTMLElement): TooltipAnchorRect {
  const rect = element.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height
  };
}

export function ItemTooltipLayer({ renderTooltip }: ItemTooltipLayerProps) {
  const [hoveredItem, setHoveredItem] = useState<HoveredItem | null>(null);
  const [position, setPosition] = useState<TooltipPosition | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const lastPointerTypeRef = useRef<string | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
    const clearHovered = () => {
      clearTimer();
      setHoveredItem(null);
    };
    const setHoveredFromTarget = (target: EventTarget | null, pointerType?: string) => {
      const element = itemElementFromTarget(target);
      if (!element) return;
      const raw = element.dataset.itemRaw?.trim();
      if (!raw) return;
      const delay = pointerType === 'pen' ? PEN_HOVER_DELAY_MS : MOUSE_HOVER_DELAY_MS;
      clearTimer();
      hoverTimerRef.current = window.setTimeout(() => {
        hoverTimerRef.current = null;
        setHoveredItem((current) => current?.element === element && current.raw === raw ? current : { element, raw });
      }, delay);
    };
    const handlePointerOver = (event: PointerEvent) => {
      const pointerType = event.pointerType || 'mouse';
      lastPointerTypeRef.current = pointerType;
      const buttons = Number.isFinite(event.buttons) ? event.buttons : 0;
      const pressure = Number.isFinite(event.pressure) ? event.pressure : 0;
      if ((pointerType !== 'mouse' && pointerType !== 'pen') || buttons !== 0 || pressure > 0.5) {
        clearHovered();
        return;
      }
      setHoveredFromTarget(event.target, pointerType);
    };
    const handlePointerOut = (event: PointerEvent) => {
      const element = itemElementFromTarget(event.target);
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) return;
      clearHovered();
    };
    const handlePointerDown = () => clearHovered();
    const handleFocusIn = (event: FocusEvent) => {
      if (lastPointerTypeRef.current && lastPointerTypeRef.current !== 'keyboard') {
        clearHovered();
        return;
      }
      const element = itemElementFromTarget(event.target);
      if (!element) return;
      const raw = element.dataset.itemRaw?.trim();
      if (raw) {
        clearTimer();
        setHoveredItem({ element, raw });
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      const element = itemElementFromTarget(event.target);
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) return;
      clearHovered();
    };

    document.addEventListener('pointerover', handlePointerOver, true);
    document.addEventListener('pointerout', handlePointerOut, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    const clearOnMobileSurfaceChange = () => clearHovered();
    window.addEventListener('cubixrecipes:mobile-surface-change', clearOnMobileSurfaceChange);
    window.addEventListener('scroll', clearOnMobileSurfaceChange, true);
    return () => {
      clearTimer();
      document.removeEventListener('pointerover', handlePointerOver, true);
      document.removeEventListener('pointerout', handlePointerOut, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('cubixrecipes:mobile-surface-change', clearOnMobileSurfaceChange);
      window.removeEventListener('scroll', clearOnMobileSurfaceChange, true);
    };
  }, []);

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    if (!hoveredItem || !tooltip) {
      setPosition(null);
      return;
    }

    const updatePosition = () => {
      if (!hoveredItem.element.isConnected) {
        setHoveredItem(null);
        return;
      }
      const nextPosition = calculateItemTooltipPosition(
        anchorRectFromElement(hoveredItem.element),
        { width: tooltip.offsetWidth, height: tooltip.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight }
      );
      setPosition((current) => (
        current?.left === nextPosition.left && current.top === nextPosition.top
          ? current
          : nextPosition
      ));
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [hoveredItem, renderTooltip]);

  if (!hoveredItem || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      ref={tooltipRef}
      className="item-tooltip-layer"
      style={{
        left: position ? `${position.left}px` : '0px',
        top: position ? `${position.top}px` : '0px',
        visibility: position ? 'visible' : 'hidden'
      }}
      aria-hidden="true"
    >
      {renderTooltip(hoveredItem.raw)}
    </div>,
    document.body
  );
}
