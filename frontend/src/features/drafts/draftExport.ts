import type { RecipeDraftTemplate } from '../../types';
import { exportServerDrafts, type DraftExportPlan } from '../../services/api/draftAlternatives';
import { buildDraftBatchSource } from './draftBatch';

/** Never substitute cached script text for an authoritative remote export.
 * Local recovery drafts have no verified alternatives and retain old export. */
export async function planDraftExport(templates: readonly RecipeDraftTemplate[]): Promise<DraftExportPlan> {
  if(templates.some(d=>d.archivedAt))throw new Error('Восстановите черновики из архива перед экспортом.');
  if (!templates.length) throw new Error('Нет выбранных рецептов для выгрузки.');
  const local = templates.filter(draft => draft.localOnly);
  if (local.length && local.length !== templates.length) {
    throw new Error('Локальные и облачные черновики нужно выгружать отдельно либо сначала синхронизировать.');
  }
  if (local.length) {
    const sourceText = buildDraftBatchSource(local);
    if (!sourceText.trim()) throw new Error('У выбранных шаблонов нет исходного текста рецепта.');
    return { filename: 'drafts_export.zs', sourceText: sourceText + '\n', count: local.length, removal_count: 0, published: false, requires_new_file: /\b(?:recipes|mods\.[\w.]+)\s*\.\s*remove\w*\s*\(/i.test(sourceText) };
  }
  const plan = await exportServerDrafts(templates);
  if (plan.published !== false || plan.count !== templates.length || !Number.isInteger(plan.removal_count) ||
      plan.removal_count < 0 || (plan.requires_new_file !== undefined && typeof plan.requires_new_file !== 'boolean') || !plan.sourceText?.trim() || !plan.filename?.endsWith('.zs')) {
    throw new Error('Сервер не подтвердил корректный план выгрузки. Файл не создан.');
  }
  return plan;
}

export function cloudDraftExportMode(plan: DraftExportPlan): 'fail' | 'append' {
  return plan.requires_new_file || plan.removal_count > 0 ? 'fail' : 'append';
}

/** Ensure confirmation always applies to the actual verified script. */
export function sameDraftExportPlan(before: DraftExportPlan, after: DraftExportPlan) {
  return before.sourceText === after.sourceText && before.count === after.count && before.removal_count === after.removal_count && cloudDraftExportMode(before) === cloudDraftExportMode(after);
}
