import { test, expect } from 'vitest';
import type { RecipeView } from '../../types';
import { serializeEditorRecipe, parseItemRaw } from './serializeEditorRecipe';
import { resizeMatrix, recipeTypeFromCraftMode } from './recipeMatrix';

test('cube preserves every coordinate, stack counts and output', () => {
  const matrix = resizeMatrix([], 18);
  expect(matrix).toHaveLength(18);
  expect(matrix.flat()).toHaveLength(54);
  expect(recipeTypeFromCraftMode('shaped', 18)).toBe('hypercube');
  matrix[0][0] = '<IC2:itemBatCrystal:1>.withTag({charge: 22}) * 64';
  matrix[17][2] = '<minecraft:clay> * 2';
  const script = serializeEditorRecipe({recipe_type:'hypercube',cube_parameter:37} as RecipeView, matrix, '<IC2:blockAlloy> * 16', 'soft', null);
  expect(script).toContain('CubeWorkbench.addRecipe(<IC2:blockAlloy> * 16, [');
  expect(script).toContain('<IC2:itemBatCrystal:*> * 64');
  expect(script.match(/null/g)).toHaveLength(52);
  expect(script.match(/\/\/ \w+/g)).toEqual(['front','back','left','right','top','bottom'].map(x=>'// '+x));
  expect(script.trim()).toMatch(/clay> \* 2\]\]\s*\], 37\);$/);
  expect(parseItemRaw('<IC2:blockAlloy> * 16')).toBeTruthy();
});
