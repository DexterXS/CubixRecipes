import { describe, expect, test } from 'vitest';

import { normalizeRecipeIngredientRaw } from './recipeIngredientRaw';

describe('normalizeRecipeIngredientRaw', () => {
  test('removes mutable energy NBT and accepts every metadata variant', () => {
    const raw = '<IC2:itemBatCrystal:1>.withTag({charge:1000000.0d})';

    expect(normalizeRecipeIngredientRaw(raw)).toBe('<IC2:itemBatCrystal:*>');
  });

  test('recognizes different energy storage field names', () => {
    const raw = '<EnderIO:itemCapacitor:1>.withTag({type:"SIMPLE",storedEnergyRF:1000000})';

    expect(normalizeRecipeIngredientRaw(raw)).toBe('<EnderIO:itemCapacitor:*>');
  });

  test('recognizes RF and EU energy fields', () => {
    const raw = '<energyadditions:energyCell>.withTag({rfenergy:500000000,euenergy:500000000})';

    expect(normalizeRecipeIngredientRaw(raw)).toBe('<energyadditions:energyCell:*>');
  });

  test('preserves non-energy NBT ingredients', () => {
    const raw = '<minecraft:enchanted_book>.withTag({StoredEnchantments:[{lvl:3 as short,id:35 as short}]})';

    expect(normalizeRecipeIngredientRaw(raw)).toBe(raw);
  });

  test('sanitizes every top-level alternative and keeps quantities/modifiers', () => {
    const raw = '<IC2:itemBatCrystal:1>.withTag({charge:1000,display:{Name:"A|B"}}).reuse() * 2 | <minecraft:iron_ingot> * 3';

    expect(normalizeRecipeIngredientRaw(raw)).toBe(
      '<IC2:itemBatCrystal:*>.withTag({display:{Name:"A|B"}}).reuse() * 2 | <minecraft:iron_ingot> * 3'
    );
  });

  test('does not split a pipe embedded in quoted NBT', () => {
    const raw = '<minecraft:written_book>.withTag({title:"a|b",pages:["one|two"]})';

    expect(normalizeRecipeIngredientRaw(raw)).toBe(raw);
  });

  test('keeps a pipe in a ProjectRed registry id and still splits real alternatives', () => {
    const raw = '<ProjRed|Core:projectred.plate>.reuse() | <minecraft:iron_ingot>';
    expect(normalizeRecipeIngredientRaw(raw)).toBe(raw);
  });
});
