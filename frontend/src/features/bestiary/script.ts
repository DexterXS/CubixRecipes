/** Offsets describe the original UTF-16 source; no parsing operation executes ZenScript. */
export type Span = { start: number; end: number };
export type BestiaryArg = Span & {
  raw: string;
  kind: 'string' | 'number' | 'item' | 'null' | 'boolean' | 'opaque';
  /** Decoded literal string; otherwise the original expression. */
  text?: string;
};
export type BestiaryCall = Span & {
  name: string;
  args: BestiaryArg[];
  line: number;
  editable: boolean;
  close: number;
};

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENERGY_KEYS = new Set([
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
const ITEM_REF =
  /^<[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+(?::[0-9*]+)?>|^<ore:[A-Za-z0-9_./-]+>/;

type Token = Span & {
  type: 'whitespace' | 'comment' | 'string' | 'item' | 'symbol' | 'word';
  value: string;
};

function lex(source: string): { tokens: Token[]; complete: boolean } {
  const tokens: Token[] = [];
  let i = 0;
  let complete = true;
  while (i < source.length) {
    const start = i;
    const c = source[i];
    let type: Token['type'];
    if (/\s|\uFEFF/.test(c)) {
      type = 'whitespace';
      while (++i < source.length && /\s|\uFEFF/.test(source[i])) {}
    } else if (source.startsWith('//', i) || c === '#') {
      type = 'comment';
      while (++i < source.length && !/[\r\n]/.test(source[i])) {}
    } else if (source.startsWith('/*', i)) {
      type = 'comment';
      const end = source.indexOf('*/', i + 2);
      if (end < 0) {
        i = source.length;
        complete = false;
      } else i = end + 2;
    } else if (c === '"' || c === "'") {
      type = 'string';
      let closed = false;
      for (++i; i < source.length; i++) {
        if (source[i] === '\\') i++;
        else if (source[i] === c) {
          i++;
          closed = true;
          break;
        }
      }
      if (!closed) complete = false;
      i = Math.min(i, source.length);
    } else if (c === '<' && ITEM_REF.test(source.slice(i))) {
      type = 'item';
      i += source.slice(i).match(ITEM_REF)![0].length;
    } else if (/[A-Za-z_0-9]/.test(c)) {
      type = 'word';
      while (++i < source.length && /[A-Za-z_0-9]/.test(source[i])) {}
    } else {
      type = 'symbol';
      i++;
    }
    tokens.push({ start, end: i, type, value: source.slice(start, i) });
  }
  return { tokens, complete };
}

function significant(tokens: Token[]) {
  return tokens.filter((t) => t.type !== 'whitespace' && t.type !== 'comment');
}

function literalTag(tokens: Token[], open: number): number {
  // A deliberately conservative literal-only NBT grammar. Unknown suffixes or
  // dynamic arguments belong in the raw editor, not in generated records.
  let pos = open;
  function value(depth: number): boolean {
    if (depth > 64 || pos >= tokens.length) return false;
    const tok = tokens[pos++];
    if (tok.value === '{') {
      if (tokens[pos]?.value === '}') {
        pos++;
        return true;
      }
      do {
        const key = tokens[pos++];
        if (!key || (key.type !== 'word' && key.type !== 'string'))
          return false;
        if (tokens[pos++]?.value !== ':' || !value(depth + 1)) return false;
        if (tokens[pos]?.value === '}') {
          pos++;
          return true;
        }
      } while (tokens[pos++]?.value === ',');
      return false;
    }
    if (tok.value === '[') {
      // SNBT typed array prefixes are safe but not required to interpret.
      if (
        /^[BIL]$/i.test(tokens[pos]?.value ?? '') &&
        tokens[pos + 1]?.value === ';'
      )
        pos += 2;
      if (tokens[pos]?.value === ']') {
        pos++;
        return true;
      }
      do {
        if (!value(depth + 1)) return false;
        if (tokens[pos]?.value === ']') {
          pos++;
          return true;
        }
      } while (tokens[pos++]?.value === ',');
      return false;
    }
    if (tok.type === 'string')
      return typeof decodedString(tok.value) === 'string';
    // Words are permitted only as booleans or literal numeric suffixes.
    let number = tok.value;
    if (tok.value === '+' || tok.value === '-')
      number += tokens[pos++]?.value ?? '';
    if (tokens[pos]?.value === '.')
      number += tokens[pos++].value + (tokens[pos++]?.value ?? '');
    return /^(?:true|false|[+-]?\d+(?:\.\d+)?(?:[bBsSlLfFdD])?)$/.test(number);
  }
  return value(0) ? pos : -1;
}

function itemLiteral(raw: string): boolean {
  const { tokens, complete } = lex(raw);
  if (!complete || tokens.some((t) => t.type === 'comment')) return false;
  const ts = significant(tokens);
  let i = 0;
  do {
    if (ts[i++]?.type !== 'item') return false;
    if (
      ts[i]?.value === '.' &&
      ts[i + 1]?.value === 'withTag' &&
      ts[i + 2]?.value === '('
    ) {
      i += 3;
      if (ts[i]?.value !== '{') return false;
      i = literalTag(ts, i);
      if (i < 0 || ts[i++]?.value !== ')') return false;
    }
    if (ts[i]?.value === '*') {
      i++;
      if (!/^\d+$/.test(ts[i++]?.value ?? '')) return false;
    }
    if (i === ts.length) return true;
  } while (ts[i++]?.value === '|');
  return false;
}

function decodedString(raw: string): string | undefined {
  // Never guess unknown ZenScript escapes. Keep these expressions opaque.
  if (!raw.startsWith('"') || !raw.endsWith('"')) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

function classify(source: string, start: number, end: number): BestiaryArg {
  while (start < end && /\s/.test(source[start])) start++;
  while (end > start && /\s/.test(source[end - 1])) end--;
  const raw = source.slice(start, end);
  const arg: BestiaryArg = { start, end, raw, kind: 'opaque', text: raw };
  const decoded = decodedString(raw);
  if (decoded !== undefined) return { ...arg, kind: 'string', text: decoded };
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw))
    return { ...arg, kind: 'number' };
  if (raw === 'null') return { ...arg, kind: 'null' };
  if (raw === 'true' || raw === 'false') return { ...arg, kind: 'boolean' };
  if (raw.startsWith('<') && itemLiteral(raw)) return { ...arg, kind: 'item' };
  return arg;
}

function findCall(
  source: string,
  ts: Token[],
  start: number
): { call: Omit<BestiaryCall, 'line'>; after: number } | null {
  if (
    ts[start]?.value !== 'Bestiary' ||
    ts[start + 1]?.value !== '.' ||
    ts[start + 2]?.type !== 'word' ||
    !IDENTIFIER.test(ts[start + 2].value) ||
    ts[start + 3]?.value !== '('
  )
    return null;
  let argStart = ts[start + 3].end;
  const args: BestiaryArg[] = [];
  const nesting: string[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (let i = start + 4; i < ts.length; i++) {
    const token = ts[i];
    if (token.type !== 'symbol') continue;
    if (token.value === ',' && !nesting.length) {
      args.push(classify(source, argStart, token.start));
      argStart = token.end;
    } else if (token.value === ')' && !nesting.length) {
      if (source.slice(argStart, token.start).trim() || args.length)
        args.push(classify(source, argStart, token.start));
      if (ts[i + 1]?.value !== ';') return null;
      const call: Omit<BestiaryCall, 'line'> = {
        start: ts[start].start,
        end: ts[i + 1].end,
        close: token.start,
        name: ts[start + 2].value,
        args,
        editable: args.every((a) => a.kind !== 'opaque')
      };
      return { call, after: i + 2 };
    } else if (pairs[token.value]) nesting.push(pairs[token.value]);
    else if (
      [')', ']', '}'].includes(token.value) &&
      nesting.pop() !== token.value
    )
      return null;
    else if (token.value === ';' && !nesting.length) return null;
  }
  return null;
}

export function scanBestiary(source: string): BestiaryCall[] {
  const { tokens } = lex(source);
  const ts = significant(tokens);
  const calls: BestiaryCall[] = [];
  const stack: string[] = [];
  // Only top-level complete statements, never inside another statement or an
  // if/for/function body. Remain conservative for malformed input.
  let boundary = true;
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  let line = 1,
    lineCursor = 0;
  for (let i = 0; i < ts.length; ) {
    const token = ts[i];
    if (!stack.length && boundary && token.value === 'Bestiary') {
      const match = findCall(source, ts, i);
      if (match) {
        line += (
          source.slice(lineCursor, match.call.start).match(/\r\n|\n|\r/g) ?? []
        ).length;
        lineCursor = match.call.start;
        calls.push({ ...match.call, line });
        i = match.after;
        boundary = true;
        continue;
      }
    }
    if (token.type === 'symbol' && pairs[token.value]) {
      stack.push(pairs[token.value]);
      boundary = false;
    } else if (
      token.type === 'symbol' &&
      [')', ']', '}'].includes(token.value)
    ) {
      if (stack.pop() !== token.value) break;
      // A closing top-level body can be followed by a new statement.
      // An else/catch/finally token itself clears the boundary again.
      boundary = token.value === '}' && stack.length === 0;
    } else if (!stack.length && token.value === ';') boundary = true;
    else if (!stack.length) boundary = false;
    i++;
  }
  return calls;
}

export function quoteString(value: string): string {
  return JSON.stringify(value);
}

function currentCall(source: string, call: BestiaryCall): BestiaryCall {
  const current = scanBestiary(source).find(
    (c) => c.start === call.start && c.end === call.end
  );
  if (
    !current ||
    current.name !== call.name ||
    !current.editable ||
    current.args.length !== call.args.length ||
    current.args.some(
      (arg, i) =>
        arg.raw !== call.args[i].raw ||
        arg.start !== call.args[i].start ||
        arg.end !== call.args[i].end
    )
  )
    throw new Error(
      'Bestiary entry changed or is not supported by the form editor'
    );
  return current;
}

function safeExpression(expression: string): string {
  const trimmed = expression.trim();
  if (classify(trimmed, 0, trimmed.length).kind === 'opaque')
    throw new Error(
      'Only literal Bestiary arguments are supported in the form editor'
    );
  if (scriptWarnings(trimmed).length)
    throw new Error('Mutable energy NBT cannot be exported');
  return trimmed;
}

export function replaceArgument(
  source: string,
  call: BestiaryCall,
  index: number,
  expression: string
): string {
  const current = currentCall(source, call);
  const arg = current.args[index];
  if (!arg) throw new Error('Unknown Bestiary argument');
  const next = safeExpression(expression);
  return source.slice(0, arg.start) + next + source.slice(arg.end);
}

export function appendArgument(
  source: string,
  call: BestiaryCall,
  expression: string
): string {
  const current = currentCall(source, call);
  const next = safeExpression(expression);
  const insertAt = current.args[current.args.length - 1]?.end ?? current.close;
  return (
    source.slice(0, insertAt) +
    (current.args.length ? ', ' : '') +
    next +
    source.slice(insertAt)
  );
}

export function removeCall(source: string, call: BestiaryCall): string {
  const current = currentCall(source, call);
  return source.slice(0, current.start) + source.slice(current.end);
}

export function appendCall(
  source: string,
  name: string,
  expressions: string[]
): string {
  if (!IDENTIFIER.test(name)) throw new Error('Invalid Bestiary command name');
  const { complete, tokens } = lex(source);
  const ts = significant(tokens);
  const stack: string[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (const token of ts) {
    if (token.type !== 'symbol') continue;
    if (pairs[token.value]) stack.push(pairs[token.value]);
    else if (
      [')', ']', '}'].includes(token.value) &&
      stack.pop() !== token.value
    )
      throw new Error('Unbalanced script; finish the raw statement first');
  }
  if (
    !complete ||
    stack.length ||
    (ts.length > 0 &&
      ts[ts.length - 1].value !== ';' &&
      ts[ts.length - 1].value !== '}')
  )
    throw new Error('Unfinished script; finish the raw statement first');
  const eol = source.includes('\r\n')
    ? '\r\n'
    : source.includes('\n')
      ? '\n'
      : source.includes('\r')
        ? '\r'
        : '\n';
  const suffix =
    source && source !== '\uFEFF' && !/[\r\n]$/.test(source) ? eol : '';
  return (
    source +
    suffix +
    'Bestiary.' +
    name +
    '(' +
    expressions.map(safeExpression).join(', ') +
    ');' +
    eol
  );
}

/** Golden script rule: preserve the original source but block export of live mutable energy NBT.
 *  Token-based scanning ignores comments, ordinary descriptions, and matches whitespace/quoted/nested keys. */
export function scriptWarnings(source: string): string[] {
  const ts = significant(lex(source).tokens);
  for (let i = 0; i < ts.length - 2; i++) {
    if (
      ts[i].value !== '.' ||
      ts[i + 1].value !== 'withTag' ||
      ts[i + 2].value !== '('
    )
      continue;
    const stack: string[] = [')'];
    const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
    for (let j = i + 3; j < ts.length && stack.length; j++) {
      const token = ts[j];
      if (token.type === 'symbol' && pairs[token.value])
        stack.push(pairs[token.value]);
      else if (
        token.type === 'symbol' &&
        token.value === stack[stack.length - 1]
      )
        stack.pop();
      else if (ts[j + 1]?.value === ':') {
        const key = (
          token.type === 'string'
            ? (decodedString(token.value) ?? token.value.slice(1, -1))
            : token.value
        ).toLowerCase();
        if (ENERGY_KEYS.has(key))
          return [
            'Mutable energy NBT is present. Remove the energy tag or use a wildcard item before export.'
          ];
      }
    }
  }
  return [];
}
