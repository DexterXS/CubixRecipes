import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test } from 'vitest';
import { useNeiModFilter } from './useNeiModFilter';

type Entry = {
  key: string;
  displayRu: string;
  displayEn: string;
};

const entries: Entry[] = [
  { key: 'create:gear', displayRu: 'Шестерня', displayEn: 'Gear' },
  { key: 'minecraft:stone', displayRu: 'Камень', displayEn: 'Stone' },
  { key: 'appliedenergistics2:cell', displayRu: 'Ячейка', displayEn: 'Cell' },
  { key: 'minecraft:dirt', displayRu: 'Земля', displayEn: 'Dirt' },
  { key: 'create:shaft', displayRu: 'Вал', displayEn: 'Shaft' }
];

describe('useNeiModFilter', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('indexes the complete catalog once and keeps all mode as the original entry list', () => {
    const { result } = renderHook(() => useNeiModFilter(entries, { serverId: 'server-a', userKey: 'user-a' }));

    expect(result.current.availableMods.map((mod) => mod.id)).toEqual(['minecraft', 'appliedenergistics2', 'create']);
    expect(result.current.availableMods.map((mod) => mod.count)).toEqual([2, 1, 2]);
    expect(result.current.selection).toEqual({ mode: 'all' });
    expect(result.current.modFilteredEntries).toBe(entries);
  });

  test('toggles, selects only one mod, and keeps the full option list available', () => {
    const { result } = renderHook(() => useNeiModFilter(entries, { serverId: 'server-a', userKey: 'user-a' }));

    act(() => result.current.toggleMod('minecraft'));
    expect(result.current.modFilteredEntries.map((entry) => entry.key)).toEqual([
      'create:gear',
      'appliedenergistics2:cell',
      'create:shaft'
    ]);
    expect(result.current.availableMods.map((mod) => mod.id)).toContain('minecraft');

    act(() => result.current.selectOnly('appliedenergistics2'));
    expect(result.current.modFilteredEntries.map((entry) => entry.key)).toEqual(['appliedenergistics2:cell']);

    act(() => result.current.toggleMod('minecraft'));
    expect(result.current.modFilteredEntries.map((entry) => entry.key)).toEqual([
      'minecraft:stone',
      'appliedenergistics2:cell',
      'minecraft:dirt'
    ]);
  });

  test('limits bulk actions to the internal search result', () => {
    const { result } = renderHook(() => useNeiModFilter(entries, { serverId: 'server-a', userKey: 'user-a' }));

    act(() => result.current.setModFilterQuery('Applied Energistics'));
    act(() => result.current.clearAll());
    expect(result.current.selectedCount).toBe(2);
    expect(result.current.modFilteredEntries.map((entry) => entry.key)).not.toContain('appliedenergistics2:cell');
    expect(result.current.modFilteredEntries).toHaveLength(4);

    act(() => result.current.invertSelection());
    expect(result.current.modFilteredEntries.map((entry) => entry.key)).toContain('appliedenergistics2:cell');
    expect(result.current.modFilteredEntries).toHaveLength(5);

    act(() => result.current.resetFilter());
    expect(result.current.selection).toEqual({ mode: 'all' });
    expect(result.current.modFilterQuery).toBe('');
    expect(result.current.modFilteredEntries).toBe(entries);
  });

  test('persists selections by user and server, while malformed data falls back to all', () => {
    const first = renderHook(() => useNeiModFilter(entries, { serverId: 'hitech', userKey: 'user-a' }));
    act(() => first.result.current.selectOnly('create'));
    first.unmount();

    const sameServer = renderHook(() => useNeiModFilter(entries, { serverId: 'hitech', userKey: 'user-a' }));
    expect(sameServer.result.current.selection).toEqual({ mode: 'include', ids: ['create'] });
    sameServer.unmount();

    const storedKey = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index))
      .find((key): key is string => typeof key === 'string' && key.startsWith('cubixrecipes:nei-mod-filter:v1:'));
    expect(storedKey).toBeTruthy();
    window.localStorage.setItem(storedKey as string, '{not-json');
    const corrupted = renderHook(() => useNeiModFilter(entries, { serverId: 'hitech', userKey: 'user-a' }));
    expect(corrupted.result.current.selection).toEqual({ mode: 'all' });
    corrupted.unmount();

    const otherServer = renderHook(() => useNeiModFilter(entries, { serverId: 'magic', userKey: 'user-a' }));
    expect(otherServer.result.current.selection).toEqual({ mode: 'all' });
    otherServer.unmount();

    const otherUser = renderHook(() => useNeiModFilter(entries, { serverId: 'hitech', userKey: 'user-b' }));
    expect(otherUser.result.current.selection).toEqual({ mode: 'all' });
    otherUser.unmount();
  });

  test('does not replace a saved include selection while the catalog is temporarily empty', () => {
    const populated = renderHook(() => useNeiModFilter(entries, { serverId: 'server-a', userKey: 'user-a' }));
    act(() => populated.result.current.selectOnly('create'));
    populated.unmount();

    const empty = renderHook(() => useNeiModFilter([], { serverId: 'server-a', userKey: 'user-a' }));
    expect(empty.result.current.selection).toEqual({ mode: 'include', ids: ['create'] });
    empty.unmount();

    const restored = renderHook(() => useNeiModFilter(entries, { serverId: 'server-a', userKey: 'user-a' }));
    expect(restored.result.current.selection).toEqual({ mode: 'include', ids: ['create'] });
  });

  test('hydrates mounted server changes without copying the previous server selection', async () => {
    const { result, rerender } = renderHook(
      ({ serverId }: { serverId: string }) => useNeiModFilter(entries, { serverId, userKey: 'user-a' }),
      { initialProps: { serverId: 'hitech' } }
    );

    act(() => result.current.selectOnly('create'));
    rerender({ serverId: 'magic' });
    await waitFor(() => expect(result.current.selection).toEqual({ mode: 'all' }));

    act(() => result.current.selectOnly('minecraft'));
    rerender({ serverId: 'hitech' });
    await waitFor(() => expect(result.current.selection).toEqual({ mode: 'include', ids: ['create'] }));
  });
});
