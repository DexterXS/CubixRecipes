/** Read-only snapshot transcribed from the CubixRPG in-game compendium on 2026-12-23.
 * Entity IDs were matched with cae_spawners_gameplay.cfg. This is not a live
 * entity registry or a loot table. Null means the value was not legible/visible.
 */
export const CUBIX_RPG_SNAPSHOT_DATE = '2026-12-23';
export const bossTiers = ['ordinary', 'epic', 'highest'] as const;
export type BossTier = typeof bossTiers[number];
export type RitualMaterial = 'chiseledBricks' | 'redstone' | 'enchantingTable' | 'stoneWall' | 'witherSkull';
export type Ritual = {
  materials: readonly { material: RitualMaterial; amount: number }[];
  coverage: 'visible-list' | 'partial';
  overWater?: boolean;
};
export type CubixBoss = {
  rank: number;
  name: string;
  entityId: `cubixrpg.${string}`;
  tier: BossTier;
  health: number;
  defense: { physical: number; projectile: number; magic: number };
  damage: { melee: number; ranged: number };
  detectionRadius: number;
  gameExperience: number | null;
  ritual: Ritual;
};

function ritual(bricks: number, dust?: number, table?: number, wall?: number, skull?: number, partial = false, overWater = false): Ritual {
  const values: readonly [RitualMaterial, number | undefined][] = [
    ['chiseledBricks', bricks], ['redstone', dust], ['enchantingTable', table], ['stoneWall', wall], ['witherSkull', skull]
  ];
  return {
    materials: values.flatMap(([material, amount]) => amount === undefined ? [] : [{ material, amount }]),
    coverage: partial ? 'partial' : 'visible-list',
    ...(overWater ? { overWater: true } : {})
  };
}

function boss(rank: number, name: string, entity: string, tier: BossTier, health: number,
  defense: readonly [number, number, number], damage: readonly [number, number], detectionRadius: number,
  gameExperience: number | null, summonRitual: Ritual): CubixBoss {
  return {
    rank, name, entityId: `cubixrpg.${entity}`, tier, health,
    defense: { physical: defense[0], projectile: defense[1], magic: defense[2] },
    damage: { melee: damage[0], ranged: damage[1] }, detectionRadius, gameExperience, ritual: summonRitual
  };
}

/** Preserve compendium order (weakest → strongest); do not infer it from HP. */
export const cubixBosses: readonly CubixBoss[] = [
  boss(1, 'Лесное опудало', 'EntityLesnoeOpudalo', 'ordinary', 30000, [85, 30, 40], [15, 0], 25, null, ritual(8, 28, 1)),
  boss(2, 'Болезненная порча', 'EntityPainfulSpoilage', 'ordinary', 20000, [95, 100, 30], [30, 0], 15, null, ritual(12, 28, 1, 4)),
  boss(3, 'Блуждающий дух', 'EntityWalkSpirit', 'ordinary', 40000, [10, 25, 85], [50, 50], 25, null, ritual(12, 28, 1, 4)),
  boss(4, 'Русалка', 'EntityMermaid', 'ordinary', 15000, [45, 60, 60], [25, 0], 35, 9000, ritual(12, 28, undefined, undefined, undefined, true, true)),
  boss(5, 'Древесный дух', 'EntityWoodSpirit', 'ordinary', 45000, [95, 70, 45], [80, 40], 25, null, ritual(12, 28, 1, 4)),
  boss(6, 'Эндер-охотник', 'EntityEnderHunter', 'ordinary', 50000, [50, 100, 50], [120, 0], 35, 12000, ritual(12, 28, 1, 8, 4)),
  boss(7, 'Оскверненная банши', 'EntityDefiledBanshee', 'ordinary', 25000, [25, 40, 80], [80, 0], 30, 15000, ritual(12, 28, 1, 8, 8)),
  boss(8, 'Оскверненный механический голем', 'EntityDefiledMechanicalGolem', 'epic', 50000, [90, 90, 90], [250, 0], 15, 17000, ritual(8, 28, 1)),
  boss(9, 'Пустынный скиталец', 'EntityDesertWanderer', 'epic', 20000, [45, 95, 25], [190, 0], 35, 20000, ritual(12, 28, undefined, undefined, undefined, true)),
  boss(10, 'Огненный аспект', 'EntityFieryAspect', 'epic', 45000, [99, 70, 50], [5, 45], 25, 25000, ritual(12, 28, 1, 4)),
  boss(11, 'Вездесущее око', 'EntityOmnipresentOko', 'epic', 100000, [10, 100, 80], [0, 0], 35, 30000, ritual(12, 28, 1, 4)),
  boss(12, 'Страж', 'EntityGuardian', 'epic', 50000, [90, 60, 30], [300, 150], 20, null, ritual(8, 28, 1)),
  boss(13, 'Испепелитель', 'EntityAshBearer', 'highest', 140000, [99, 100, 80], [800, 0], 45, 50000, ritual(12, undefined, undefined, undefined, undefined, true)),
  boss(14, 'Надзиратель', 'EntityWarden', 'highest', 150000, [95, 65, 25], [1800, 0], 45, 50000, ritual(12, undefined, undefined, undefined, undefined, true)),
  boss(15, 'Полтергейст', 'EntityPoltergeist', 'highest', 240000, [85, 100, 100], [1200, 0], 40, 50000, ritual(8, undefined, undefined, undefined, undefined, true)),
  boss(16, 'Повелитель плети', 'EntityLordOfScourge', 'highest', 500000, [98, 85, 95], [2500, 0], 45, 50000, ritual(12, 28, 1, undefined, undefined, true))
];

export function filterCubixBosses(query: string, tier: BossTier | 'all'): CubixBoss[] {
  const normalize = (text: string) => text.toLowerCase().replace(/ё/g, 'е').trim();
  const needle = normalize(query);
  return cubixBosses.filter(entry =>
    (tier === 'all' || entry.tier === tier) && (!needle || normalize(`${entry.name} ${entry.entityId}`).includes(needle))
  );
}
