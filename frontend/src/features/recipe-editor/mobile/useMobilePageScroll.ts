import { useLayoutEffect, useRef, type UIEvent } from 'react';
import type { MobileCraftsTab } from './MobileCraftsNavigation';

/** Keep each mounted pane's scroll offsets across display:none and nested
 * draft-detail transitions, including browsers that reset a hidden scroller.
 * Track only elements that actually scroll, not every catalogue cell. */
export function useMobilePageScroll(activeTab: MobileCraftsTab, showDraftTemplates: boolean) {
  const offsets = useRef(new Map<HTMLElement, { top: number; left: number }>());

  function rememberScroll(event: UIEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.closest('[hidden]')) return;
    if (!target.closest('[data-crafts-page]')) return;
    offsets.current.set(target, { top: target.scrollTop, left: target.scrollLeft });
  }

  useLayoutEffect(() => {
    for (const [element, offset] of offsets.current) {
      if (!element.isConnected) {
        offsets.current.delete(element);
      } else if (!element.closest('[hidden]') && element.closest('[data-crafts-page]')?.getAttribute('data-crafts-page') === activeTab) {
        element.scrollTop = offset.top;
        element.scrollLeft = offset.left;
      }
    }
  }, [activeTab, showDraftTemplates]);

  return rememberScroll;
}
