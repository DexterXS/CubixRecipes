import { describe, expect, test } from 'vitest';
import { matchItemPrice, validateItemPricesPayload } from './itemPrices';

const rules = [
  { registryName: 'demo:ore', flags: [], price: 1 },
  { registryName: 'demo:ore', flags: ['META' as const], meta: 2, price: 3 },
  { registryName: 'demo:ore', flags: ['META' as const], meta: 2, price: 4 }
];

describe('item price matching', () => {
  test('prefers metadata rules over a registry fallback', () => {
    expect(matchItemPrice('<demo:ore:2>', rules).status).toBe('ambiguous');
    expect(matchItemPrice('<demo:ore:1>', rules)).toMatchObject({ status: 'exact', price: 1 });
  });

  test('does not guess when NBT does not match exactly', () => {
    expect(matchItemPrice('<demo:ore>.withTag({Energy:1})', [{ registryName: 'demo:ore', flags: ['NBT'], nbt: '{Energy:2}', price: 5 }])).toMatchObject({ status: 'uncertain' });
  });

  test('canonicalizes harmless SNBT formatting but keeps equal-specificity conflicts ambiguous', () => {
    expect(matchItemPrice('<demo:ore>.withTag({ uid: "ETH", })', [{ registryName: 'demo:ore', flags: ['NBT'], nbt: '{uid:"ETH"}', price: 0.0025 }])).toMatchObject({ status: 'exact', price: 0.0025 });
    expect(matchItemPrice('<energyadditions:energyaxe>', [
      { registryName: 'energyadditions:energyaxe', flags: [], price: 2500 },
      { registryName: 'energyadditions:energyaxe', flags: [], price: 3000 }
    ])).toMatchObject({ status: 'ambiguous' });
  });

  test('validates the supplied server format', () => {
    expect(validateItemPricesPayload({ successful: true, data: { prices: [{ registryName: 'demo:ore', price: 2, flags: [] }] } })).toMatchObject({ ok: true });
    expect(validateItemPricesPayload({ data: { prices: [{ registryName: '', price: 2 }] } }).ok).toBe(false);
  });
});
