import { apiPath, ApiConflictError, readErrorMessage } from './client';

export type ResourceStage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type ResourceProgression = {
  stage: ResourceStage | null;
  stage_id: string;
  manual?: boolean;
  revision?: number;
  automatic_stage?: ResourceStage | null;
  stage_band?: [number, number] | null;
  label?: string | null;
  confidence: 'high' | 'medium' | 'low' | 'unknown';
  confidence_score: number | null;
  reasons: string[];
  limitations: string[];
};
export type ResourceCatalogItem = {
  raw: string;
  name: string;
  display_ru: string | null;
  display_en: string | null;
  mod: string;
  meta: number;
  tags: string[];
  category: string | null;
  has_icon: boolean;
  icon_url: string | null;
  progression?: ResourceProgression;
};
export type CatalogFacet = { id: string; count: number };
export type ResourceModProfile = { id: string; domain: string | null; family: string | null; relation: 'base' | 'addon' | 'module' | 'companion' | 'standalone' | 'unknown'; parent_mods: string[]; related_mods: string[]; source: 'curated' | 'unknown' };
export type ResourceModFacet = CatalogFacet & Partial<ResourceModProfile>;
export type ResourceCatalogList = {
  total: number;
  offset: number;
  limit: number;
  items: ResourceCatalogItem[];
  mods: ResourceModFacet[];
  domains?: CatalogFacet[];
  families?: CatalogFacet[];
  tags: CatalogFacet[];
  progression_counts?: Partial<Record<`${ResourceStage}`, number>>;
  coverage: { catalog_items: number; tagged_items: number; source: string; recipe_scope: string; fields?: Record<string, number>; enrichment?: {status:'pending'|'running'|'complete'|'error';processed:number;total:number;observed?:number;fallback?:number;atlas_revision?:string|null;error?:string|null;source?:'nei3d';six_faces?:number;unobserved?:number} };
};
export type ResourceAnnotation = {
  revision: number;
  tags: string[];
  purpose: string | null;
  local_notes: string | null;
  rarity: string | null;
  color: string | null;
  form: string | null;
  category?: string | null;
  material?: string | null;
  roles?: string[] | null;
};
export type ResourcePrice = {
  status: 'installed' | 'manual' | 'derived' | 'derived_partial' | 'ambiguous' | 'unknown';
  price: number | null;
  unknown_count?: number;
};
export type ResourceRecipe = { uid: string; raw: string; name: string; recipe_type: string; output_amount?: number; station?: string | null };
export type ResourcePaletteEntry = { color: string; shade?: string; hex: string; share: number };
export type ResourceFaceAppearance = { palette: ResourcePaletteEntry[]; other_share: number; pixel_samples: number; coverage: number; translucent_share: number };
export type ResourceAppearance = { palette?: ResourcePaletteEntry[]; silhouette?: string | null; source: string; scope?: string; sample_step?: number; other_share?: number; geometry_type?: string; model_kind?: string; dimensions?: [number,number,number] | null; faces?: Partial<Record<'front'|'back'|'left'|'right'|'top'|'bottom',ResourceFaceAppearance>>; sample_resolution?: number; triangles?: number; coverage?: number; translucent_share?: number; reason?: string };
export type ResourceResearch = { purpose: string; sources: string[]; scope: 'upstream_1.7.10' | 'cubix' | 'upstream_reference'; evidence: string; tags: string[] };
export type ResourceSimilarityMode = 'semantic' | 'visual';
export type ResourceProfile = {
  item: Omit<ResourceCatalogItem, 'tags' | 'category'> & { registry: string; ore_groups: string[]; mod_profile?: ResourceModProfile };
  global: { category: string | null; material: string | null; form: string | null; colors: string[]; roles: string[]; tags: string[]; purpose: string | null; rarity: string | null; provenance: Record<string, string>; vector?: Record<string, number>; accessibility?: {tier:'unknown'|'craftable'|'ingredient'|'craftable_and_ingredient';source:string}; appearance?: ResourceAppearance; research?: ResourceResearch; progression?: ResourceProgression };
  local: { price: ResourcePrice; server_snapshot?: {total: number | null; sources?: Array<{source:string;observed_at?:string}>; unavailable?:boolean; match_scope?:string}; recipe_counts: { produced: number; used: number }; produced_by: ResourceRecipe[]; used_in: ResourceRecipe[]; usage_by_mod?: Array<{mod:string;count:number}>; production_by_station?: Array<{station:string;count:number}>; notes: string | null };
  annotation: ResourceAnnotation;
};
export type SimilarResourceItem = ResourceCatalogItem & { score: number; shared_tags: string[] };
export type SimilarResources = { raw: string; items: SimilarResourceItem[]; method: string; mode?: ResourceSimilarityMode };
export type ResourceAnnotationPatch = Partial<Omit<ResourceAnnotation, 'revision' | 'tags'>> & { raw: string; expected_revision: number; tags: string[] };

