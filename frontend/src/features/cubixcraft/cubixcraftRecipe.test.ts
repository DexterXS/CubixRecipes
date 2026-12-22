import { describe, expect, it } from 'vitest';
import { parseCubixCraftCell, parseCubixCraftRecipes, serializeCubixCraftRecipe } from './cubixcraftRecipe';

describe('CubixCraft shaped recipe adapter', () => {
  it('keeps per-cell and output quantities within the game limit', () => {
    expect(parseCubixCraftCell('<minecraft:stone>*2000000')).toEqual({ raw: '<minecraft:stone>', amount: 2_000_000 });
  });

  it('does not split nested NBT commas while parsing a 9x9 grid', () => {
    const text = `// CubixRecipes:preferred\nmods.cubixcraft.Astral.addRecipe("chaos", <minecraft:diamond>*64, [\n      [<minecraft:stone>.withTag({foo:[1,2]}), null],\n      [null, <minecraft:iron_ingot>*3]\n    ]);`;
    const [recipe] = parseCubixCraftRecipes(text);
    expect(recipe.preferred).toBe(true);
    expect(recipe.group).toBe('chaos');
    expect(recipe.outputAmount).toBe(64);
    expect(recipe.matrix[0][0]?.raw).toContain('.withTag');
    expect(recipe.matrix[1][1]?.amount).toBe(3);
  });

  it('round-trips variants metadata and quantities', () => {
    const source = `mods.cubixcraft.Astral.addRecipe("common", <minecraft:diamond>*2, [[<minecraft:stone>*4]]);`;
    const [recipe] = parseCubixCraftRecipes(source);
    const serialized = serializeCubixCraftRecipe(recipe);
    const [roundTrip] = parseCubixCraftRecipes(serialized);
    expect(roundTrip).toMatchObject({ group: 'common', output: '<minecraft:diamond>', outputAmount: 2, preferred: false });
    expect(roundTrip.matrix[0][0]).toEqual({ raw: '<minecraft:stone>', amount: 4 });
  });
});

