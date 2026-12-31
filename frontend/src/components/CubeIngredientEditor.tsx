import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import './CubeIngredientEditor.css';

type Branch = { item: string; count: string };
const itemPattern = /^<[a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+(?::(?:\d+|\*))?>/;
const quantityPattern = /\s*\*\s*(\d+)\s*$/;

// A pipe in quoted or nested NBT is data, never an alternative separator.
export function splitCubeAlternatives(raw: string): string[] {
  const parts: string[] = [];
  let begin = 0, quote = '', escaped = false;
  const stack: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if ('({[<'.includes(ch)) stack.push(ch);
    else if (')}]>'.includes(ch)) {
      if (stack.pop() !== ({ ')': '(', '}': '{', ']': '[', '>': '<' } as Record<string, string>)[ch]) throw Error('Несогласованные скобки в ингредиенте');
    } else if (ch === '|' && stack.length === 0) { parts.push(raw.slice(begin, i).trim()); begin = i + 1; }
  }
  if (quote || escaped || stack.length) throw Error('Незакрытые кавычки или скобки');
  parts.push(raw.slice(begin).trim());
  return parts;
}

function splitBranch(raw: string): Branch {
  const quantity = raw.match(quantityPattern);
  return { item: quantity ? raw.slice(0, quantity.index).trim() : raw, count: quantity?.[1] ?? '1' };
}

function balancedTagEnd(raw: string, start: number): number {
  const stack: string[] = ['('];
  let quote = '', escaped = false;
  for (let i = start + 1; i < raw.length; i++) {
    const c = raw[i];
    if (escaped) { escaped = false; continue; }
    if (c === '\\') { escaped = true; continue; }
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === ';' || c === '(') throw Error('NBT должен содержать данные, а не команды');
    if ('{['.includes(c)) stack.push(c);
    else if (')}]'.includes(c)) {
      if (stack.pop() !== ({ ')': '(', '}': '{', ']': '[' } as Record<string, string>)[c]) throw Error('Неверные скобки NBT');
      if (stack.length === 0) return i;
    }
  }
  throw Error('Незакрытый .withTag');
}

function validBranch(branch: Branch): string {
  const raw = branch.item.trim();
  const item = itemPattern.exec(raw);
  if (!item) throw Error('Укажи ID предмета, например <minecraft:stone>');
  if (!/^\d+$/.test(branch.count) || +branch.count < 1 || +branch.count > 64) throw Error('Количество должно быть от 1 до 64');
  let i = item[0].length;
  while (i < raw.length) {
    if (raw.startsWith('.withTag(', i)) {
      const p = i + '.withTag'.length;
      const end = balancedTagEnd(raw, p);
      const tag = raw.slice(p + 1, end).trim();
      if (!tag.startsWith('{') || !tag.endsWith('}')) throw Error('NBT должен иметь вид .withTag({...})');
      i = end + 1;
    } else {
      const modifier = /^\.(?:reuse|giveBack|noReturn)\(\)|^\.transformDamage\((?:\d+)?\)/.exec(raw.slice(i));
      if (!modifier) throw Error('Неизвестный модификатор ингредиента');
      i += modifier[0].length;
    }
  }
  return `${raw}${+branch.count === 1 ? '' : ` * ${+branch.count}`}`;
}

export function isValidCubeIngredient(raw: string): boolean {
  try { serializeCubeBranches(splitCubeAlternatives(raw).map(splitBranch)); return true; } catch { return false; }
}

export function serializeCubeBranches(branches: Branch[]): string {
  if (!branches.length) throw Error('Добавь хотя бы один вариант');
  return branches.map(validBranch).join(' | ');
}

