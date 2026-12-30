import type { CSSProperties } from 'react';
import type { ItemPanelAtlas, ItemPanelAtlasEntry, ModIconAtlasEntry, ModIconAtlasManifest } from '../../types';
import { parseAtlasRaw, selectRankedAtlasCandidate } from './candidateSelector';
import { resolveAtlasPageUrl } from './atlasPageUrlResolver';
import { normalizeSpriteSourceRect, spriteStyle } from './spriteGeometry';
import type { AtlasCandidate, AtlasLookupInput, AtlasLookupOptions, AtlasResolvedIcon, AtlasV2CandidateRecord, AtlasV2Index, AtlasV2Page } from './types';

function revisionOf(value: string | undefined): string {
  return value ?? '';
}

function qualityOf(value: string | undefined): AtlasCandidate['quality'] {
  if (value === 'question' || value === 'missing_texture_icon') return 'question';
  if (value === 'empty' || value === 'transparent_icon' || value === 'empty_or_black_icon') return 'empty';
  if (value === 'invalid' || value === 'unsupported_icon' || value === 'no_icon_file') return 'invalid';
  return 'good';
}

function itemPanelCandidate(raw: string, entry: ItemPanelAtlasEntry, atlas: ItemPanelAtlas): AtlasCandidate {
  return {
    raw,
    key: entry.item_key.toLowerCase(),
    meta: entry.meta ?? 0,
    quality: qualityOf(entry.quality),
    source: entry.source === 'zip' ? 'zip' : 'primary',
    size: atlas.tile_size >= 128 ? 256 : 32,
    revision: revisionOf(atlas.revision),
    x: entry.x,
    y: entry.y,
    w: entry.w,
    h: entry.h,
    imageUrl: atlas.image_url,
    displayName: entry.display_name,
    columns: atlas.columns,
    rows: atlas.rows,
    tileSize: atlas.tile_size,
    atlasWidth: atlas.atlas_width,
    atlasHeight: atlas.atlas_height,
    coordinateSpace: entry.coordinate_space === 'cell' || atlas.coordinate_space === 'cell' ? 'cell' : 'pixel',
    spacing: atlas.spacing,
    padding: atlas.padding
  };
}

function modIconCandidate(raw: string, entry: ModIconAtlasEntry, manifest: ModIconAtlasManifest): AtlasCandidate {
  const atlas = manifest.atlases.find((page) => page.file === entry.atlasFile);
  const parsed = parseAtlasRaw(raw);
  return {
    raw,
    key: parsed?.key ?? entry.modid.toLowerCase(),
    meta: parsed?.meta ?? null,
    quality: qualityOf(entry.quality),
    source: 'zip',
    size: entry.size >= 128 ? 256 : 32,
    revision: revisionOf(manifest.revision),
    page: String(entry.page),
    x: entry.x,
    y: entry.y,
    w: entry.w,
    h: entry.h,
    imageUrl: entry.image_url,
    displayName: entry.iconName ?? entry.entryName,
    columns: atlas?.columns,
    rows: atlas?.rows,
    tileSize: atlas?.tileSize ?? entry.size,
    atlasFile: entry.atlasFile,
    atlasWidth: atlas?.atlasWidth,
    atlasHeight: atlas?.atlasHeight,
    coordinateSpace: atlas?.coordinateSpace === 'cell' || entry.coordinateSpace === 'cell' ? 'cell' : 'pixel',
    spacing: atlas?.spacing,
    padding: atlas?.padding
  };
}

function atlasV2Candidate(entry: AtlasV2CandidateRecord, page?: AtlasV2Page): AtlasCandidate | null {
  if (!entry.raw) return null;
  return {
    raw: entry.raw,
    key: entry.key,
    meta: entry.meta,
    quality: qualityOf(entry.quality),
    source: entry.source === 'zip' ? 'zip' : 'primary',
    size: entry.size >= 128 ? 256 : 32,
    revision: entry.revision,
    page: entry.page,
    x: entry.x,
    y: entry.y,
    w: entry.w,
    h: entry.h,
    imageUrl: entry.imageUrl ?? page?.url,
    displayName: entry.displayName,
    columns: entry.columns ?? page?.columns,
    rows: entry.rows ?? page?.rows,
    tileSize: entry.tileSize ?? page?.tileSize,
    atlasWidth: entry.atlasWidth ?? page?.atlasWidth,
    atlasHeight: entry.atlasHeight ?? page?.atlasHeight,
    coordinateSpace: entry.coordinateSpace ?? page?.coordinateSpace,
    spacing: entry.spacing ?? page?.spacing,
    padding: entry.padding ?? page?.padding
  };
}

function fallbackCandidate(raw: string, imageUrl: string): AtlasCandidate {
  const parsed = parseAtlasRaw(raw);
  return {
    raw,
    key: parsed?.key ?? raw.toLowerCase(),
    meta: parsed?.meta ?? null,
    quality: 'good',
    source: 'fallback',
    size: 32,
    revision: '',
    imageUrl
  };
}

