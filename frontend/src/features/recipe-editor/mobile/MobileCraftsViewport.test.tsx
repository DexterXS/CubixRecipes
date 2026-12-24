import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CraftsWorkspace } from '../CraftsWorkspace';

const matchMediaOriginal = window.matchMedia;
const widthOriginal = window.innerWidth;
const heightOriginal = window.innerHeight;
const viewportOriginal = window.visualViewport;

afterEach(() => {
  cleanup();
  Object.defineProperties(window, {
    matchMedia: { configurable: true, value: matchMediaOriginal },
    innerWidth: { configurable: true, value: widthOriginal },
    innerHeight: { configurable: true, value: heightOriginal },
    visualViewport: { configurable: true, value: viewportOriginal }
  });
});

test.each([
  [320, 568, true, true], [360, 640, true, true], [360, 800, true, true],
  [390, 844, true, true], [412, 915, true, true], [800, 360, true, true],
  [915, 412, true, true], [1200, 800, true, true],
  [1366, 768, false, false], [1920, 1080, false, false],
])('selects the proper workspace at %i×%i (coarse %s)', (width, height, coarse, mobile) => {
  Object.defineProperties(window, {
    innerWidth: { configurable: true, value: width },
    innerHeight: { configurable: true, value: height },
    visualViewport: { configurable: true, value: { height, addEventListener: vi.fn(), removeEventListener: vi.fn() } },
    matchMedia: { configurable: true, value: (query: string) => ({
      matches: query === '(max-width: 1024px), (pointer: coarse)' && (width <= 1024 || coarse),
      addEventListener: vi.fn(), removeEventListener: vi.fn()
    }) }
  });
  const result = render(<CraftsWorkspace recipeBuilder={<div>Editor</div>} recipeFiles={<div>Files</div>}
    neiPanel={<div>Catalog</div>} favoritesPanel={<div>Favorites</div>} draftItemsPanel={<div>Drafts</div>} />);
  const workspace = result.container.querySelector<HTMLElement>('.mobile-crafts-workspace');
  if (mobile) {
    expect(workspace?.style.getPropertyValue('--mobile-crafts-available-height')).toBe(`${height - 52}px`);
    for (const label of ['NEI', 'Избранное', 'Черновики', 'Ещё', 'Крафт']) {
      const button = screen.getByRole('button', { name: label });
      fireEvent.click(button);
      expect(workspace?.querySelectorAll('[data-crafts-page]:not([hidden])')).toHaveLength(1);
      expect(workspace?.querySelector('[data-crafts-page]:not([hidden])')?.id).toBe(button.getAttribute('aria-controls'));
    }
  } else {
    expect(workspace).toBeNull();
    expect(result.container.querySelector('.workspace-layout-crafts')).not.toBeNull();
    expect(result.container.querySelectorAll('.crafts-side-column')).toHaveLength(2);
  }
});
