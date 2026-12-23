const MUTABLE_ENERGY_KEYS = new Set([
  'charge',
  'currentenergy',
  'currentpower',
  'energy',
  'euenergy',
  'energystored',
  'energystoredrf',
  'internalmaxpower',
  'internalcurrentpower',
  'powerstored',
  'rfenergy',
  'storedenergy',
  'storedenergyrf'
]);

export function normalizeRecipeIngredientRaw(raw: string | null | undefined, preserveOtherTags = false): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return trimmed;
  const alternatives = splitTopLevelAlternatives(trimmed);
  if (alternatives.length > 1) {
    // Normalize every branch independently. In particular, never let a
    // mutable-energy NBT value in one alternative bypass the recipe-script
    // rule just because another alternative is present.
    return alternatives.map((branch) => normalizeRecipeIngredientRaw(branch, true)).join(' | ');
  }
  const stack = trimmed.match(/^(.*?)(?:\s*\*\s*(\d+))$/s);
  const expression = stack ? stack[1].trim() : trimmed;
  const quantity = stack ? ` * ${stack[2]}` : '';
  return normalizeItemExpression(expression, preserveOtherTags) + quantity;
}

function normalizeItemExpression(expression: string, preserveOtherTags: boolean): string {
  const item = expression.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>/);
  if (!item) return expression;
  let cursor = item[0].length;
  let tagRaw: string | null = null;
  if (expression.slice(cursor).startsWith('.withTag(')) {
    const open = cursor + '.withTag('.length - 1;
    const close = findBalancedCallEnd(expression, open);
    if (close < 0) return expression;
    tagRaw = expression.slice(open + 1, close);
    cursor = close + 1;
  }
  if (!tagRaw || !hasMutableEnergyKey(tagRaw)) return expression;
  const safeNbt = preserveOtherTags ? removeMutableEnergyFields(tagRaw) : '';
  const wildcard = `<${item[1]}:*>`;
  const safeTag = safeNbt ? `.withTag(${safeNbt})` : '';
  // Keep approved CraftTweaker suffix modifiers such as .reuse() and
  // .transformDamage(N) exactly as authored after sanitizing the tag.
  return wildcard + safeTag + expression.slice(cursor);
}

export function findBalancedCallEnd(source: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') depth += 1;
    else if (char === ')' && --depth === 0) return index;
  }
  return -1;
}

export function splitTopLevelAlternatives(source: string): string[] {
  const branches: string[] = [];
  let current = '';
  let depth = 0;
  let angleDepth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (const char of source) {
    if (escaped) { current += char; escaped = false; continue; }
    if (char === '\\') { current += char; escaped = true; continue; }
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; current += char; continue; }
    if (char === '(' || char === '{' || char === '[') depth += 1;
    else if (char === ')' || char === '}' || char === ']') depth = Math.max(0, depth - 1);
    else if (char === '<') angleDepth += 1;
    else if (char === '>') angleDepth = Math.max(0, angleDepth - 1);
    if (char === '|' && depth === 0 && angleDepth === 0) {
      if (current.trim()) branches.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim()) branches.push(current.trim());
  return branches;
}

function hasMutableEnergyKey(nbtRaw: string): boolean {
  return splitTopLevelFields(nbtRaw).some((field) => {
    const separator = findTopLevelSeparator(field, ':');
    if (separator < 0) return false;
    const key = field.slice(0, separator).trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    return MUTABLE_ENERGY_KEYS.has(key);
  });
}

function removeMutableEnergyFields(nbtRaw: string): string {
  const raw = nbtRaw.trim();
  if (!raw.startsWith('{') || !raw.endsWith('}')) return '';
  const fields = splitTopLevelFields(raw).filter(field => {
    const separator = findTopLevelSeparator(field, ':');
    if (separator < 0) return false;
    const key = field.slice(0, separator).trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    return !MUTABLE_ENERGY_KEYS.has(key);
  });
  return fields.length ? `{${fields.join(',')}}` : '';
}

function splitTopLevelFields(nbtRaw: string): string[] {
  const trimmed = nbtRaw.trim();
  const body = trimmed.startsWith('{') && trimmed.endsWith('}')
    ? trimmed.slice(1, -1)
    : trimmed;
  const fields: string[] = [];
  let start = 0;
  let curlyDepth = 0;
  let squareDepth = 0;
  let quote: string | null = null;
  let escaped = false;

  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '{') curlyDepth += 1;
    if (char === '}') curlyDepth -= 1;
    if (char === '[') squareDepth += 1;
    if (char === ']') squareDepth -= 1;
    if (char === ',' && curlyDepth === 0 && squareDepth === 0) {
      fields.push(body.slice(start, index).trim());
      start = index + 1;
    }
  }
  const lastField = body.slice(start).trim();
  if (lastField) fields.push(lastField);
  return fields;
}

function findTopLevelSeparator(source: string, separator: string): number {
  let curlyDepth = 0;
  let squareDepth = 0;
  let quote: string | null = null;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === '{') curlyDepth += 1;
    if (char === '}') curlyDepth -= 1;
    if (char === '[') squareDepth += 1;
    if (char === ']') squareDepth -= 1;
    if (char === separator && curlyDepth === 0 && squareDepth === 0) return index;
  }
  return -1;
}
