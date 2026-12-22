import type { CellValue, RecipeView } from '../../types';
import { matrixForRecipeSource, type RecipeBindingMode } from './recipeMatrix';
import { normalizeRecipeIngredientRaw } from './recipeIngredientRaw';

export function parseItemRaw(raw: string): { key: string; wildcardMeta: boolean; meta: number | null } | null {
  const match = raw.trim().replace(/\s*\*\s*(?:[1-9]|[1-5]\d|6[0-4])$/, '').match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>(?:\.withTag\(([\s\S]*)\))?$/);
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

export function cubeRemoveStatement(outputRaw: string): string {
  const raw = normalizeRecipeIngredientRaw(outputRaw).match(/^<[^>]+>/)?.[0];
  if (!raw) throw new Error('Гиперкуб: укажите корректный предмет на выходе');
  return `mods.cubixhypercube.CubeWorkbench.remove(${raw});`;
}

export function serializeEditorRecipe(
  recipe: RecipeView, matrix: CellValue[][], outputRaw: string,
  recipeBindingMode: RecipeBindingMode, removeTemplate: string | null | undefined
): string {
  function outputWithAmount(raw: string, amount: number | undefined, max = 64): string {
    const base = raw.replace(/\s*\*\s*\d+\s*$/s, '').trim();
    const legacyAmount = Number(raw.match(/\*\s*(\d+)\s*$/)?.[1]) || 1;
    const safeAmount = Math.max(1, Math.min(max, Math.trunc(Number(amount ?? legacyAmount) || 1)));
    return safeAmount > 1 ? `${base} * ${safeAmount}` : base;
  }
  function outputRawWithMeta(meta: string): string {
    const scriptOutputRaw = normalizeRecipeIngredientRaw(outputRaw);
    const token = scriptOutputRaw.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::[0-9*]+)?>/);
    return token ? `<${token[1]}:${meta}>` : scriptOutputRaw;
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
    // Hypercube has its own removal API. Do not emit a generic CraftTweaker
    // recipes.remove (or shaped/shapeless removal) for a cube recipe.
    if (recipe.recipe_type === 'hypercube') {
      return cubeRemoveStatement(outputRaw);
    }
    const matrixSource = renderSourceMatrix();
    const ingredients = `[${matrix.flat().filter((cell): cell is string => Boolean(cell && cell !== 'null')).map((cell) => normalizeRecipeIngredientRaw(cell)).join(', ')}]`;
    const rendered = normalized
      .split('{output_wildcard}').join(outputRawWithMeta('*'))
      .split('{output_meta0}').join(outputRawWithMeta('0'))
      .split('{output}').join(normalizeRecipeIngredientRaw(outputRaw).replace(/\s*\*\s*\d+\s*$/, ''))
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
    const rendered = `recipes.addShapeless(${outputWithAmount(scriptOutputRaw, recipe.output_amount)}, [${ingredients.join(', ')}]);`;
    return `${removeLine ? `${removeLine}\n` : ''}${rendered}\n`;
  }
  if (recipe.recipe_type === 'hypercube') {
    if (matrix.length !== 18 || matrix.some(row => row.length !== 3)) throw new Error('Гиперкуб требует 6 граней 3×3');
    const faces = ['front', 'back', 'left', 'right', 'top', 'bottom'].map((face, i) => {
      const rows = matrix.slice(i * 3, i * 3 + 3).map(row =>
        '[' + row.map(cell => normalizeRecipeIngredientRaw(cell, true) || 'null').join(', ') + ']');
      return '  // ' + face + '\n  [' + rows.join(',\n   ') + ']';
    });
    return (removeLine ? removeLine + '\n' : '') + 'mods.cubixhypercube.CubeWorkbench.addRecipe(' +
      outputWithAmount(scriptOutputRaw, recipe.output_amount) + ', [\n' + faces.join(',\n') + '\n], ' + (recipe.cube_parameter ?? 0) +
      (recipe.cube_rotatable ? ', true' : '') + ');\n';
  }
  if (recipe.recipe_type === 'cubixcraft_shaped') {
    const outputStack = outputRaw.match(/^(.*?)(?:\s*\*\s*(\d+))\s*$/s);
    const outputBase = outputStack?.[1]?.trim() || outputRaw;
    const sourceMatrix = matrixForRecipeSource(matrix, recipe.recipe_type, 'strict');
    const rows = Array.from({ length: 9 }, (_, row) => {
      const cells = Array.from({ length: 9 }, (_, col) => normalizeRecipeIngredientRaw(sourceMatrix[row]?.[col] ?? '', true) || 'null');
      return `  [${cells.join(', ')}]`;
    });
    const outputAmount = Math.max(1, Math.min(1_000_000_000, Math.trunc(recipe.output_amount ?? (Number(outputStack?.[2]) || 1))));
    const normalizedOutput = normalizeRecipeIngredientRaw(outputBase, true);
    const outputWithAmount = outputAmount === 1 ? normalizedOutput : `${normalizedOutput} * ${outputAmount}`;
    const marker = recipe.preferred ? '// CubixRecipes:preferred\n' : '';
    const group = JSON.stringify((recipe.recipe_group ?? 'common').trim() || 'common');
    return `${marker}mods.cubixcraft.Astral.addRecipe(${group}, ${outputWithAmount}, [\n${rows.join(',\n')}\n]);\n`;
  }
  const call = recipe.recipe_type === 'avaritia_extreme_shaped'
    ? 'mods.avaritia.ExtremeCrafting.addShaped'
    : 'recipes.addShaped';
  const rendered = `${call}(${outputWithAmount(scriptOutputRaw, recipe.output_amount)}, ${renderSourceMatrix()});`;
  return `${removeLine ? `${removeLine}\n` : ''}${rendered}\n`;
}
