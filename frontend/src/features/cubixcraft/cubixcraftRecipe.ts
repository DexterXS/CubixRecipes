/** Shared, UI-agnostic CubixCraft shaped recipe helpers.
 *
 * The legacy CubixCraft workspace has its own parser.  The normal editor uses
 * this small adapter so a recipe can move between the two workspaces without
 * losing group, preferred marker, quantities, or nested NBT commas.
 */
export const CUBIXCRAFT_CALL = 'mods.cubixcraft.Astral.addRecipe';
export const CUBIXCRAFT_PREFERRED_MARKER = '// CubixRecipes:preferred';
export const CUBIXCRAFT_GRID_SIZE = 9;
/** Server accepts up to one billion; one million remains the normal UI default. */
export const CUBIXCRAFT_MAX_AMOUNT = 1_000_000_000;

export type CubixCraftCell = { raw: string; amount: number } | null;
export type CubixCraftRecipe = {
  group: string;
  output: string;
  outputAmount: number;
  matrix: CubixCraftCell[][];
  preferred: boolean;
};

export function splitTopLevel(source: string, separator = ','): string[] {
  const result: string[] = [];
  let start = 0;
  let round = 0;
  let square = 0;
  let curly = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') round += 1;
    else if (char === ')') round = Math.max(0, round - 1);
    else if (char === '[') square += 1;
    else if (char === ']') square = Math.max(0, square - 1);
    else if (char === '{') curly += 1;
    else if (char === '}') curly = Math.max(0, curly - 1);
    else if (char === separator && round === 0 && square === 0 && curly === 0) {
      result.push(source.slice(start, index).trim());
      start = index + 1;
    }
  }
  result.push(source.slice(start).trim());
  return result;
}

export function findMatchingParen(source: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') depth += 1;
    if (char === ')' && --depth === 0) return index;
  }
  return -1;
}

function amountValue(raw: string): { expression: string; amount: number } {
  const match = raw.trim().match(/^(.*?)(?:\s*\*\s*(\d+))?\s*$/s);
  const amount = Math.max(1, Math.min(CUBIXCRAFT_MAX_AMOUNT, Number.parseInt(match?.[2] ?? '1', 10) || 1));
  return { expression: (match?.[1] ?? raw).trim(), amount };
}

export function parseCubixCraftCell(raw: string): CubixCraftCell {
  const text = raw.trim();
  if (!text || text === 'null') return null;
  const { expression, amount } = amountValue(text);
  return { raw: expression, amount };
}

export function parseCubixCraftGrid(source: string): CubixCraftCell[][] {
  const text = source.trim();
  const body = text.startsWith('[') && text.endsWith(']') ? text.slice(1, -1) : text;
  const rows = splitTopLevel(body).map((row) => {
    const rowBody = row.startsWith('[') && row.endsWith(']') ? row.slice(1, -1) : row;
    return splitTopLevel(rowBody).map(parseCubixCraftCell);
  });
  return Array.from({ length: CUBIXCRAFT_GRID_SIZE }, (_, row) =>
    Array.from({ length: CUBIXCRAFT_GRID_SIZE }, (_, col) => rows[row]?.[col] ?? null)
  );
}

function parseGroup(raw: string): string {
  try {
    const value = JSON.parse(raw.trim());
    return typeof value === 'string' ? value : raw.trim();
  } catch {
    return raw.trim().replace(/^['"]|['"]$/g, '');
  }
}

export function parseCubixCraftRecipes(source: string): CubixCraftRecipe[] {
  const recipes: CubixCraftRecipe[] = [];
  let cursor = 0;
  while (cursor < source.length) {
    const call = source.indexOf(CUBIXCRAFT_CALL, cursor);
    if (call < 0) break;
    const open = source.indexOf('(', call + CUBIXCRAFT_CALL.length);
    if (open < 0) break;
    const close = findMatchingParen(source, open);
    if (close < 0) break;
    const args = splitTopLevel(source.slice(open + 1, close));
    if (args.length >= 3) {
      const output = parseCubixCraftCell(args[1]);
      const lineStart = source.lastIndexOf('\n', Math.max(0, call - 1)) + 1;
      const previousStart = lineStart > 0 ? source.lastIndexOf('\n', lineStart - 2) + 1 : 0;
      const preferred = source.slice(previousStart, lineStart).trim() === CUBIXCRAFT_PREFERRED_MARKER;
      recipes.push({
        group: parseGroup(args[0]),
        output: output?.raw ?? args[1].trim(),
        outputAmount: output?.amount ?? 1,
        matrix: parseCubixCraftGrid(args[2]),
        preferred
      });
    }
    cursor = close + 1;
  }
  return recipes;
}

function expressionWithAmount(cell: CubixCraftCell): string {
  if (!cell) return 'null';
  return `${cell.raw}${cell.amount === 1 ? '' : ` * ${Math.min(CUBIXCRAFT_MAX_AMOUNT, Math.max(1, Math.trunc(cell.amount)))}`}`;
}

export function serializeCubixCraftRecipe(recipe: CubixCraftRecipe): string {
  const rows = recipe.matrix.map((row) => `        [${row.map(expressionWithAmount).join(', ')}]`);
  const output = expressionWithAmount({ raw: recipe.output, amount: recipe.outputAmount });
  const marker = recipe.preferred ? `${CUBIXCRAFT_PREFERRED_MARKER}\n` : '';
  return `${marker}${CUBIXCRAFT_CALL}(${JSON.stringify(recipe.group)}, ${output},\n    [\n${rows.join(',\n')}\n    ]);`;
}

