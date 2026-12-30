import { CustomItem, RecipeDraftTemplate, RecipeView } from '../../types';
import { apiPath, request } from './client';

interface ResolveItemResponse {
  icon_url?: string | null;
  icon_asset_id?: string | null;
  display_name?: string | null;
  animated?: boolean;
}

interface CustomItemPayload {
  id?: number | null;
  scope: 'global' | 'user';
  source_raw: string;
  item_raw: string;
  display_name: string;
  nbt_raw?: string | null;
  comment?: string;
}

interface RecipeDraftTemplatePayload {
  outputRaw: string;
  recipe: RecipeView;
  sourceText: string;
  name: string;
}

export type RecipeDraftSortMode = 'date-desc' | 'date-asc' | 'drafts-desc' | 'drafts-asc' | 'name';
export type RecipeDraftGroupMode = 'none' | 'mod' | 'author' | 'date' | 'grid-size' | 'origin' | 'folder' | 'recipe-type';

export interface RecipeDraftPreferences {
  sortMode: RecipeDraftSortMode;
  groupMode: RecipeDraftGroupMode;
}

export async function resolveItemRaw(raw: string): Promise<ResolveItemResponse> {
  return request<ResolveItemResponse>(apiPath('/items/resolve'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_raw: raw, settings: {} })
  });
}

export async function listCustomItems(): Promise<{ items: CustomItem[] }> {
  return request<{ items: CustomItem[] }>(apiPath('/items/custom'));
}

export async function saveCustomItem(payload: CustomItemPayload): Promise<{ ok: boolean; item: CustomItem }> {
  return request<{ ok: boolean; item: CustomItem }>(apiPath('/items/custom'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export async function deleteCustomItem(itemId: number): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(apiPath(`/items/custom/${itemId}`), { method: 'DELETE' });
}

export async function listRecipeDraftTemplates(includeArchived = false): Promise<{ templates: RecipeDraftTemplate[] }> {
  return request<{ templates: RecipeDraftTemplate[] }>(apiPath('/recipe-drafts/templates' + (includeArchived ? '?include_archived=true' : '')));
}

export async function getRecipeDraftPreferences(): Promise<RecipeDraftPreferences> {
  return request<RecipeDraftPreferences>(apiPath('/recipe-drafts/preferences'));
}

export async function saveRecipeDraftPreferences(payload: RecipeDraftPreferences): Promise<{ ok: boolean } & RecipeDraftPreferences> {
  return request<{ ok: boolean } & RecipeDraftPreferences>(apiPath('/recipe-drafts/preferences'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export async function saveRecipeDraftTemplate(payload: RecipeDraftTemplatePayload): Promise<{ ok: boolean; template: RecipeDraftTemplate }> {
  return request<{ ok: boolean; template: RecipeDraftTemplate }>(apiPath('/recipe-drafts/templates'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
}

export async function deleteRecipeDraftTemplate(templateId: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(apiPath(`/recipe-drafts/templates/${encodeURIComponent(templateId)}`), { method: 'DELETE' });
}

export async function organizeRecipeDraftTemplates(drafts: readonly RecipeDraftTemplate[], operation: 'move'|'archive'|'restore', folder?: string, serverId?:string) {
  return request<{templates:RecipeDraftTemplate[]}>(apiPath('/recipe-drafts/templates/organization'), {method:'PATCH',headers:{'Content-Type':'application/json',...(serverId?{'X-Server-Id':serverId}:{})},body:JSON.stringify({drafts:drafts.map(draft=>({id:draft.id,expected_updated_at:draft.updatedAt})),operation,folder})});
}
