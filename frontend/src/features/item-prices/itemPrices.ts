import type { ItemPriceFlag, ItemPriceRule } from '../../services/api/itemPrices';

export type ItemPriceMatch =
  | { status: 'exact'; price: number; rule: ItemPriceRule }
  | { status: 'ambiguous'; candidates: ItemPriceRule[] }
  | { status: 'uncertain'; reason: string }
  | { status: 'none' };

export type ItemPriceImportValidation = { ok: true; rules: ItemPriceRule[] } | { ok: false; error: string };

export type ItemPriceIndex = { rules: ItemPriceRule[]; byKey: Map<string, ItemPriceRule[]> };

function normalizedKey(value: string): string {
  return value.trim().replace(/^<|>$/g, '').toLowerCase();
}

function rawParts(raw: string): { originalKey: string; key: string; meta: number | null; nbt: string | null; wildcard: boolean } | null {
  const value = raw.trim().replace(/\s*\*\s*\d+\s*$/, '');
  const match = value.match(/^<?([^>]+)>?(?:\.withTag\(([\s\S]*)\))?$/);
  if (!match) return null;
  const token = match[1].trim();
  const keyMatch = token.match(/^(.+?)(?::(\d+|\*))?$/);
  if (!keyMatch || !keyMatch[1].includes(':')) return null;
  const metaToken = keyMatch[2] ?? null;
  return {
    originalKey: keyMatch[1].trim(),
    key: normalizedKey(keyMatch[1]),
    meta: metaToken && metaToken !== '*' ? Number(metaToken) : 0,
    wildcard: metaToken === '*',
    nbt: match[2]?.trim() || null
  };
}

function flagsFor(rule: ItemPriceRule): ItemPriceFlag[] {
  return Array.isArray(rule.flags) ? rule.flags.filter((flag): flag is ItemPriceFlag => flag === 'META' || flag === 'NBT') : [];
}

function canonicalNbt(value: unknown): string | null {
  if (value == null) return null;
  let source: string;
  if (typeof value === 'string') source = value.trim();
  else {
    try { source = JSON.stringify(value); } catch { return null; }
  }
  if (!source) return null;
  // SNBT rules can differ only by insignificant whitespace or a trailing
  // comma. Keep quoted text byte-for-byte intact so we never equate values
  // whose string contents differ.
  let result = '';
  let quote: string | null = null;
  let escaped = false;
  const chars = [...source];
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    if (escaped) { result += char; escaped = false; continue; }
    if (char === '\\' && quote) { result += char; escaped = true; continue; }
    if ((char === '"' || char === "'") && !quote) { quote = char; result += char; continue; }
    if (quote && char === quote) { quote = null; result += char; continue; }
    if (!quote && /\s/.test(char)) continue;
    if (!quote && char === ',') {
      let next = index + 1;
      while (next < chars.length && /\s/.test(chars[next])) next += 1;
      if (chars[next] === '}' || chars[next] === ']') continue;
    }
    result += char;
  }
  return result || null;
}

