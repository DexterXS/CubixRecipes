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

test('serializes CubixCraft as a grouped 9x9 recipe with preferred marker and output amount', () => {
  const recipe: RecipeView = {
    recipe_uid: 'cubix', recipe_type: 'cubixcraft_shaped', grid_w: 9, grid_h: 9,
    recipe_group: 'resonant', preferred: true, output_amount: 128,
    output: { raw: '<demo:out>' }, matrix: [[{ raw: '<demo:old>' }]], source: { kind: 'local_draft' }
  };
  const source = serializeEditorRecipe(recipe, [[ '<demo:stone>*4' ]], recipe.output.raw, 'strict', null);
  expect(source).toContain('// CubixRecipes:preferred');
  expect(source).toContain('mods.cubixcraft.Astral.addRecipe("resonant", <demo:out> * 128');
  expect(source).toContain('<demo:stone> * 4');
  expect(source).toContain('[null, null, null, null, null, null, null, null, null]');
});

test.each(['ct_shaped', 'ct_shapeless', 'avaritia_extreme_shaped'])('serializes %s output amount without duplicating raw quantity', (recipe_type) => {
  const recipe: RecipeView = {
    recipe_uid: 'qty', recipe_type, grid_w: 3, grid_h: 3, output_amount: 4,
    output: { raw: '<demo:planks>' }, matrix: [[{ raw: '<demo:log>' }]], source: { kind: 'local_draft' }
  };
  const source = serializeEditorRecipe(recipe, [['<demo:log>']], '<demo:planks> * 4', 'soft', null);
  expect(source).toContain('<demo:planks> * 4');
  expect(source).not.toContain('<demo:planks> * 4 * 4');
});

test('preserves legacy output stack quantity and removes by base item', () => {
  const recipe: RecipeView = {
    recipe_uid: 'legacy', recipe_type: 'ct_shaped', grid_w: 3, grid_h: 3,
    output: { raw: '<ProjRed|Core:wire> * 16' }, matrix: [[{ raw: '<demo:log>' }]], source: { kind: 'local_draft' }
  };
  const source = serializeEditorRecipe(recipe, [['<demo:log>']], recipe.output.raw, 'soft', 'recipes.remove({output});');
  expect(source).toContain('recipes.remove(<ProjRed|Core:wire>);');
  expect(source).toContain('recipes.addShaped(<ProjRed|Core:wire> * 16,');
});

test('wildcard remove template preserves registered namespace case', () => {
  const recipe: RecipeView = {
    recipe_uid: 'legacy', recipe_type: 'ct_shaped', grid_w: 3, grid_h: 3, output_amount: 2,
    output: { raw: '<ProjRed|Core:wire:3>' }, matrix: [[{ raw: '<demo:log>' }]], source: { kind: 'local_draft' }
  };
  expect(serializeEditorRecipe(recipe, [['<demo:log>']], recipe.output.raw, 'soft', 'recipes.remove({output_wildcard});')).toContain('recipes.remove(<ProjRed|Core:wire:*>);');
});
