import { expect, test } from 'vitest';
import { buildPublishedVariantFile, extractVariantBlocks } from './variantFile';

const r = (out: string) => `mods.cubixcraft.Astral.addRecipe("common", <demo:${out}> * 4, [[<demo:in>]]);`;
test('replaces only actual top-level CubixCraft recipes, leaves all other bytes intact', () => {
  const prefix = '// ' + r('example') + '\n/* ' + r('comment') + ' */\n';
  const ordinary = 'recipes.addShaped(<demo:other>, [[<demo:in>]]);\n';
  const old = prefix + '// CubixRecipes:preferred\n' + r('old') + '\n' + ordinary + r('second') + '\n// tail';
  const blocks = extractVariantBlocks(old);
  expect(blocks.map(x => x.output)).toEqual(['<demo:old>', '<demo:second>']);
  expect(blocks[0].source.startsWith('// CubixRecipes:preferred')).toBe(true);
  expect(buildPublishedVariantFile(old, [r('new')])).toBe(prefix + r('new') + '\n' + ordinary + '\n// tail');
});
test('refuses scripts containing executable logic around calls and bad variant payloads', () => {
  expect(() => buildPublishedVariantFile('if (enabled) {\n' + r('conditional') + '\n}', [r('other')])).toThrow();
  expect(() => buildPublishedVariantFile(r('old'), [r('new') + '\nrecipes.remove(<demo:other>);'])).toThrow();
  expect(() => buildPublishedVariantFile(r('old'), [r('new').slice(0, -1)])).toThrow();
});
