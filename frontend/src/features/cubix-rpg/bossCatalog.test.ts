import { describe, expect, test } from 'vitest';
import { cubixBosses, filterCubixBosses } from './bossCatalog';

describe('CubixRPG source snapshot', () => {
  test('preserves the displayed order, exact registry IDs, and tier counts', () => {
    expect(cubixBosses).toHaveLength(16);
    expect(cubixBosses.map(b => b.rank)).toEqual(Array.from({ length: 16 }, (_, index) => index + 1));
    expect(new Set(cubixBosses.map(b => b.entityId)).size).toBe(16);
    expect(filterCubixBosses('', 'ordinary')).toHaveLength(7);
    expect(filterCubixBosses('', 'epic')).toHaveLength(5);
    expect(filterCubixBosses('', 'highest')).toHaveLength(4);
    expect(cubixBosses[15]).toMatchObject({
      name: 'Повелитель плети', entityId: 'cubixrpg.EntityLordOfScourge', health: 500000,
      defense: { physical: 98, projectile: 85, magic: 95 }, damage: { melee: 2500, ranged: 0 }, gameExperience: 50000
    });
    expect(cubixBosses[0].entityId).toBe('cubixrpg.EntityLesnoeOpudalo');
  });
  test('does not convert missing XP or partially visible ritual lists to complete data', () => {
    expect(cubixBosses.filter(b => b.gameExperience === null).map(b => b.rank)).toEqual([1, 2, 3, 5, 12]);
    expect(cubixBosses[3].ritual).toMatchObject({ coverage: 'partial', overWater: true });
    expect(cubixBosses[3].ritual.materials).toEqual([{ material: 'chiseledBricks', amount: 12 }, { material: 'redstone', amount: 28 }]);
    expect(cubixBosses[5].ritual.materials).toContainEqual({ material: 'witherSkull', amount: 4 });
    expect(cubixBosses[6].ritual.materials).toContainEqual({ material: 'witherSkull', amount: 8 });
    for (const b of cubixBosses) {
      expect(b.health).toBeGreaterThan(0);
      for (const value of Object.values(b.defense)) expect(value).toBeGreaterThanOrEqual(0), expect(value).toBeLessThanOrEqual(100);
    }
  });
  test('filters by exact ID and Russian names without breaking compendium order', () => {
    expect(filterCubixBosses(' entitylordofscourge ', 'all').map(b => b.rank)).toEqual([16]);
    expect(filterCubixBosses('осквернённая', 'ordinary').map(b => b.rank)).toEqual([7]);
    expect(filterCubixBosses('lordofscourge', 'ordinary')).toEqual([]);
  });
});
