import { expect, test } from 'vitest';
import type { RecipeView } from '../../types';
import { serializeEditorRecipe } from './serializeEditorRecipe';

test.each(['ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped'])('regenerates edited %s without live charge', (recipe_type) => {
  const recipe: RecipeView = {
    recipe_uid: 'draft', recipe_type, grid_w: 2, grid_h: 1, output: { raw: '<demo:out>' },
    matrix: [[{ raw: '<demo:old>' }]], source: { kind: 'local_draft' }
  };
  const matrix = [['<IC2:itemBatCrystal:1>.withTag({charge:1000000.0d})', '<demo:new>.withTag({color:3})']];
  const source = serializeEditorRecipe(recipe, matrix, recipe.output.raw, 'soft', 'recipes.remove({output});');
  expect(source).toContain('recipes.remove(<demo:out>);');
  expect(source).toContain('<IC2:itemBatCrystal:*>');
  expect(source).toContain('<demo:new>.withTag({color:3})');
  expect(source).not.toMatch(/charge|demo:old/);
});
