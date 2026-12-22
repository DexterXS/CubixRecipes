import { CUBIXCRAFT_CALL, CUBIXCRAFT_PREFERRED_MARKER, splitTopLevel } from './cubixcraftRecipe';

export interface VariantBlock {
  start: number;
  end: number;
  output: string;
  source: string;
}

// Skip quoted strings and comments so examples/documentation are never treated
// as real statements. Detect malformed source rather than partially rewriting it.
function skipNonCode(text: string, index: number): number {
  const ch = text[index];
  if (ch === '"' || ch === "'") {
    for (let i = index + 1; i < text.length; i++) {
      if (text[i] === '\\') i++;
      else if (text[i] === ch) return i + 1;
    }
    throw new Error('В файле незакрытая строка.');
  }
  if (text.startsWith('//', index)) {
    const end = text.indexOf('\n', index + 2);
    return end < 0 ? text.length : end;
  }
  if (text.startsWith('/*', index)) {
    const end = text.indexOf('*/', index + 2);
    if (end < 0) throw new Error('В файле незакрытый комментарий.');
    return end + 2;
  }
  return index;
}

function callEnd(text: string, open: number): number {
  let depth = 1;
  for (let i = open + 1; i < text.length;) {
    const skip = skipNonCode(text, i);
    if (skip > i) { i = skip; continue; }
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
    i++;
  }
  throw new Error('Незакрытые скобки в рецепте CubixCraft.');
}

export function extractVariantBlocks(text: string): VariantBlock[] {
  const blocks: VariantBlock[] = [];
  let depth = 0;
  for (let i = 0; i < text.length;) {
    const skip = skipNonCode(text, i);
    if (skip > i) { i = skip; continue; }
    if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    if (!text.startsWith(CUBIXCRAFT_CALL, i) || (i > 0 && /[\w.]/.test(text[i - 1]))) { i++; continue; }
    const startOfLine = text.lastIndexOf('\n', Math.max(-1, i - 1)) + 1;
    // Publishing a recipe inside an if/function or expressions cannot preserve
    // execution semantics when recreating the active list.
    if (depth !== 0 || text.slice(startOfLine, i).trim()) throw new Error('В файле есть CubixCraft внутри сложного выражения. Автопубликация отменена.');
    let open = i + CUBIXCRAFT_CALL.length;
    while (/\s/.test(text[open] ?? '') && open < text.length) open++;
    if (text[open] !== '(') throw new Error('Не удалось однозначно определить рецепт CubixCraft.');
    const close = callEnd(text, open);
    let end = close + 1;
    while (text[end] === ' ' || text[end] === '\t' || text[end] === '\r') end++;
    if (text[end] !== ';') throw new Error('Рецепт CubixCraft должен заканчиваться точкой с запятой.');
    end++;
    const args = splitTopLevel(text.slice(open + 1, close));
    const output = args[1]?.trim().match(/^<[^<>\n]+>/)?.[0];
    if (args.length !== 3 || !output) throw new Error('Не удалось однозначно определить результат CubixCraft.');
    let start = i;
    const previousStart = startOfLine > 0 ? text.lastIndexOf('\n', startOfLine - 2) + 1 : 0;
    if (startOfLine > 0 && text.slice(previousStart, startOfLine).trim() === CUBIXCRAFT_PREFERRED_MARKER) start = previousStart;
    blocks.push({ start, end, output, source: text.slice(start, end).trim() });
    i = end;
  }
  return blocks;
}

export function buildPublishedVariantFile(text: string, activeSources: string[]): string {
  const blocks = extractVariantBlocks(text);
  // Before changing any cloud file, verify that each stored variant contains
  // exactly one complete top-level recipe and no other statements.
  const validated = activeSources.map(raw => {
    const source = raw.trim();
    const found = extractVariantBlocks(source);
    if (found.length !== 1 || source.slice(0, found[0].start).trim() || source.slice(found[0].end).trim()) {
      throw new Error('В сохранённом варианте есть лишние или неподдерживаемые команды. Публикация отменена.');
    }
    return found[0].source;
  });
  // Keep all non-CubixCraft bytes in order, even whitespace, foreign recipes,
  // and comments. Insert replacements at the first original position.
  let output = '';
  let offset = 0;
  blocks.forEach((block, index) => {
    output += text.slice(offset, block.start);
    if (index === 0) output += validated.join('\n\n');
    offset = block.end;
  });
  output += text.slice(offset);
  if (!blocks.length && validated.length) output += (output.endsWith('\n') || !output ? '' : '\n') + validated.join('\n\n') + '\n';
  return output;
}
