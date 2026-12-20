import { apiPath, request } from './client';

export type ItemIntelligenceSummary = {
  items_total: number; items_ready: number; items_needs_review: number;
  sources_total: number; evidence_total: number; mods_total: number; average_completion: number;
};

export type PassportField = [string, string, 'text' | 'textarea' | 'number' | 'list'];
export type PassportGroup = { key: string; label: string; fields: PassportField[] };

export type ItemIntelligenceRecord = {
  id: number; server_id: string; registry_key: string; meta: number; nbt_hash?: string;
  raw?: string | null; mod_id?: string | null; display_ru?: string | null; display_en?: string | null;
  icon_url?: string | null; description?: string | null; category?: string | null; tier?: string | null;
  rarity?: string | null; status: string; completion_percent: number; confidence?: number | null;
  updated_at?: string | null; indexed_at?: string | null; passport?: Record<string, unknown>;
};

export type ItemIntelligenceIndexResponse = {
  items: ItemIntelligenceRecord[]; total: number; limit: number; offset: number; has_more: boolean;
};
export type ItemIntelligenceMod = { mod_id: string; count: number };

export type BasicEnrichmentRun = {
  id?: number; stage: string; revision: string; server_id?: string;
  status: 'not_started' | 'running' | 'completed' | 'failed' | string;
  total_items: number; processed_items: number; changed_items: number; skipped_items: number;
  cursor_id: number; progress_percent: number; message?: string | null;
  started_at?: string | null; updated_at?: string | null; completed_at?: string | null;
};

export type ItemIntelligenceBootstrapItem = {
  key: string; meta: number; legacy_id?: number | null; raw?: string | null;
  display_ru?: string | null; display_en?: string | null; icon_url?: string | null;
  ore_groups?: string[]; sources?: string[]; nbt_raw?: string | null;
};

export type PriceImportItem = {
  registry_data: string; metadata: number; nbt?: string | null; price: number; flags?: string[];
};
export type PriceImportHistory = {
  import_id: string; source_name: string; server_id: string; currency: string; status: string;
  total_rows: number; processed_rows: number; matched_rows: number; matched_items: number;
  restricted_rows: number; unmatched_rows: number; invalid_rows: number;
  normal_price_min?: number | null; normal_price_max?: number | null;
  created_at?: string | null; completed_at?: string | null;
};
export type ItemPriceHistoryEntry = {
  id: number; item_id: number; import_id: string; source_name: string; server_id: string; currency: string;
  raw_price: number; price?: number | null; sale_restricted: boolean; trade_allowed: boolean;
  previous_raw_price?: number | null; previous_sale_restricted?: boolean | null;
  change_type: 'initial' | 'price_changed' | 'sale_restricted' | 'sale_allowed' | string;
  observed_at?: string | null;
};
export type PriceImportResult = {
  processed: number; matched_rows: number; matched_items: number; restricted_rows: number; unmatched_count: number;
  changed_items?: number; unchanged_items?: number;
  unmatched: Array<{ registryData: string; metadata: number; price: number }>;
  invalid: number; server_id: string; source_name: string; import_id: string; history?: PriceImportHistory;
};

const ECONOMY_RESTRICTION_FIELDS: PassportField[] = [
  ['raw_server_price', 'Серверное значение (raw)', 'number'],
  ['trade_allowed', 'Продажа разрешена', 'text'],
  ['sale_restricted', 'Продажа запрещена', 'text'],
  ['restriction_reason', 'Причина ограничения', 'textarea'],
  ['market_price_eligible', 'Учитывать как рыночную цену', 'text'],
  ['exclude_from_market_calculations', 'Исключить из расчётов рынка', 'text'],
  ['price_source', 'Источник цены', 'text'],
  ['price_updated_at', 'Цена обновлена', 'text'],
  ['price_history_count', 'Изменений цены', 'number'],
  ['last_price_change_at', 'Последнее изменение цены', 'text'],
];

