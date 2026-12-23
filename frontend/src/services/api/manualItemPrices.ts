import { apiPath, ApiConflictError, readErrorMessage } from './client';
import type { ItemPriceFlag, ItemPriceRule, ItemPricesResponse } from './itemPrices';

export type ManualPriceChange = {
  id: string;
  rule: ItemPriceRule;
  basePrice: number | null;
  baseRevision: number;
  createdAt: string;
  updatedAt: string;
};
export type ManualItemPricesResponse = ItemPricesResponse & { changes: ManualPriceChange[] };
export type ManualItemPriceRequest = {
  registryName: string;
  meta: number;
  nbt: string | null;
  flags: ItemPriceFlag[];
  price: number;
  expected_revision: number;
};

export function canonicalManualNbt(value: unknown): string | null {
  if (value == null || typeof value !== 'string') return null;
  let quote = '', escaped = false, result = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (escaped) { result += char; escaped = false; continue; }
    if (quote && char === '\\') { result += char; escaped = true; continue; }
    if (!quote && (char === "'" || char === '"')) quote = char;
    else if (quote && quote === char) quote = '';
    else if (!quote && /\s/.test(char)) continue;
    else if (!quote && char === ',' && /^[\s]*[}\]]/.test(value.slice(i + 1))) continue;
    result += char;
  }
  return result || null;
}

export function manualPriceIdentity(rule: Pick<ItemPriceRule, 'registryName' | 'meta' | 'flags' | 'nbt'>): string {
  return JSON.stringify([rule.registryName, rule.meta ?? 0, canonicalManualNbt(rule.nbt), [...(rule.flags ?? [])].sort()]);
}

export function mergeEffectiveItemPrices(importedRules: ItemPriceRule[], manualRules: ItemPriceRule[]): ItemPriceRule[] {
  const identities = new Set(manualRules.map(manualPriceIdentity));
  return [...importedRules.filter(rule => !identities.has(manualPriceIdentity(rule))), ...manualRules];
}

async function manualRequest(serverId: string, suffix: string, init?: RequestInit): Promise<ManualItemPricesResponse> {
  const active = window.localStorage.getItem('active_server_id');
  if (!serverId || (active && active !== serverId)) throw new Error('Сервер изменился. Откройте редактирование заново.');
  // Deliberately use a pinned server header, not the global client which rewrites it.
  // Never send price payloads or item NBT to the generic debug logger.
  const response = await fetch(apiPath(suffix), {
    credentials: 'include', ...init,
    headers: { 'X-Server-Id': serverId, 'Content-Type': 'application/json' }
  });
  if (!response.ok) {
    if (response.status === 409) throw new ApiConflictError('Данные изменились. Обновите цены и попробуйте снова.');
    throw new Error(await readErrorMessage(response));
  }
  const value = await response.json() as ManualItemPricesResponse;
  if (window.localStorage.getItem('active_server_id') !== active) throw new Error('Сервер изменился. Обновите список цен.');
  return value;
}

export function listManualItemPrices(serverId: string) {
  return manualRequest(serverId, '/manual-item-prices');
}
export function saveManualItemPrice(serverId: string, payload: ManualItemPriceRequest) {
  return manualRequest(serverId, '/admin/manual-item-prices', { method: 'POST', body: JSON.stringify(payload) });
}
export function revokeManualItemPrice(serverId: string, id: string, expectedRevision: number) {
  return manualRequest(serverId, `/admin/manual-item-prices/${encodeURIComponent(id)}?expected_revision=${expectedRevision}`, { method: 'DELETE' });
}
