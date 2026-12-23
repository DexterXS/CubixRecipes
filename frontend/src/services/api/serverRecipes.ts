import { apiPath, readErrorMessage } from './client';
import type { RecipeView } from '../../types';

export type ServerRecipeRun = {
  run_id: string; source: string; observed_at?: string | number | null;
  expected_total: number; received: number; details_available: number; details_stored: number;
  uninspectable: number; complete: boolean; current: boolean; finalized_at?: string | number | null;
};
export type ServerRecipeStatus = { server_id: string; sources: ServerRecipeRun[]; runs: ServerRecipeRun[]; coverage: string };
export type ServerStack = { delegate: string; count?: number; damage?: number; tag?: unknown };
export type ServerRecipeOutput = { stack: ServerStack; chance?: number };
export type ServerRecipeIngredient = { alternatives?: ServerStack[]; fluidAlternatives?: unknown[]; consumed?: boolean };
export type ServerRecipeSummary = {
  id: string; source: string; type: string; layout: string; station?: string; handlerClass?: string;
  result?: ServerStack | null; outputs?: ServerRecipeOutput[]; detailsAvailable: boolean;
};
export type ServerRecipeListItem = ServerRecipeSummary & { run_id: string; has_detail: boolean; site_output_match: boolean; site_output_match_count: number; site_output_match_status?: 'matched' | 'not_indexed' | 'unavailable'; display_ru?: string; display_en?: string };
export type ServerRecipeList = { total: number; offset: number; limit: number; items: ServerRecipeListItem[]; coverage: string; mods?: Array<{ id: string; count: number }>; mod_counts?: Record<string,number> };
export type ServerRecipeDetailData = ServerRecipeSummary & {
  width?: number; height?: number; mirrored?: boolean;
  ingredients?: Array<ServerRecipeIngredient | null>; conditions?: unknown; sourceIndex?: number;
};
export type ServerRecipeDetail = {
  run_id: string; id: string; summary: ServerRecipeSummary; detail: ServerRecipeDetailData | null;
  has_detail: boolean; site_output_match: boolean; site_output_match_count: number; site_output_match_status?: 'matched' | 'not_indexed' | 'unavailable'; coverage: string;
};

export type ServerRecipeEditorPreview = { supported:boolean; reason:string|null; reason_en?:string|null; reason_code:string|null; server_id:string; run_id:string; id:string; recipe:RecipeView|null };

async function readSnapshot<T>(serverId: string, suffix: string, signal?: AbortSignal): Promise<T> {
  const active = window.localStorage.getItem('active_server_id');
  if (active && active !== serverId) throw new Error('Сервер изменился. Откройте каталог заново.');
  const response = await fetch(apiPath('/server-recipes' + suffix), {
    method: 'GET', cache: 'no-store', credentials: 'include', signal,
    headers: serverId ? { 'X-Server-Id': serverId } : undefined,
  });
  if (!response.ok) throw new Error(await readErrorMessage(response));
  const result = await response.json() as T;
  if (signal?.aborted || window.localStorage.getItem('active_server_id') !== active) throw new Error('Сервер изменился. Откройте каталог заново.');
  return result;
}
export function readServerRecipeStatus(serverId: string, signal?: AbortSignal) {
  return readSnapshot<ServerRecipeStatus>(serverId, '/status', signal);
}
export function listServerRecipes(serverId: string, filters: { q: string; mod: string; source: string; missingSite: boolean; offset: number; limit: number }, signal?: AbortSignal) {
  const query = new URLSearchParams({ q: filters.q, mod: filters.mod, source: filters.source, offset: String(filters.offset), limit: String(filters.limit) });
  if (filters.missingSite) query.set('missing_site', 'true');
  return readSnapshot<ServerRecipeList>(serverId, '?' + query, signal);
}
export function readServerRecipeDetail(serverId: string, runId: string, id: string, signal?: AbortSignal) {
  return readSnapshot<ServerRecipeDetail>(serverId, '/detail?' + new URLSearchParams({ run_id: runId, id }), signal);
}

export function readServerRecipeEditorPreview(serverId:string,runId:string,id:string,signal?:AbortSignal){
  return readSnapshot<ServerRecipeEditorPreview>(serverId,'/editor-preview?'+new URLSearchParams({run_id:runId,id}),signal);
}
