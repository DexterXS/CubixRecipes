import { apiPath } from './client';
import { request } from './client';

export type ItemPriceFlag = 'META' | 'NBT';

export type ItemPriceRule = {
  registryName: string;
  modId?: string | null;
  ruleId?: string | null;
  meta?: number | null;
  nbt?: unknown;
  flags?: ItemPriceFlag[];
  price: number;
};

export type ItemPricesPayload = { successful?: boolean; data?: { prices?: unknown[] }; prices?: unknown[] };

export type ItemPricesResponse = {
  revision: number;
  updated_at: string | null;
  prices: ItemPriceRule[];
};

export type ItemPricesDiff = {
  revision: number;
  current_count: number;
  incoming_count: number;
  added: number;
  updated: number;
  unchanged: number;
  removed: number;
  final_count: number;
};

export type ItemPricesImportRequest = {
  mode: 'replace' | 'merge';
  data: ItemPricesPayload | ItemPriceRule[];
  expected_revision?: number;
};

export function listMinimumItemPrices(): Promise<ItemPricesResponse> {
  return request<ItemPricesResponse>(apiPath('/item-prices'));
}

export function previewMinimumItemPricesImport(payload: ItemPricesImportRequest): Promise<ItemPricesDiff> {
  return request<ItemPricesDiff>(apiPath('/admin/item-prices/preview'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export function importMinimumItemPrices(payload: ItemPricesImportRequest): Promise<ItemPricesResponse & ItemPricesDiff> {
  return request<ItemPricesResponse & ItemPricesDiff>(apiPath('/admin/item-prices/import'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}
