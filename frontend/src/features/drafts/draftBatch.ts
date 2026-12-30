import type { RecipeDraftTemplate } from '../../types';
import type { DraftCloudSelection } from './useDraftsWorkspaceState';

/** Only exact results in the current origin/server scope may be exported. */
export function resolveDraftBatch(templates: readonly RecipeDraftTemplate[], selection: DraftCloudSelection) {
  return pickDraftBatch(templates.filter(draft=>!draft.archivedAt),selection);
}

/** Organization may select archives; export never uses this helper directly. */
export function pickDraftBatch(templates: readonly RecipeDraftTemplate[], selection: DraftCloudSelection) {
  const byRaw = new Map<string, RecipeDraftTemplate[]>();
  const explicit = new Set(selection.selectedTemplateIds);
  for (const draft of templates) {
    const existing = byRaw.get(draft.outputRaw) ?? [];
    existing.push(draft);
    byRaw.set(draft.outputRaw, existing);
  }
  const picked = new Map<string, RecipeDraftTemplate>();
  for (const raw of new Set(selection.itemRaws)) {
    const candidates = byRaw.get(raw) ?? [];
    if (!candidates.length) continue;
    const matches = selection.mode === 'all'
      ? candidates
      : selection.mode === 'selected'
        ? candidates.filter((draft) => explicit.has(draft.id))
        : [candidates.find((draft) => draft.id === selection.primaryTemplateIds[raw]) ?? candidates[0]];
    for (const draft of matches) if (draft.sourceText.trim()) picked.set(draft.id, draft);
  }
  return [...picked.values()];
}

export function buildDraftBatchSource(templates: readonly RecipeDraftTemplate[]) {
  return templates.map(draft => draft.sourceText.trim()).filter(Boolean).join('\n\n');
}
