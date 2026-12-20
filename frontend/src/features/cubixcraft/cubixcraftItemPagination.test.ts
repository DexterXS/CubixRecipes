import { expect, test } from 'vitest';

import { getCubixCraftItemPage } from './cubixcraftItemPagination';

test('makes every item reachable on a later page', () => {
  const items = Array.from({ length: 241 }, (_, index) => index);
  const firstPage = getCubixCraftItemPage(items, 1);
  const secondPage = getCubixCraftItemPage(items, 2);

  expect(firstPage.totalPages).toBe(2);
  expect(firstPage.items).toHaveLength(240);
  expect(secondPage.items).toEqual([240]);
  expect([...firstPage.items, ...secondPage.items]).toEqual(items);
});

test('clamps invalid page numbers and keeps an empty catalog usable', () => {
  const items = ['stone', 'dirt'];

  expect(getCubixCraftItemPage(items, 0).page).toBe(1);
  expect(getCubixCraftItemPage(items, 99).items).toEqual(items);
  expect(getCubixCraftItemPage([], Number.NaN)).toEqual({ items: [], page: 1, totalPages: 1 });
});
