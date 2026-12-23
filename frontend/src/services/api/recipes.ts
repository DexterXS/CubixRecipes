import type { ServerRecipeSummary } from './serverRecipes';
import { RecipeView } from '../../types';
import { apiPath, request } from './client';

interface ParseResponse {
  kind: string;
  recipe?: RecipeView;
  item?: { raw: string };
}

interface CreateRecipePayload {
  templateType: string;
  output?: string;
  grid: number;
  bindingMode?: 'soft' | 'strict';
  cubeParameter?: number;
  cubeRotatable?: boolean;
  recipeGroup?: string | null;
  preferred?: boolean;
  outputAmount?: number;
}

interface UpdateRecipePayload {
  recipeUid: string;
  recipeType: string;
  cubeParameter?: number;
  cubeRotatable?: boolean;
  outputRaw: string;
  matrix: (string | null)[][];
  name?: string | null;
  bindingMode?: 'soft' | 'strict';
  removeTemplate?: string | null;
  recipeGroup?: string | null;
  preferred?: boolean;
  outputAmount?: number;
}

interface SaveAsPayload extends UpdateRecipePayload {
  targetPath: string;
}

export type RecipeBrowseStation = 'all' | 'hypercube' | 'cubixcraft' | 'avaritia' | 'crafting' | 'inventory';

export interface RecipeBrowseItem {
  recipe_uid: string;
  recipe_type: string;
  output_raw: string;
  display_ru?: string | null;
  display_en?: string | null;
  icon_url?: string | null;
  output_amount?: number;
  cube_parameter?: number;
  recipe_group?: string | null;
  grid_w?: number;
  grid_h?: number;
  source_path?: string | null;
  name?: string | null;
  station?: RecipeBrowseStation | string;
  mod_id?: string | null;
  eligible?: boolean;
}

export interface RecipeBrowseResponse {
  items: RecipeBrowseItem[];
  station: RecipeBrowseStation;
  q: string;
  mod_id?: string;
  page: number;
  page_size: number;
  total: number;
  pages: number;
  category_counts?: Partial<Record<RecipeBrowseStation, number>>;
  mod_counts?: Record<string, number>;
}

export async function parseText(text: string): Promise<ParseResponse> {
  return request<ParseResponse>(apiPath('/parse'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text })
  });
}

export async function browseRecipes(options: {
  station?: RecipeBrowseStation;
  query?: string;
  modId?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<RecipeBrowseResponse> {
  const params = new URLSearchParams();
  params.set('station', options.station ?? 'all');
  if (options.query?.trim()) params.set('q', options.query.trim());
  if (options.modId?.trim()) params.set('mod_id', options.modId.trim());
  params.set('page', String(Math.max(1, options.page ?? 1)));
  params.set('page_size', String(Math.min(100, Math.max(1, options.pageSize ?? 30))));
  return request<RecipeBrowseResponse>(apiPath(`/recipes/browse?${params.toString()}`));
}

export async function getRecipeByUid(recipeUid: string): Promise<RecipeView> {
  return request<RecipeView>(apiPath(`/recipes/${encodeURIComponent(recipeUid)}`));
}

export async function createRecipeTemplate(payload: CreateRecipePayload): Promise<RecipeView> {
  return request<RecipeView>(apiPath('/recipes/create'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      templateType: payload.templateType,
      output: payload.output,
      grid: payload.grid,
      bindingMode: payload.bindingMode,
      cube_parameter: payload.cubeParameter,
      cube_rotatable: payload.cubeRotatable,
      recipe_group: payload.recipeGroup,
      preferred: payload.preferred,
      output_amount: payload.outputAmount
    })
  });
}

export async function updateRecipe(payload: UpdateRecipePayload): Promise<{ ok: boolean; updatedRecipe: RecipeView }> {
  return request<{ ok: boolean; updatedRecipe: RecipeView }>(`${apiPath(`/recipes/${payload.recipeUid}`)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipe_type: payload.recipeType,
      cube_parameter: payload.recipeType === 'hypercube' ? payload.cubeParameter ?? 0 : undefined,
      cube_rotatable: payload.recipeType === 'hypercube' ? payload.cubeRotatable ?? false : undefined,
      recipe_group: payload.recipeGroup ?? undefined,
      preferred: payload.preferred ?? undefined,
      output_amount: payload.outputAmount ?? undefined,
      output_raw: payload.outputRaw,
      matrix: payload.matrix,
      name: payload.name ?? null,
      binding_mode: payload.bindingMode ?? 'soft',
      remove_template: payload.removeTemplate ?? null
    })
  });
}

type OutputSearchResponse = { matches: RecipeView[]; server_matches?: Array<ServerRecipeSummary & {run_id:string;has_detail:boolean}>; server_total?: number | null };
export async function searchRecipesByOutput(outputItemRaw: string): Promise<OutputSearchResponse> {
  return request<OutputSearchResponse>(apiPath('/recipes/search'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ output_item_raw: outputItemRaw })
  });
}

export async function searchRecipesUsingItem(itemRaw: string): Promise<{ matches: RecipeView[] }> {
  return request<{ matches: RecipeView[] }>(apiPath('/recipes/uses'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_raw: itemRaw })
  });
}

type BatchOutputSearchResponse = {matches:Record<string,number>;server_matches?:Record<string,number|null>};
export async function searchRecipesByOutputs(outputItemRaws: string[]): Promise<BatchOutputSearchResponse> {
  return request<BatchOutputSearchResponse>(apiPath('/recipes/search-batch'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ output_item_raws: outputItemRaws })
  });
}

export async function saveRecipeAs(payload: SaveAsPayload): Promise<{ ok: boolean; new_uid: string; recipe: RecipeView }> {
  return request<{ ok: boolean; new_uid: string; recipe: RecipeView }>(apiPath('/recipes/save-as'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipe_uid: payload.recipeUid,
      recipe_type: payload.recipeType,
      cube_parameter: payload.recipeType === 'hypercube' ? payload.cubeParameter ?? 0 : undefined,
      cube_rotatable: payload.recipeType === 'hypercube' ? payload.cubeRotatable ?? false : undefined,
      recipe_group: payload.recipeGroup ?? undefined,
      preferred: payload.preferred ?? undefined,
      output_amount: payload.outputAmount ?? undefined,
      output_raw: payload.outputRaw,
      matrix: payload.matrix,
      name: payload.name ?? null,
      target_path: payload.targetPath,
      binding_mode: payload.bindingMode ?? 'soft',
      remove_template: payload.removeTemplate ?? null
    })
  });
}
