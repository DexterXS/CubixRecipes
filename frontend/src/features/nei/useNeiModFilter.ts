import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  compareGroupIds,
  entryModId,
  getModDisplayName,
  modSearchText,
  normalizeModId,
  normalizeModSearchText,
  type NeiModEntryLike
} from './neiModUtils';

export type ModSelection =
  | { mode: 'all' }
  | { mode: 'include'; ids: string[] };

export type NeiModOption<T> = {
  id: string;
  displayName: string;
  count: number;
  first: T;
};

export type UseNeiModFilterOptions = {
  serverId?: string | null;
  userKey?: string | null;
};

export type UseNeiModFilterResult<T> = {
  availableMods: NeiModOption<T>[];
  filteredMods: NeiModOption<T>[];
  modFilterQuery: string;
  setModFilterQuery: (query: string) => void;
  selection: ModSelection;
  selectedIds: ReadonlySet<string>;
  selectedCount: number;
  isFilterActive: boolean;
  modFilteredEntries: T[];
  toggleMod: (id: string) => void;
  selectOnly: (id: string) => void;
  selectAll: () => void;
  clearAll: () => void;
  invertSelection: () => void;
  resetFilter: () => void;
};

const STORAGE_PREFIX = 'cubixrecipes:nei-mod-filter:v1';
const STORAGE_SCHEMA_VERSION = 1;

type StoredModFilter = {
  schemaVersion: typeof STORAGE_SCHEMA_VERSION;
  userKey: string;
  serverId: string;
  selection: ModSelection;
};

type ModIndex<T> = {
  availableMods: NeiModOption<T>[];
  modIdByEntry: Map<T, string>;
};

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function normalizeServerId(serverId?: string | null): string {
  return serverId?.trim() || 'default';
}

function normalizeUserKey(userKey?: string | null): string {
  return stableHash(userKey?.trim().toLowerCase() || 'local-user');
}

function storageKey(serverId: string, userKey: string): string {
  return `${STORAGE_PREFIX}:${encodeURIComponent(userKey)}:${encodeURIComponent(serverId)}`;
}

function normalizeSelection(value: unknown): ModSelection {
  if (!value || typeof value !== 'object') return { mode: 'all' };
  const candidate = value as { mode?: unknown; ids?: unknown };
  if (candidate.mode !== 'include') return { mode: 'all' };
  const ids = Array.isArray(candidate.ids)
    ? candidate.ids
      .filter((id): id is string => typeof id === 'string')
      .map((id) => normalizeModId(id))
      .filter(Boolean)
    : [];
  return { mode: 'include', ids: [...new Set(ids)] };
}

function loadSelection(key: string, serverId: string, userKey: string): ModSelection {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { mode: 'all' };
    const parsed = JSON.parse(raw) as Partial<StoredModFilter>;
    if (
      parsed.schemaVersion !== STORAGE_SCHEMA_VERSION
      || parsed.serverId !== serverId
      || parsed.userKey !== userKey
    ) {
      return { mode: 'all' };
    }
    return normalizeSelection(parsed.selection);
  } catch {
    return { mode: 'all' };
  }
}

function persistSelection(key: string, serverId: string, userKey: string, selection: ModSelection): void {
  try {
    const value: StoredModFilter = {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      userKey,
      serverId,
      selection
    };
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Filtering remains usable when browser storage is disabled or full.
  }
}

function uniqueIds(ids: Iterable<string>): string[] {
  return [...new Set([...ids].map((id) => normalizeModId(id)).filter(Boolean))];
}

