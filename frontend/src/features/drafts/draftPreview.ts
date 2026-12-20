import type { RecipeDraftTemplate } from '../../types';

export type DraftPreviewMatrix = RecipeDraftTemplate['recipe']['matrix'];

export function cloneDraftPreviewMatrix(matrix: DraftPreviewMatrix): DraftPreviewMatrix {
  return matrix.map((row) => row.map((cell) => ({ ...cell })));
}

export function updateDraftPreviewCell(matrix: DraftPreviewMatrix | null, row: number, col: number, raw: string): DraftPreviewMatrix | null {
  if (!matrix?.[row]?.[col]) return matrix;
  return matrix.map((currentRow, rowIndex) => rowIndex === row
    ? currentRow.map((cell, colIndex) => colIndex === col ? { ...cell, raw, resolution: null } : cell)
    : currentRow);
}
