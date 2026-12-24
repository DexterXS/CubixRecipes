import type { RecipeDraftTemplate } from '../../types';
import { apiPath, request } from './client';

export interface DraftAlternativeSource {
  kind: 'indexed' | 'native';
  id: string;
  label: string;
  details_available: boolean;
  run_id?: string;
  handler?: string;
}

export interface DraftAlternativeMember {
  source: DraftAlternativeSource;
  matrix: (string | null)[][] | null;
  reason: string | null;
  output_raw?: string;
  recipe_type?: string;
  output_amount?: number;
  grid_w?: number;
  grid_h?: number;
  cube_parameter?: number;
  cube_rotatable?: boolean;
}

export interface DraftAlternativeRow {
  id: string;
  station: string;
  recipe_type: string;
  scope: 'exact_matrix' | 'station_group' | 'unavailable';
  sources: DraftAlternativeSource[];
  removable: boolean;
  reason: string | null;
  statement: string | null;
  matrix: (string | null)[][] | null;
  members?: DraftAlternativeMember[];
}

export interface DraftAlternativesReport {
  draft_id: string;
  updated_at: number;
  output_raw: string;
  rows: DraftAlternativeRow[];
  excluded_ids: string[];
  stale_ids: string[];
  coverage: string;
  notes: string[];
  sources: unknown[];
  complete: boolean;
  legacy_removal: boolean;
  can_edit: boolean;
}

export interface DraftExportPlan {
  filename: string;
  sourceText: string;
  count: number;
  removal_count: number;
  requires_new_file?: boolean;
  published: false;
}

function endpoint(draftId: string) {
  return apiPath(`/recipe-drafts/templates/${encodeURIComponent(draftId)}/alternatives`);
}

export function getDraftAlternatives(draftId: string): Promise<DraftAlternativesReport> {
  return request(endpoint(draftId));
}

export function updateDraftAlternatives(draftId: string, expectedUpdatedAt: number, excludedIds: string[]): Promise<{ template: RecipeDraftTemplate; alternatives: DraftAlternativesReport }> {
  return request(endpoint(draftId), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expected_updated_at: expectedUpdatedAt, excluded_ids: excludedIds })
  });
}

export function exportServerDrafts(drafts: readonly RecipeDraftTemplate[]): Promise<DraftExportPlan> {
  return request(apiPath('/recipe-drafts/templates/export'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ drafts: drafts.map(({ id, updatedAt }) => ({ id, expected_updated_at: updatedAt })) })
  });
}
