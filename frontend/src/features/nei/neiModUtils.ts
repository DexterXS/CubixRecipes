export type NeiModEntryLike = {
  key: string;
  displayRu?: string | null;
  displayEn?: string | null;
};

const modDisplayNames = new Map([
  ['minecraft', 'Minecraft'],
  ['ic2', 'IndustrialCraft 2'],
  ['appliedenergistics2', 'Applied Energistics 2'],
  ['thermalexpansion', 'Thermal Expansion'],
  ['draconicevolution', 'Draconic Evolution']
]);

/**
 * Keep namespace extraction in one place for both grouping and filtering.
 * Item keys may arrive as a raw `<modid:item>` value or as a plain key.
 */
export function normalizeModId(key: string): string {
  const value = key.trim().toLowerCase().replace(/^<+/, '').split('>', 1)[0].trim();
  return value.split(':', 1)[0] || 'unknown';
}

export function compareGroupIds(left: string, right: string): number {
  if (left === right) return 0;
  if (left === 'minecraft') return -1;
  if (right === 'minecraft') return 1;
  return left < right ? -1 : 1;
}

export function getModDisplayName(id: string): string {
  return modDisplayNames.get(id) ?? (id.charAt(0).toUpperCase() + id.slice(1));
}

/**
 * Search text intentionally removes spaces, hyphens, and underscores so that
 * `Applied Energistics`, `appliedenergistics2`, and common namespace spelling
 * variants remain discoverable without maintaining a large alias dictionary.
 */
export function normalizeModSearchText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

export function modSearchText(id: string, displayName: string): string {
  return normalizeModSearchText(`${id} ${displayName}`);
}

export function entryModId<T extends NeiModEntryLike>(entry: T): string {
  return normalizeModId(entry.key);
}
