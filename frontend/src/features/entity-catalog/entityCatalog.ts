import { cubixBosses } from '../cubix-rpg/bossCatalog';

export const entityCategories = ['dragons', 'bosses', 'mobs', 'other'] as const;
export type EntityCategory = typeof entityCategories[number];
export type EntitySource = 'spawnerBlacklist' | 'battlePass';
export type EntityReference = {
  entityId: string;
  category: EntityCategory;
  name: { ru: string; en: string };
  mod: string | null;
  source: EntitySource;
};

/** Verified spelling from the supplied config and prior Battle Pass snapshots.
 * Names are display descriptions, not an asserted game localization. Entries
 * do not imply the entity is currently spawnable or enabled on either server.
 */
function reference(entityId: string, category: EntityCategory, ru: string, en: string, mod: string | null, source: EntitySource): EntityReference {
  return { entityId, category, name: { ru, en }, mod, source };
}
const minecraft = 'Minecraft 1.7.10';
const config = 'spawnerBlacklist';
const pass = 'battlePass';
export const entityReferences: readonly EntityReference[] = [
  reference('EnderDragon', 'dragons', 'Дракон Края', 'Ender Dragon', minecraft, config),
  reference('DraconicEvolution.EnderDragon', 'dragons', 'Дракон Края (Draconic Evolution)', 'Ender Dragon (Draconic Evolution)', 'DraconicEvolution', config),
  reference('DraconicEvolution.ChaosGuardian', 'dragons', 'Страж хаоса', 'Chaos Guardian', 'DraconicEvolution', config),
  reference('draconicrevolt.der_orichalcum_dragon', 'dragons', 'Орихалковый дракон', 'Orichalcum Dragon', 'draconicrevolt', config),
  reference('draconicrevolt.der_chaotic_dragon', 'dragons', 'Хаотический дракон', 'Chaotic Dragon', 'draconicrevolt', config),
  reference('draconicrevolt.der_demonic_dragon', 'dragons', 'Демонический дракон', 'Demonic Dragon', 'draconicrevolt', config),
  reference('draconicrevolt.der_crystal_dragon', 'dragons', 'Кристальный дракон', 'Crystal Dragon', 'draconicrevolt', config),
  reference('WitherBoss', 'bosses', 'Иссушитель', 'Wither', minecraft, pass),
  reference('Spider', 'mobs', 'Паук', 'Spider', minecraft, pass),
  reference('Creeper', 'mobs', 'Крипер', 'Creeper', minecraft, pass),
  reference('Skeleton', 'mobs', 'Скелет', 'Skeleton', minecraft, pass),
  reference('Zombie', 'mobs', 'Зомби', 'Zombie', minecraft, pass),
  reference('PigZombie', 'mobs', 'Зомби-свиночеловек', 'Zombie Pigman', minecraft, pass),
  reference('Enderman', 'mobs', 'Эндермен', 'Enderman', minecraft, pass),
  reference('Blaze', 'mobs', 'Ифрит', 'Blaze', minecraft, pass),
  reference('Witch', 'mobs', 'Ведьма', 'Witch', minecraft, pass),
  reference('Pig', 'mobs', 'Свинья', 'Pig', minecraft, pass),
  reference('Sheep', 'mobs', 'Овца', 'Sheep', minecraft, pass),
  reference('Cow', 'mobs', 'Корова', 'Cow', minecraft, pass),
  reference('Chicken', 'mobs', 'Курица', 'Chicken', minecraft, pass),
  reference('Squid', 'mobs', 'Спрут', 'Squid', minecraft, pass),
  reference('VillagerGolem', 'mobs', 'Железный голем', 'Iron Golem', minecraft, pass),
  reference('SnowMan', 'mobs', 'Снежный голем', 'Snow Golem', minecraft, pass),
  reference('EntityHorse', 'mobs', 'Лошадь', 'Horse', minecraft, config),
  reference('Thaumcraft.Pech', 'mobs', 'Пех', 'Pech', 'Thaumcraft', config),
  reference('cubixcustomization.EntityPlayerPet', 'other', 'Питомец игрока', 'Player pet', 'cubixcustomization', config),
  reference('cubixcustomization.EntityPlayerPetFlying', 'other', 'Летающий питомец игрока', 'Flying player pet', 'cubixcustomization', config),
  reference('customnpcs.CustomNpc', 'other', 'Пользовательский NPC', 'Custom NPC', 'customnpcs', config),
  reference('testdummy.Dummy', 'other', 'Тренировочный манекен', 'Test dummy', 'testdummy', config),
  reference('cubix_custom_ai.EntityPet', 'other', 'Питомец (Cubix AI)', 'Pet (Cubix AI)', 'cubix_custom_ai', config),
  reference('DragonMount', 'other', 'DragonMount', 'DragonMount', null, config),
  reference('Thaumcraft.Golem', 'other', 'Голем Thaumcraft', 'Thaumcraft Golem', 'Thaumcraft', config)
];

export function filterEntityReferences(category: EntityCategory, query = ''): EntityReference[] {
  const normalize = (value: string) => value.toLowerCase().replace(/ё/g, 'е').trim();
  const needle = normalize(query);
  return entityReferences.filter(entity => entity.category === category && (!needle || normalize(`${entity.name.ru} ${entity.name.en} ${entity.entityId} ${entity.mod ?? ''}`).includes(needle)));
}

export function entityCategoryCount(category: EntityCategory): number {
  return filterEntityReferences(category).length + (category === 'bosses' ? cubixBosses.length : 0);
}
