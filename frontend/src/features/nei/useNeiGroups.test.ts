import { act, renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { useNeiGroups } from './useNeiGroups';

type Entry = { key: string; label: string };

const entries: Entry[] = [
  { key: 'create:gear', label: 'Gear' },
  { key: 'minecraft:stone', label: 'Stone' },
  { key: 'ae2:cell', label: 'Cell' },
  { key: 'minecraft:dirt', label: 'Dirt' },
  { key: 'create:shaft', label: 'Shaft' },
  { key: 'create:cog', label: 'Cog' }
];

describe('useNeiGroups', () => {
  test('sorts minecraft first and keeps every group collapsed initially', () => {
    const { result } = renderHook(() => useNeiGroups(entries, '', 2, 'server-a'));

    expect(result.current.groups.map((group) => group.id)).toEqual(['minecraft', 'ae2', 'create']);
    expect(result.current.groups.map((group) => group.count)).toEqual([2, 1, 3]);
    expect(result.current.groups.every((group) => !group.expanded && group.items.length === 0)).toBe(true);
    expect(result.current.groups.find((group) => group.id === 'minecraft')?.first.key).toBe('minecraft:stone');
  });

  test('toggles groups independently and clamps each page separately', () => {
    const { result } = renderHook(() => useNeiGroups(entries, '', 2, 'server-a'));

    act(() => {
      result.current.toggle('create');
      result.current.toggle('minecraft');
    });

    let create = result.current.groups.find((group) => group.id === 'create');
    let minecraft = result.current.groups.find((group) => group.id === 'minecraft');
    expect(create?.expanded).toBe(true);
    expect(create?.items.map((entry) => entry.label)).toEqual(['Gear', 'Shaft']);
    expect(minecraft?.expanded).toBe(true);
    expect(minecraft?.items.map((entry) => entry.label)).toEqual(['Stone', 'Dirt']);

    act(() => result.current.changePage('create', 1));
    create = result.current.groups.find((group) => group.id === 'create');
    minecraft = result.current.groups.find((group) => group.id === 'minecraft');
    expect(create?.page).toBe(1);
    expect(create?.items.map((entry) => entry.label)).toEqual(['Cog']);
    expect(minecraft?.page).toBe(0);

    act(() => result.current.changePage('create', 20));
    expect(result.current.groups.find((group) => group.id === 'create')?.page).toBe(1);
    act(() => result.current.changePage('create', -20));
    expect(result.current.groups.find((group) => group.id === 'create')?.page).toBe(0);

    act(() => result.current.collapseAll());
    expect(result.current.groups.every((group) => !group.expanded && group.items.length === 0)).toBe(true);
  });

  test('hides groups for a non-empty trimmed query and resets after clearing it', () => {
    const { result, rerender } = renderHook(
      ({ query, serverId }: { query: string; serverId: string }) => useNeiGroups(entries, query, 2, serverId),
      { initialProps: { query: '', serverId: 'server-a' } }
    );

    act(() => result.current.toggle('create'));
    act(() => rerender({ query: '   stone  ', serverId: 'server-a' }));
    expect(result.current.groups).toEqual([]);

    act(() => rerender({ query: '', serverId: 'server-a' }));
    expect(result.current.groups.every((group) => !group.expanded && group.page === 0)).toBe(true);

    act(() => result.current.toggle('create'));
    act(() => rerender({ query: '', serverId: 'server-b' }));
    expect(result.current.groups.every((group) => !group.expanded && group.page === 0)).toBe(true);
  });

  test('clamps a retained page when entries in a group shrink', () => {
    const { result, rerender } = renderHook(
      ({ list }: { list: Entry[] }) => useNeiGroups(list, '', 1, 'server-a'),
      { initialProps: { list: entries } }
    );

    act(() => {
      result.current.toggle('create');
      result.current.changePage('create', 2);
    });
    expect(result.current.groups.find((group) => group.id === 'create')?.page).toBe(2);

    act(() => rerender({ list: entries.filter((entry) => entry.key !== 'create:shaft' && entry.key !== 'create:cog') }));
    const create = result.current.groups.find((group) => group.id === 'create');
    expect(create?.pageCount).toBe(1);
    expect(create?.page).toBe(0);
    expect(create?.items).toHaveLength(1);
  });
});
