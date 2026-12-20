import { useCallback, useEffect, useMemo, useState } from 'react';

export type NeiGroup<T> = {
  id: string;
  count: number;
  first: T;
  expanded: boolean;
  page: number;
  pageCount: number;
  items: T[];
};

type GroupBucket<T> = {
  id: string;
  entries: T[];
};

function normalizeModId(key: string): string {
  const value = key.trim().toLowerCase().replace(/^<+/, '').split('>', 1)[0].trim();
  return value.split(':', 1)[0] || 'unknown';
}

function compareGroupIds(left: string, right: string): number {
  if (left === right) return 0;
  if (left === 'minecraft') return -1;
  if (right === 'minecraft') return 1;
  return left < right ? -1 : 1;
}

function normalizePageSize(pageSize: number): number {
  if (!Number.isFinite(pageSize)) return 1;
  return Math.max(1, Math.floor(pageSize));
}

function clampPage(page: number, pageCount: number): number {
  return Math.max(0, Math.min(page, Math.max(1, pageCount) - 1));
}

export function useNeiGroups<T extends { key: string }>(
  entries: T[],
  query: string,
  pageSize: number,
  serverId?: string | null
): {
  groups: Array<NeiGroup<T>>;
  toggle: (id: string) => void;
  changePage: (id: string, delta: number) => void;
  collapseAll: () => void;
} {
  const normalizedQuery = query.trim();
  const normalizedPageSize = normalizePageSize(pageSize);
  const serverKey = serverId ?? '';
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [pages, setPages] = useState<Map<string, number>>(() => new Map());

  const buckets = useMemo(() => {
    const byId = new Map<string, T[]>();
    entries.forEach((entry) => {
      const id = normalizeModId(entry.key);
      const current = byId.get(id);
      if (current) current.push(entry);
      else byId.set(id, [entry]);
    });

    return [...byId.entries()]
      .map(([id, groupEntries]): GroupBucket<T> => ({ id, entries: groupEntries }))
      .sort((left, right) => compareGroupIds(left.id, right.id));
  }, [entries]);

  const pageCounts = useMemo(() => new Map(
    buckets.map((bucket) => [bucket.id, Math.max(1, Math.ceil(bucket.entries.length / normalizedPageSize))])
  ), [buckets, normalizedPageSize]);

  useEffect(() => {
    setExpandedIds(new Set());
    setPages(new Map());
  }, [normalizedQuery, serverKey]);

  useEffect(() => {
    setPages((current) => {
      let changed = false;
      const next = new Map(current);
      for (const [id, page] of current) {
        const pageCount = pageCounts.get(id);
        if (pageCount === undefined) {
          next.delete(id);
          changed = true;
          continue;
        }
        const clamped = clampPage(page, pageCount);
        if (clamped !== page) {
          next.set(id, clamped);
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [pageCounts]);

  const toggle = useCallback((id: string) => {
    if (!buckets.some((bucket) => bucket.id === id)) return;
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [buckets]);

  const changePage = useCallback((id: string, delta: number) => {
    const pageCount = pageCounts.get(id);
    if (pageCount === undefined) return;
    const safeDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
    setPages((current) => {
      const nextPage = clampPage((current.get(id) ?? 0) + safeDelta, pageCount);
      if (nextPage === (current.get(id) ?? 0)) return current;
      const next = new Map(current);
      next.set(id, nextPage);
      return next;
    });
  }, [pageCounts]);

  const collapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const groups = useMemo(() => {
    if (normalizedQuery) return [];

    return buckets.map((bucket): NeiGroup<T> => {
      const pageCount = pageCounts.get(bucket.id) ?? 1;
      const page = clampPage(pages.get(bucket.id) ?? 0, pageCount);
      const expanded = expandedIds.has(bucket.id);
      const start = page * normalizedPageSize;
      return {
        id: bucket.id,
        count: bucket.entries.length,
        first: bucket.entries[0],
        expanded,
        page,
        pageCount,
        items: expanded ? bucket.entries.slice(start, start + normalizedPageSize) : []
      };
    });
  }, [buckets, expandedIds, normalizedPageSize, normalizedQuery, pageCounts, pages]);

  return { groups, toggle, changePage, collapseAll };
}