function candidateStyle(candidate: AtlasCandidate): CSSProperties | undefined {
  if (!candidate.imageUrl) return undefined;
  const imageUrl = resolveAtlasPageUrl(candidate.imageUrl);
  if (candidate.x === undefined || candidate.y === undefined || !candidate.w || !candidate.h) {
    return { backgroundImage: `url(${imageUrl})`, backgroundRepeat: 'no-repeat', backgroundSize: 'contain' };
  }
  const rect = normalizeSpriteSourceRect({
    x: candidate.x,
    y: candidate.y,
    w: candidate.w,
    h: candidate.h,
    columns: candidate.columns,
    rows: candidate.rows,
    tileSize: candidate.tileSize,
    atlasWidth: candidate.atlasWidth,
    atlasHeight: candidate.atlasHeight,
    imageUrl,
    coordinateSpace: candidate.coordinateSpace,
    spacing: candidate.spacing,
    padding: candidate.padding
  });
  return rect ? spriteStyle(rect) : { backgroundImage: `url(${imageUrl})`, backgroundRepeat: 'no-repeat', backgroundSize: 'contain' };
}

export interface AtlasLookup {
  resolve(raw: string, options?: AtlasLookupOptions, accept?: (candidate: AtlasCandidate) => boolean): AtlasResolvedIcon | null;
  getIconStyle(raw: string, options?: AtlasLookupOptions): CSSProperties | undefined;
  candidatesFor(raw: string): AtlasCandidate[];
}

export function hasBackendZipRegistry(index: AtlasV2Index | null | undefined): boolean {
  const registry = index?.registry;
  return Boolean(
    index?.revision &&
    registry &&
    registry.zipIcons > 0 &&
    registry.unmappedZipIcons === 0 &&
    index.candidates.some((entry) => entry.source === 'zip' && Boolean(entry.raw))
  );
}

export function createAtlasLookup(input: AtlasLookupInput): AtlasLookup {
  const byRaw = new Map<string, AtlasCandidate[]>();
  const byKeyMeta = new Map<string, AtlasCandidate[]>();
  const byKey = new Map<string, AtlasCandidate[]>();
  const register = (candidate: AtlasCandidate, scope?: string | null) => {
    const normalized = { ...candidate, key: candidate.key.toLowerCase(), ...(scope!==undefined?{scope}:{}) };
    const rawKey = normalized.raw.trim();
    byRaw.set(rawKey, [...(byRaw.get(rawKey) ?? []), normalized]);
    const keyMeta = `${normalized.key}:${normalized.meta ?? 0}`;
    byKeyMeta.set(keyMeta, [...(byKeyMeta.get(keyMeta) ?? []), normalized]);
    byKey.set(normalized.key, [...(byKey.get(normalized.key) ?? []), normalized]);
  };

  if (input.primaryAtlas) {
    Object.entries(input.primaryAtlas.entries).forEach(([raw, entry]) => register(itemPanelCandidate(raw, entry, input.primaryAtlas!),input.scopes?.primary));
  }
  if (input.atlasV2Index) {
    const pagesByName = new Map(input.atlasV2Index.pages.map((page) => [page.name, page]));
    input.atlasV2Index.candidates.forEach((entry) => {
      const candidate = atlasV2Candidate(entry, entry.page ? pagesByName.get(entry.page) : undefined);
      if (candidate) register(candidate,input.scopes?.v2);
    });
  }
  if (input.modIconManifest && input.modIconCandidatesByRaw) {
    input.modIconCandidatesByRaw.forEach((entries, raw) => entries.forEach((entry) => register(modIconCandidate(raw, entry, input.modIconManifest!),input.scopes?.modIcons)));
  }
  input.fallbackIconsByRaw?.forEach((imageUrl, raw) => {
    if (imageUrl) register(fallbackCandidate(raw, imageUrl));
  });

  function resolve(raw: string, options: AtlasLookupOptions = {}, accept?: (candidate: AtlasCandidate) => boolean): AtlasResolvedIcon | null {
    const preferred = input.nei3d?.resolve(raw,input.nei3dScope);
    if (preferred && (!accept || accept(preferred.candidate))) return preferred;
    const parsed = parseAtlasRaw(raw);
    const ranked: Array<{ candidate: AtlasCandidate; matchRank: number }> = [];
    const exact = byRaw.get(raw.trim()) ?? [];
    exact.forEach((candidate) => ranked.push({ candidate, matchRank: 3 }));
    if (parsed) {
      if (parsed.wildcardMeta) {
        (byKey.get(parsed.key) ?? []).forEach((candidate) => ranked.push({ candidate, matchRank: 1 }));
      } else {
        (byKeyMeta.get(`${parsed.key}:${parsed.meta ?? 0}`) ?? []).forEach((candidate) => ranked.push({ candidate, matchRank: 2 }));
        (byKeyMeta.get(`${parsed.key}:0`) ?? []).forEach((candidate) => ranked.push({ candidate, matchRank: 1 }));
        (byKey.get(parsed.key) ?? []).forEach((candidate) => ranked.push({ candidate, matchRank: 1 }));
      }
    }
    if (!ranked.length) return null;
    const candidate = selectRankedAtlasCandidate(accept?ranked.filter(({candidate})=>accept(candidate)):ranked, options);
    return candidate ? { candidate, style: candidateStyle(candidate) } : null;
  }

  return {
    resolve,
    getIconStyle: (raw, options) => resolve(raw, options)?.style,
    candidatesFor: (raw) => {
      const parsed = parseAtlasRaw(raw);
      if (!parsed) return [...(byRaw.get(raw.trim()) ?? [])];
      return [
        ...(byRaw.get(raw.trim()) ?? []),
        ...(byKeyMeta.get(`${parsed.key}:${parsed.meta ?? 0}`) ?? []),
        ...(byKey.get(parsed.key) ?? [])
      ];
    }
  };
}