export function useNeiModFilter<T extends NeiModEntryLike>(
  entries: T[],
  options: UseNeiModFilterOptions = {}
): UseNeiModFilterResult<T> {
  const serverId = normalizeServerId(options.serverId);
  const userKey = normalizeUserKey(options.userKey);
  const currentStorageKey = storageKey(serverId, userKey);
  const [selection, setSelection] = useState<ModSelection>(() => loadSelection(currentStorageKey, serverId, userKey));
  const [hydratedStorageKey, setHydratedStorageKey] = useState(currentStorageKey);
  const [modFilterQuery, setModFilterQuery] = useState('');

  useEffect(() => {
    if (hydratedStorageKey === currentStorageKey) return;
    setSelection(loadSelection(currentStorageKey, serverId, userKey));
    setModFilterQuery('');
    setHydratedStorageKey(currentStorageKey);
  }, [currentStorageKey, hydratedStorageKey, serverId, userKey]);

  const modIndex = useMemo<ModIndex<T>>(() => {
    const byId = new Map<string, NeiModOption<T>>();
    const modIdByEntry = new Map<T, string>();
    entries.forEach((entry) => {
      const id = entryModId(entry);
      modIdByEntry.set(entry, id);
      const current = byId.get(id);
      if (current) {
        current.count += 1;
        return;
      }
      byId.set(id, {
        id,
        displayName: getModDisplayName(id),
        count: 1,
        first: entry
      });
    });

    return {
      availableMods: [...byId.values()].sort((left, right) => compareGroupIds(left.id, right.id)),
      modIdByEntry
    };
  }, [entries]);

  const availableIds = useMemo(() => new Set(modIndex.availableMods.map((mod) => mod.id)), [modIndex.availableMods]);
  const selectedIds = useMemo<ReadonlySet<string>>(() => (
    selection.mode === 'all' ? availableIds : new Set(selection.ids)
  ), [availableIds, selection]);
  const selectedCount = useMemo(
    () => modIndex.availableMods.reduce((count, mod) => count + (selectedIds.has(mod.id) ? 1 : 0), 0),
    [modIndex.availableMods, selectedIds]
  );
  const isFilterActive = selection.mode === 'include';

  const filteredMods = useMemo(() => {
    const normalizedQuery = normalizeModSearchText(modFilterQuery.trim());
    if (!normalizedQuery) return modIndex.availableMods;
    return modIndex.availableMods.filter((mod) => modSearchText(mod.id, mod.displayName).includes(normalizedQuery));
  }, [modFilterQuery, modIndex.availableMods]);

  const modFilteredEntries = useMemo(() => {
    if (selection.mode === 'all') return entries;
    return entries.filter((entry) => selectedIds.has(modIndex.modIdByEntry.get(entry) ?? entryModId(entry)));
  }, [entries, modIndex.modIdByEntry, selectedIds, selection.mode]);

  useEffect(() => {
    if (hydratedStorageKey !== currentStorageKey || entries.length === 0) return;
    persistSelection(currentStorageKey, serverId, userKey, selection);
  }, [currentStorageKey, entries.length, hydratedStorageKey, selection, serverId, userKey]);

  const toggleMod = useCallback((id: string) => {
    const normalizedId = normalizeModId(id);
    if (!availableIds.has(normalizedId)) return;
    setSelection((current) => {
      if (current.mode === 'all') {
        return { mode: 'include', ids: modIndex.availableMods.map((mod) => mod.id).filter((modId) => modId !== normalizedId) };
      }
      const next = new Set(current.ids);
      if (next.has(normalizedId)) next.delete(normalizedId);
      else next.add(normalizedId);
      return { mode: 'include', ids: uniqueIds(next) };
    });
  }, [availableIds, modIndex.availableMods]);

  const selectOnly = useCallback((id: string) => {
    const normalizedId = normalizeModId(id);
    if (!availableIds.has(normalizedId)) return;
    setSelection({ mode: 'include', ids: [normalizedId] });
  }, [availableIds]);

  const selectAll = useCallback(() => {
    const targetIds = filteredMods.map((mod) => mod.id);
    if (!modFilterQuery.trim()) {
      setSelection({ mode: 'all' });
      return;
    }
    if (!targetIds.length) return;
    setSelection((current) => current.mode === 'all'
      ? current
      : { mode: 'include', ids: uniqueIds([...current.ids, ...targetIds]) });
  }, [filteredMods, modFilterQuery]);

  const clearAll = useCallback(() => {
    const targetIds = new Set(filteredMods.map((mod) => mod.id));
    if (!modFilterQuery.trim()) {
      setSelection({ mode: 'include', ids: [] });
      return;
    }
    setSelection((current) => {
      if (current.mode === 'all') {
        return { mode: 'include', ids: modIndex.availableMods.map((mod) => mod.id).filter((id) => !targetIds.has(id)) };
      }
      return { mode: 'include', ids: current.ids.filter((id) => !targetIds.has(id)) };
    });
  }, [filteredMods, modFilterQuery, modIndex.availableMods]);

  const invertSelection = useCallback(() => {
    const targetIds = new Set(filteredMods.map((mod) => mod.id));
    setSelection((current) => {
      if (current.mode === 'all') {
        return { mode: 'include', ids: modIndex.availableMods.map((mod) => mod.id).filter((id) => !targetIds.has(id)) };
      }
      const next = new Set(current.ids);
      targetIds.forEach((id) => {
        if (next.has(id)) next.delete(id);
        else next.add(id);
      });
      return { mode: 'include', ids: uniqueIds(next) };
    });
  }, [filteredMods, modIndex.availableMods]);

  const resetFilter = useCallback(() => {
    setSelection({ mode: 'all' });
    setModFilterQuery('');
  }, []);

  return {
    availableMods: modIndex.availableMods,
    filteredMods,
    modFilterQuery,
    setModFilterQuery,
    selection,
    selectedIds,
    selectedCount,
    isFilterActive,
    modFilteredEntries,
    toggleMod,
    selectOnly,
    selectAll,
    clearAll,
    invertSelection,
    resetFilter
  };
}