export async function getItemIntelligenceSummary(): Promise<ItemIntelligenceSummary> {
  return request(apiPath('/item-intelligence/summary'));
}
export async function getItemIntelligenceSchema(): Promise<{ groups: PassportGroup[] }> {
  const response = await request<{ groups: PassportGroup[] }>(apiPath('/item-intelligence/schema'));
  const groups = (response.groups || []).map((group) => {
    if (group.key !== 'economy') return group;
    const existing = new Set(group.fields.map(([key]) => key));
    return { ...group, fields: [...group.fields, ...ECONOMY_RESTRICTION_FIELDS.filter(([key]) => !existing.has(key))] };
  });
  return { groups };
}
export async function listItemIntelligence(): Promise<{ items: ItemIntelligenceRecord[] }> {
  const pageSize = 10000;
  const all: ItemIntelligenceRecord[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await request<{ items: ItemIntelligenceRecord[] }>(apiPath(`/item-intelligence/items?limit=${pageSize}&offset=${offset}`));
    const rows = page.items || [];
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return { items: all };
}
export async function searchItemIntelligence(options?: { q?: string; modId?: string; serverId?: string; limit?: number; offset?: number }): Promise<ItemIntelligenceIndexResponse> {
  const params = new URLSearchParams();
  if (options?.q) params.set('q', options.q);
  if (options?.modId && options.modId !== 'all') params.set('mod_id', options.modId);
  if (options?.serverId) params.set('server_id', options.serverId);
  params.set('limit', String(options?.limit ?? 250));
  params.set('offset', String(options?.offset ?? 0));
  return request(apiPath(`/item-intelligence/index?${params.toString()}`));
}
export async function getItemIntelligenceMods(serverId?: string): Promise<{ mods: ItemIntelligenceMod[] }> {
  const suffix = serverId ? `?server_id=${encodeURIComponent(serverId)}` : '';
  return request(apiPath(`/item-intelligence/mods${suffix}`));
}
export async function getItemIntelligenceItem(id: number): Promise<ItemIntelligenceRecord> {
  return request(apiPath(`/item-intelligence/items/${id}`));
}
export async function getItemIntelligencePassport(id: number): Promise<ItemIntelligenceRecord> {
  return request(apiPath(`/item-intelligence/items/${id}/passport`));
}
export async function getItemIntelligenceEvidence(id: number, limit = 100, offset = 0) {
  return request<{ items: unknown[]; total: number; limit: number; offset: number; has_more: boolean }>(apiPath(`/item-intelligence/items/${id}/evidence?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`));
}
export async function getItemIntelligenceMetrics(id: number) {
  return request<{ metrics: unknown[] }>(apiPath(`/item-intelligence/items/${id}/metrics`));
}
export async function getItemPriceHistory(id: number, limit = 100): Promise<{ item_id: number; history: ItemPriceHistoryEntry[] }> {
  return request(apiPath(`/item-intelligence/items/${id}/price-history?limit=${encodeURIComponent(limit)}`));
}
export async function getBasicEnrichmentStatus(serverId = 'production'): Promise<BasicEnrichmentRun> {
  return request(apiPath(`/item-intelligence/enrichment/basic/status?server_id=${encodeURIComponent(serverId)}`));
}
export async function startBasicEnrichment(serverId = 'production', restart = false): Promise<BasicEnrichmentRun> {
  return request(apiPath(`/item-intelligence/enrichment/basic/start?server_id=${encodeURIComponent(serverId)}&restart=${restart ? 'true' : 'false'}`), { method: 'POST' });
}
export async function runBasicEnrichmentBatch(serverId = 'production', limit = 500): Promise<BasicEnrichmentRun> {
  return request(apiPath(`/item-intelligence/enrichment/basic/run-batch?server_id=${encodeURIComponent(serverId)}&limit=${encodeURIComponent(limit)}`), { method: 'POST' });
}
export async function updateItemIntelligence(id: number, payload: Record<string, unknown>): Promise<ItemIntelligenceRecord> {
  return request(apiPath(`/item-intelligence/items/${id}`), {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
}
const catalogPendingKey = (serverId: string) => `cubixrecipes:catalog-pending:${serverId}`;

export function catalogBootstrapPending(serverId: string): boolean {
  return window.localStorage.getItem(catalogPendingKey(serverId)) === '1';
}

export async function bootstrapItemIntelligence(items: ItemIntelligenceBootstrapItem[], serverId: string) {
  const total = { processed: 0, created: 0, updated: 0, evidence_created: 0, server_id: serverId };
  // Each server batch commits independently. Replay the idempotent upserts after an interrupted import.
  window.localStorage.setItem(catalogPendingKey(serverId), '1');
  for (let offset = 0; offset < items.length; offset += 500) {
    const rows = items.slice(offset, offset + 500);
    const batch = await request<typeof total>(apiPath('/item-intelligence/bootstrap-catalog'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: rows, server_id: serverId })
    });
    if (batch.server_id !== serverId || batch.processed !== rows.length) {
      throw new Error('Сервер не подтвердил загрузку всех записей каталога.');
    }
    total.processed += batch.processed;
    total.created += batch.created;
    total.updated += batch.updated;
    total.evidence_created += batch.evidence_created;
  }
  window.localStorage.removeItem(catalogPendingKey(serverId));
  return total;
}
export async function bootstrapItemIntelligenceFromProduction() {
  return request<{ processed: number; created: number; updated: number; evidence_created: number; server_id: string }>(apiPath('/item-intelligence/bootstrap-from-production'), { method: 'POST' });
}
export async function importItemPrices(
  items: PriceImportItem[], sourceName: string, serverId = 'production', currency = 'server',
  options?: { importId?: string; totalRows?: number; finalize?: boolean }
) {
  return request<PriceImportResult>(apiPath('/item-intelligence/import-prices'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, source_name: sourceName, server_id: serverId, currency, import_id: options?.importId, total_rows: options?.totalRows, finalize: options?.finalize ?? false })
  });
}
export async function getPriceImportHistory(limit = 10): Promise<{ imports: PriceImportHistory[] }> {
  return request(apiPath(`/item-intelligence/price-imports?limit=${encodeURIComponent(limit)}`));
}
