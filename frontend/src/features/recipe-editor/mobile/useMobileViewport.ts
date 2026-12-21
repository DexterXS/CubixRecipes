import { useEffect, useState } from 'react';

const MOBILE_MEDIA_QUERY = '(max-width: 1024px), (pointer: coarse)';

export interface MobileViewportState {
  isMobile: boolean;
  height: number | null;
}

function readViewportState(): MobileViewportState {
  if (typeof window === 'undefined') {
    return { isMobile: false, height: null };
  }

  // The media query is authoritative in browsers. Keep a conservative width
  // fallback for embedded/test environments that do not expose matchMedia.
  let isMobile = window.innerWidth <= 760;
  try {
    isMobile = window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  } catch {
    // Older embedded browsers may not expose matchMedia.
  }

  const visualHeight = window.visualViewport?.height;
  return {
    isMobile,
    height: Number.isFinite(visualHeight) && visualHeight > 0
      ? visualHeight
      : (window.innerHeight > 0 ? window.innerHeight : null)
  };
}

export function useMobileViewport(): MobileViewportState {
  const [state, setState] = useState<MobileViewportState>(readViewportState);

  useEffect(() => {
    const update = () => setState(readViewportState());
    const media = typeof window.matchMedia === 'function'
      ? window.matchMedia(MOBILE_MEDIA_QUERY)
      : null;
    const visualViewport = window.visualViewport;

    window.addEventListener('resize', update);
    visualViewport?.addEventListener('resize', update);
    visualViewport?.addEventListener('scroll', update);
    if (media) {
      if (typeof media.addEventListener === 'function') {
        media.addEventListener('change', update);
      } else {
        media.addListener(update);
      }
    }

    update();
    return () => {
      window.removeEventListener('resize', update);
      visualViewport?.removeEventListener('resize', update);
      visualViewport?.removeEventListener('scroll', update);
      if (media) {
        if (typeof media.removeEventListener === 'function') {
          media.removeEventListener('change', update);
        } else {
          media.removeListener(update);
        }
      }
    };
  }, []);

  return state;
}
