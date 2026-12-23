import type { ModIconAdminStatus, ModIconAtlasManifest } from '../../types';

type CatalogEntry = { key: string; meta: number; raw?: string };
const badQuality = new Set(['question', 'empty', 'invalid', 'missing_texture_icon', 'transparent_icon', 'empty_or_black_icon', 'unsupported_icon', 'no_icon_file']);

// Compare mod namespaces, not item counts or exact item imagery. NBT variants
// share an icon and therefore count once per registry/meta for prioritization.
export function missingModIcons(catalog: readonly CatalogEntry[], manifest: ModIconAtlasManifest | null, status: ModIconAdminStatus | null) {
  if (!catalog.length || (!manifest && !status)) return null;
  const mods = new Map<string, { id: string; variants: Set<string> }>();
  for (const item of catalog) {
    const split = item.key.indexOf(':');
    if (split <= 0) continue;
    const key = item.key.toLowerCase(), normalized = key.slice(0, split);
    if (normalized === 'ore') continue;
    const id = item.raw?.match(/^<([^:>]+):/)?.[1] ?? item.key.slice(0, split);
    const mod = mods.get(normalized) ?? { id, variants: new Set<string>() };
    mod.variants.add(`${key}:${item.meta}`);
    mods.set(normalized, mod);
  }
  const covered = new Set<string>();
  for (const entry of [...Object.values(manifest?.entries.x32 ?? {}), ...Object.values(manifest?.entries.x256 ?? {})]) {
    if (entry.modid && !badQuality.has(entry.quality ?? '')) covered.add(entry.modid.toLowerCase());
  }
  const archives = new Set((status?.archives ?? manifest?.archives ?? []).flatMap(archive => {
    const match = archive.name.match(/^(.+)_x(?:32|256)\.zip$/i);
    return match ? [match[1].toLowerCase()] : [];
  }));
  const missing = [...mods.entries()].filter(([id]) => !covered.has(id)).map(([id, mod]) => ({
    id: mod.id, variants: mod.variants.size, archivePresent: archives.has(id)
  })).sort((a,b) => b.variants-a.variants || a.id.localeCompare(b.id));
  return { totalMods: mods.size, coveredMods: mods.size-missing.length, missing };
}
