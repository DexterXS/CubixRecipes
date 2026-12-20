import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import type { NeiFavoritesProfile } from '../../types';
import { NeiFavoritesPanel } from './NeiFavoritesPanel';

function profile(activeTabId: string): NeiFavoritesProfile {
  return {
    activeTabId,
    favoriteHotkey: 'A',
    hiddenPatterns: [],
    tabs: [
      { id: 'one', name: 'Первое', iconRaw: null, items: [{ raw: '<minecraft:stone>', addedAt: 1 }] },
      { id: 'two', name: 'Второе', iconRaw: null, items: [{ raw: '<minecraft:dirt>', addedAt: 2 }] }
    ]
  };
}

function panelProps(current: NeiFavoritesProfile, onSelectTab = vi.fn()) {
  return {
    profile: current,
    activeTab: current.tabs.find((tab) => tab.id === current.activeTabId)!,
    status: '',
    hiddenPatternsDraft: '',
    newTabName: '',
    renderFavoriteItem: (raw: string) => <span key={raw} data-testid={`favorite-${raw}`}>{raw}</span>,
    onSelectTab,
    onRenameActiveTab: vi.fn(),
    onNewTabNameChange: vi.fn(),
    onAddTab: vi.fn(),
    onDeleteActiveTab: vi.fn(),
    onFavoriteHotkeyChange: vi.fn(),
    onHiddenPatternsChange: vi.fn()
  };
}

test('syncs the visible tab when the active profile changes externally', () => {
  const initial = profile('one');
  const { rerender } = render(<NeiFavoritesPanel {...panelProps(initial)} />);

  fireEvent.click(screen.getByRole('tab', { name: 'Первое' }));
  const next = profile('two');
  rerender(<NeiFavoritesPanel {...panelProps(next)} />);

  expect(screen.getByTestId('favorite-<minecraft:dirt>')).toBeTruthy();
  expect(screen.queryByTestId('favorite-<minecraft:stone>')).toBeNull();
});