export function CubeIngredientEditor({ raw, onApply, onClose }: { raw: string; onApply: (raw: string) => void; onClose: () => void }) {
  const [branches, setBranches] = useState<Branch[]>(() => {
    try { return splitCubeAlternatives(raw).map(splitBranch); } catch { return [{ item: raw, count: '1' }]; }
  });
  const [error, setError] = useState('');
  const apply = () => { try { onApply(serializeCubeBranches(branches)); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } };
  const update = (index: number, patch: Partial<Branch>) => setBranches(old => old.map((b, i) => i === index ? { ...b, ...patch } : b));
  return createPortal(<div className="cube-advanced-backdrop" onClick={onClose} onMouseDown={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}>
    <section className="cube-advanced-dialog" role="dialog" aria-modal="true" aria-label="Варианты ингредиента" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header><strong>Варианты ингредиента</strong><button type="button" aria-label="Закрыть варианты" onClick={onClose}>×</button></header>
      <p>Подойдёт любой из вариантов. Количество и модификаторы задаются для каждого отдельно.</p>
      {branches.map((branch, index) => <div className="cube-advanced-row" key={index}>
        <label><span>Предмет {index + 1}</span><textarea rows={2} aria-label={`Предмет ${index + 1}`} value={branch.item} onChange={e => update(index, { item: e.target.value })} placeholder="<minecraft:stone>" /></label>
        <label><span>Кол-во</span><input aria-label={`Количество варианта ${index + 1}`} type="number" min="1" max="64" autoFocus={index===0} value={branch.count} onFocus={e => e.currentTarget.select()} onKeyDown={e => { if(e.key==='Enter'){ e.preventDefault(); apply(); } }} onChange={e => update(index, { count: e.target.value })} /></label>
        <button type="button" aria-label={`Удалить вариант ${index + 1}`} disabled={branches.length < 2} onClick={() => setBranches(old => old.filter((_, i) => i !== index))}>×</button>
        <select aria-label={`Модификатор варианта ${index + 1}`} value="" onChange={e => { if (e.target.value) update(index, { item: branch.item + e.target.value }); }}>
          <option value="">+ Модификатор</option><option value=".withTag({})">NBT / withTag</option><option value=".reuse()">Не расходовать / reuse</option><option value=".giveBack()">Вернуть / giveBack</option><option value=".noReturn()">Без возврата / noReturn</option><option value=".transformDamage()">Износ / transformDamage</option><option value=".transformDamage(1)">Износ (N)</option>
        </select>
      </div>)}
      <button type="button" className="secondary-button" onClick={() => setBranches(old => [...old, { item: '', count: '1' }])}>＋ Добавить вариант</button>
      {error && <p role="alert" className="cube-advanced-error">{error}</p>}
      <footer><button type="button" className="ghost-button" onClick={onClose}>Отмена</button><button type="button" onClick={apply}>Применить</button></footer>
    </section>
  </div>, document.body);
}

type Matrix = { raw?: string | null }[][];
export function summarizeCubeResources(matrix: Matrix) {
  const required = new Map<string, number>(), choices = new Map<string, number>();
  let filled = 0;
  for (const cell of matrix.flat()) {
    const raw = cell.raw?.trim();
    if (!raw || raw === 'null') continue;
    filled++;
    let alternatives: Branch[];
    try { alternatives = splitCubeAlternatives(raw).map(splitBranch); } catch { alternatives = [{item: raw, count: '1'}]; }
    if (alternatives.length > 1) {
      const key = alternatives.map(b => `${b.item} ×${b.count}`).join(' или ');
      choices.set(key, (choices.get(key) ?? 0) + 1);
    } else {
      const branch = alternatives[0];
      required.set(branch.item, (required.get(branch.item) ?? 0) + (Number(branch.count) || 1));
    }
  }
  return { filled, required: [...required.entries()], choices: [...choices.entries()] };
}
export function CubeResourceSummary({ matrix }: { matrix: Matrix }) {
  const summary = useMemo(() => summarizeCubeResources(matrix), [matrix]);
  return <details className="cube-resource-summary"><summary>Ресурсы на крафт · {summary.filled}/54 ячеек</summary>
    {!summary.filled && <p>Добавь предметы на грани куба.</p>}
    {summary.required.length > 0 && <ul>{summary.required.map(([item, count]) => <li key={item}><code>{item}</code><strong>×{count}</strong></li>)}</ul>}
    {summary.choices.length > 0 && <><p>Альтернативы (один вариант на ячейку):</p><ul>{summary.choices.map(([choice, cells]) => <li key={choice}><code>{choice}</code><strong>{cells} яч.</strong></li>)}</ul></>}
  </details>;
}
