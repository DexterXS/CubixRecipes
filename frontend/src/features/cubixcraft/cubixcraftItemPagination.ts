export const CUBIXCRAFT_ITEM_PAGE_SIZE = 240;

export type CubixCraftItemPage<T> = {
  items: T[];
  page: number;
  totalPages: number;
};

export function getCubixCraftItemPage<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize = CUBIXCRAFT_ITEM_PAGE_SIZE
): CubixCraftItemPage<T> {
  const safePageSize = Number.isFinite(pageSize) ? Math.max(1, Math.floor(pageSize)) : CUBIXCRAFT_ITEM_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(items.length / safePageSize));
  const safeRequestedPage = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
  const page = Math.min(totalPages, Math.max(1, safeRequestedPage));
  const start = (page - 1) * safePageSize;

  return {
    items: items.slice(start, start + safePageSize),
    page,
    totalPages
  };
}