export function matchItemPrice(raw: string, rules: ItemPriceRule[]): ItemPriceMatch {
  const parsed = rawParts(raw);
  if (!parsed) return { status: 'none' };
  const exactCase = rules.filter((rule) => rule.registryName.trim() === parsed.originalKey);
  const folded = rules.filter((rule) => normalizedKey(rule.registryName) === parsed.key);
  const distinctCaseNames = new Set(folded.map((rule) => rule.registryName.trim()));
  if (!exactCase.length && distinctCaseNames.size > 1) return { status: 'uncertain', reason: 'Несколько вариантов регистра registryName' };
  const keyCandidates = exactCase.length ? exactCase : folded;
  const candidates = keyCandidates.filter((rule) => {
    const flags = flagsFor(rule);
    if (flags.includes('META') && (parsed.wildcard || parsed.meta !== Number(rule.meta))) return false;
    if (flags.includes('NBT')) {
      const ruleNbt = canonicalNbt(rule.nbt);
      if (!parsed.nbt || !ruleNbt) return false;
      if (canonicalNbt(parsed.nbt) !== ruleNbt) return false;
    }
    return true;
  });
  // Never fall back to a generic price when a more-specific dimension was
  // supplied but could not be matched confidently.
  if (parsed.wildcard && keyCandidates.some((rule) => flagsFor(rule).includes('META')) && !candidates.some((rule) => flagsFor(rule).includes('META'))) {
    return { status: 'uncertain', reason: 'Для wildcard metadata найдено более точное правило' };
  }
  if (keyCandidates.some((rule) => flagsFor(rule).includes('NBT')) && !candidates.some((rule) => flagsFor(rule).includes('NBT'))) {
    return { status: 'uncertain', reason: parsed.nbt ? 'NBT не совпал по безопасному каноническому представлению' : 'Для этого предмета есть NBT-правило, но NBT не указан' };
  }
  if (!candidates.length) {
    if (parsed.wildcard && keyCandidates.some((rule) => flagsFor(rule).includes('META'))) {
      return { status: 'uncertain', reason: 'Для wildcard metadata найдено более точное правило' };
    }
    if (parsed.nbt && keyCandidates.some((rule) => flagsFor(rule).includes('NBT'))) {
      return { status: 'uncertain', reason: 'NBT не совпал по точному представлению' };
    }
    return { status: 'none' };
  }
  const bestSpecificity = Math.max(...candidates.map((rule) => flagsFor(rule).length));
  const best = candidates.filter((rule) => flagsFor(rule).length === bestSpecificity);
  const prices = new Set(best.map((rule) => Number(rule.price)));
  if (prices.size > 1) return { status: 'ambiguous', candidates: best };
  return { status: 'exact', price: Number(best[0].price), rule: best[0] };
}

export function buildItemPriceIndex(rules: ItemPriceRule[]): ItemPriceIndex {
  const byKey = new Map<string, ItemPriceRule[]>();
  rules.forEach((rule) => {
    const key = normalizedKey(rule.registryName);
    byKey.set(key, [...(byKey.get(key) ?? []), rule]);
  });
  return { rules, byKey };
}

export function matchIndexedItemPrice(raw: string, index: ItemPriceIndex): ItemPriceMatch {
  const parsed = rawParts(raw);
  return parsed ? matchItemPrice(raw, index.byKey.get(parsed.key) ?? []) : { status: 'none' };
}

export function validateItemPricesPayload(value: unknown): ItemPriceImportValidation {
  const root = value && typeof value === 'object' ? value as ItemPricesPayloadLike : null;
  if (root && 'successful' in root && root.successful !== true) return { ok: false, error: 'MCP сообщил об ошибке выгрузки.' };
  const rows = Array.isArray(value)
    ? value
    : Array.isArray(root?.prices) ? root.prices : Array.isArray(root?.data?.prices) ? root.data.prices : null;
  if (!rows?.length) return { ok: false, error: 'Ожидался непустой массив prices или объект data.prices.' };
  if (rows.length > 100000) return { ok: false, error: 'Слишком много правил (максимум 100000).' };
  const result: ItemPriceRule[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (!row || typeof row !== 'object') return { ok: false, error: `Строка ${index + 1}: должен быть объект.` };
    const item = row as Record<string, unknown>;
    if (typeof item.registryName !== 'string' || !item.registryName.trim()) return { ok: false, error: `Строка ${index + 1}: нет registryName.` };
    const price = item.price;
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return { ok: false, error: `Строка ${index + 1}: price должна быть больше 0.` };
    const flags = Array.isArray(item.flags) ? item.flags : [];
    if (flags.some((flag) => flag !== 'META' && flag !== 'NBT')) return { ok: false, error: `Строка ${index + 1}: неизвестный флаг.` };
    result.push({
      registryName: item.registryName.trim(),
      modId: typeof item.modId === 'string' ? item.modId : null,
      ruleId: typeof item.ruleId === 'string' ? item.ruleId : null,
      meta: item.meta == null ? null : Number(item.meta),
      nbt: item.nbt ?? null,
      flags: flags as ItemPriceFlag[],
      price
    });
  }
  return { ok: true, rules: result };
}

type ItemPricesPayloadLike = {
  successful?: boolean;
  prices?: unknown[];
  data?: { prices?: unknown[] };
};
