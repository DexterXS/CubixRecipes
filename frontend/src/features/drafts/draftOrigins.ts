import type { RecipeDraftTemplate } from '../../types';

export type DraftOrigin = 'mcp' | 'manual' | 'unknown';
export type DraftOriginFilter = 'all' | DraftOrigin;
export type DraftOriginCounts = Record<DraftOrigin, number>;
export const DRAFT_ORIGINS: DraftOrigin[] = ['mcp', 'manual', 'unknown'];
export const draftOriginCounts = (): DraftOriginCounts => ({ mcp: 0, manual: 0, unknown: 0 });
export function draftOrigin(draft: Pick<RecipeDraftTemplate, 'origin'>): DraftOrigin {
  return draft.origin === 'mcp' || draft.origin === 'manual' ? draft.origin : 'unknown';
}
export const draftOriginLabel: Record<DraftOrigin,string> = { mcp:'🤖 MCP', manual:'✍️ Вручную', unknown:'❔ Источник неизвестен' };
export function draftMatchesOrigin(template: Pick<RecipeDraftTemplate,'origin'>, filter: DraftOriginFilter) {
  return filter === 'all' || draftOrigin(template) === filter;
}
export function countDraftOrigins(templates: RecipeDraftTemplate[]): DraftOriginCounts {
  const counts=draftOriginCounts();
  templates.forEach(template=>{counts[draftOrigin(template)]++;});
  return counts;
}
