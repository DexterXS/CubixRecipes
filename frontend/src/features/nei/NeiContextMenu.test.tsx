import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import NeiContextMenu, { type NeiMenuAction } from './NeiContextMenu';

const viewport = (width: number, height: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};
const makeActions = (onPrice = vi.fn()): NeiMenuAction[] => [
  { id: 'recipe', label: 'Рецепты', icon: '📜', onSelect: vi.fn() },
  { id: 'favorite', label: 'Избранное', icon: '⭐', checked: true, onSelect: vi.fn() },
  { id: 'price', label: 'Цена', icon: '💰', separatorBefore: true, children: [
    { id: 'edit', label: 'Установить минимум', icon: '✏️', onSelect: onPrice },
    { id: 'ore', label: 'OreDict', children: [
      { id: 'ore-copper', label: 'oreCopper', onSelect: vi.fn() }
    ] }
  ] },
  { id: 'custom', label: 'Свой предмет', icon: '🧩', children: [
    { id: 'local', label: 'Локальный', onSelect: vi.fn() },
    { id: 'global', label: 'Глобальный', disabled: true, onSelect: vi.fn() }
  ] }
];
const setup = (overrides: Partial<Parameters<typeof NeiContextMenu>[0]> = {}) => {
  const close = vi.fn();
  const selectPrice = vi.fn();
  const result = render(<NeiContextMenu x={40} y={50} raw="IC2:item" title="Медь" status="В задании: да" actions={makeActions(selectPrice)} onClose={close} {...overrides} />);
  return { ...result, close, selectPrice };
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  viewport(1024, 768);
});

describe('NEI compact context menu', () => {
  test('desktop hover opens an adjacent submenu and nested branches preserve outside-click ancestry', () => {
    viewport(1024, 768);
    const { container, close, selectPrice } = setup({ mobile: false });
    expect(screen.getByText('В задании: да')).toBeTruthy();
    expect(screen.getByRole('menuitemcheckbox', { name: 'Избранное' }).getAttribute('aria-checked')).toBe('true');
    const price = screen.getByRole('menuitem', { name: 'Цена' });
    fireEvent.mouseEnter(price);
    const flyout = screen.getByRole('menu', { name: 'Цена' });
    expect(flyout.getAttribute('data-side')).toBe('right');
    expect(flyout.closest('.nei-context-menu')).toBe(container.querySelector('.nei-context-menu'));
    fireEvent.mouseEnter(within(flyout).getByRole('menuitem', { name: 'OreDict' }));
    expect(screen.getByRole('menu', { name: 'OreDict' })).toBeTruthy();
    fireEvent.click(within(flyout).getByRole('menuitem', { name: 'Установить минимум' }));
    expect(selectPrice).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('fits within the viewport and flips the flyout on the right edge', () => {
    viewport(900, 600);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function(this: HTMLElement) {
      const isPanel = this.classList.contains('nei-menu-panel');
      const left = parseFloat(this.style.left || '0'), top = parseFloat(this.style.top || '0');
      return { x: left, y: top, left, top, right: left + 248, bottom: top + (isPanel ? 220 : 31), width: 248, height: isPanel ? 220 : 31, toJSON: () => ({}) };
    });
    setup({ mobile: false, x: 890, y: 590 });
    const main = screen.getByRole('menu', { name: 'Медь' });
    expect(main.style.left).toBe('644px');
    expect(main.style.top).toBe('372px');
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Цена' }));
    const flyout = screen.getByRole('menu', { name: 'Цена' });
    expect(flyout.getAttribute('data-side')).toBe('left');
    expect(flyout.style.left).toBe('394px');
    expect(parseFloat(flyout.style.top)).toBeLessThanOrEqual(372);
  });

  test('mobile tap navigates through nested views and back without closing prematurely', () => {
    viewport(390, 844);
    const { close } = setup();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Цена' }));
    expect(screen.queryByRole('menu', { name: 'Медь' })).toBeNull();
    expect(screen.getByRole('menu', { name: 'Цена' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'OreDict' }));
    expect(screen.getByRole('menuitem', { name: 'oreCopper' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'OreDict' }));
    expect(screen.getByRole('menu', { name: 'Цена' })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Цена' }));
    expect(screen.getByRole('menu', { name: 'Медь' })).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
  });


  test('outside mouse clicks close the root while submenu clicks stay inside', () => {
    viewport(1024, 768);
    function Harness() {
      const [opened, setOpened] = useState(true);
      return <div onMouseDown={(event) => {
        if (!(event.target as Element).closest('.nei-context-menu')) setOpened(false);
      }}>
        <button type="button">Снаружи</button>
        {opened && <NeiContextMenu x={40} y={50} raw="IC2:item" actions={makeActions()} onClose={() => setOpened(false)} mobile={false} />}
      </div>;
    }
    render(<Harness />);
    fireEvent.mouseEnter(screen.getByRole('menuitem', { name: 'Свой предмет' }));
    const disabled = screen.getByRole('menuitem', {name:'Глобальный'}) as HTMLButtonElement;
    expect(disabled.disabled).toBe(true);
    fireEvent.mouseDown(disabled);
    expect(screen.getByRole('menu', { name: 'Свой предмет' })).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Снаружи' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('keyboard opens groups, returns focus from flyouts and escapes', () => {
    viewport(1024, 768);
    const { close } = setup({ mobile: false });
    const favorite = screen.getByRole('menuitemcheckbox', { name: 'Избранное' });
    fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Рецепты' }), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(favorite);
    fireEvent.keyDown(favorite, { key: 'ArrowDown' });
    const price = screen.getByRole('menuitem', { name: 'Цена' });
    expect(document.activeElement).toBe(price);
    fireEvent.keyDown(price, { key: 'ArrowRight' });
    const edit = screen.getByRole('menuitem', { name: 'Установить минимум' });
    expect(document.activeElement).toBe(edit);
    fireEvent.keyDown(edit, { key: 'ArrowLeft' });
    expect(screen.queryByRole('menu', { name: 'Цена' })).toBeNull();
    expect(document.activeElement).toBe(price);
    fireEvent.keyDown(price, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
  });
});