export type ResourceProgressionPatch = { raw: string; expected_revision: number; stage: Exclude<ResourceStage, 0> | null };

async function resourceRequest<T>(serverId: string, suffix: string, signal?: AbortSignal, body?: ResourceAnnotationPatch | ResourceProgressionPatch): Promise<T> {
  const active = window.localStorage.getItem('active_server_id');
  if (active && active !== serverId) throw new Error('Сервер изменился. Откройте базу заново.');
  // Server header is pinned to this view's identity; the generic request
  // rewrites the X-Server-Id from current storage and can target another server.
  const response = await fetch(apiPath('/resource-catalog' + suffix), {
    credentials: 'include',
    cache: 'no-store',
    signal,
    headers: { 'X-Server-Id': serverId, 'Content-Type': 'application/json' },
    ...(body ? { method: 'PATCH', body: JSON.stringify(body) } : {})
  });
  if (response.status === 409) throw new ApiConflictError(suffix === '/progression' ? 'Этап изменён другим пользователем. Данные обновлены, выберите этап заново.' : 'Описание изменилось. Обновите карточку и попробуйте снова.');
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const result = await response.json() as T;
  if (signal?.aborted || window.localStorage.getItem('active_server_id') !== active) throw new Error('Сервер изменился. Откройте базу заново.');
  return result;
}

export function listResources(serverId: string, filters: { q: string; mod: string; tag: string; domain?: string; family?: string; stage?: ResourceStage; offset: number; limit: number }, signal?: AbortSignal) {
  const query = new URLSearchParams({ q: filters.q, mod: filters.mod, tag: filters.tag, offset: String(filters.offset), limit: String(filters.limit) });
  if (filters.domain) query.set('domain', filters.domain);
  if (filters.family) query.set('family', filters.family);
  if (filters.stage !== undefined) query.set('stage', String(filters.stage));
  return resourceRequest<ResourceCatalogList>(serverId, '?' + query, signal);
}
export function readResourceProfile(serverId: string, raw: string, signal?: AbortSignal) {
  return resourceRequest<ResourceProfile>(serverId, '/profile?' + new URLSearchParams({ raw }), signal);
}
export function readSimilarResources(serverId: string, raw: string, limit: number, signal?: AbortSignal, mode: ResourceSimilarityMode = 'semantic') {
  return resourceRequest<SimilarResources>(serverId, '/similar?' + new URLSearchParams({ raw, limit: String(limit), mode }), signal);
}
export function updateResourceAnnotation(serverId: string, patch: ResourceAnnotationPatch, signal?: AbortSignal) {
  return resourceRequest<ResourceProfile>(serverId, '/annotation', signal, patch);
}

export function updateResourceProgression(serverId: string, patch: ResourceProgressionPatch, signal?: AbortSignal) {
  return resourceRequest<ResourceProfile>(serverId, '/progression', signal, patch);
}
