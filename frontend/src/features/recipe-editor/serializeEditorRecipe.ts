import type { CellValue, RecipeView } from '../../types';
import { matrixForRecipeSource, type RecipeBindingMode } from './recipeMatrix';
import { normalizeRecipeIngredientRaw } from './recipeIngredientRaw';

export function parseItemRaw(raw: string): { key: string; wildcardMeta: boolean; meta: number | null } | null {
  const match = raw.trim().match(/^<([a-zA-Z0-9_.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?$/);
  if (!match) return null;
  const rawMeta = (match[2] ?? '').toLowerCase();
  if (rawMeta === '*') {
    return { key: match[1].toLowerCase(), wildcardMeta: true, meta: null };
  }
  if (!rawMeta) {
    return { key: match[1].toLowerCase(), wildcardMeta: false, meta: 0 };
  }
  const parsedMeta = Number.parseInt(rawMeta, 10);
  if (Number.isNaN(parsedMeta)) {
    return { key: match[1].toLowerCase(), wildcardMeta: false, meta: 0 };
  }
  return { key: match[1].toLowerCase(), wildcardMeta: false, meta: parsedMeta };
}

export function serializeEditorRecipe(
  recipe: RecipeView, matrix: CellValue[][], outputRaw: string,
  recipeBindingMode: RecipeBindingMode, removeTemplate: string | null | undefined
): string {
  function outputRawWithMeta(meta: string): string {
    const scriptOutputRaw = normalizeRecipeIngredientRaw(outputRaw);
    const parsed = parseItemRaw(scriptOutputRaw);
    return parsed ? `<${parsed.key}:${meta}>` : scriptOutputRaw;
  }

  function renderSourceMatrix(): string {
    const sourceMatrix = matrixForRecipeSource(matrix, recipe.recipe_type, recipeBindingMode);
    const rows = sourceMatrix
      .map((row, index) => `  [${row.map((cell) => normalizeRecipeIngredientRaw(cell) || 'null').join(', ')}]${index < sourceMatrix.length - 1 ? ',' : ''}`)
      .join('\n');
    return `[\n${rows}\n]`;
  }

  function renderRemoveTemplate(template: string | null | undefined): string {
    const normalized = (template ?? '').trim();
    if (!normalized || normalized === 'none') return '';
    const matrixSource = renderSourceMatrix();
    const ingredients = `[${matrix.flat().filter((cell): cell is string => Boolean(cell && cell !== 'null')).map((cell) => normalizeRecipeIngredientRaw(cell)).join(', ')}]`;
    const rendered = normalized
      .split('{output_wildcard}').join(outputRawWithMeta('*'))
      .split('{output_meta0}').join(outputRawWithMeta('0'))
      .split('{output}').join(normalizeRecipeIngredientRaw(outputRaw))
      .split('{matrix}').join(matrixSource)
      .split('{ingredients}').join(ingredients);
    return rendered.endsWith(';') ? rendered : `${rendered};`;
  }

  const removeLine = renderRemoveTemplate(removeTemplate);
  const scriptOutputRaw = normalizeRecipeIngredientRaw(outputRaw);
  if (recipe.recipe_type === 'ct_shapeless') {
    const ingredients = matrix.flat()
      .filter((cell): cell is string => Boolean(cell && cell !== 'null'))
      .map((cell) => normalizeRecipeIngredientRaw(cell));
    const rendered = `recipes.addShapeless(${scriptOutputRaw}, [${ingredients.join(', ')}]);`;
    return `${removeLine ? `${removeLine}\n` : ''}${rendered}\n`;
  }
  const call = recipe.recipe_type === 'avaritia_extreme_shaped'
    ? 'mods.avaritia.ExtremeCrafting.addShaped'
    : 'recipes.addShaped';
  const rendered = `${call}(${scriptOutputRaw}, ${renderSourceMatrix()});`;
  return `${removeLine ? `${removeLine}\n` : ''}${rendered}\n`;
}
