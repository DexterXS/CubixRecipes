import { useState } from 'react';
import { apiPath, request } from '../../services/api/client';
import './UnifiedCubixVariants.css';

export type CubixVariant = { id: string; filePath: string; output: string; source: string; active: boolean; preferred?: boolean };
export type CubixVariantDraft = { output: string; source: string };
export function UnifiedCubixVariants({ onLoad, getDraft }: { onLoad: (variant: CubixVariant) => Promise<void>; getDraft: () => CubixVariantDraft | null }) {
  const [variants, setVariants] = useState<CubixVariant[]>([]);
  const [query, setQuery] = useState('');
  const [file, setFile] = useState('');
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<CubixVariant | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function loadList() {
    setBusy(true); setStatus('');
    try { const result = await request<{ variants: CubixVariant[] }>(apiPath('/admin/cubixcraft-variants')); setVariants(result.variants ?? []); }
    catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function choose(variant: CubixVariant) {
    if (!window.confirm('Открыть вариант в текущем редакторе? Несохранённые изменения могут быть заменены.')) return;
    setBusy(true); setStatus('');
    try { await onLoad(variant); setSelection(variant); setFile(variant.filePath); setStatus('Открыто для редактирования в общем NEI.'); }
    catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function saveDraft() {
    const draft = getDraft();
    if (!draft) { setStatus('Проверь результат и ингредиенты.'); return; }
    if (!file) { setStatus('Выбери файл существующего варианта.'); return; }
    setBusy(true); setStatus('');
    try {
      const result = await request<{ ok: boolean; variant: CubixVariant }>(apiPath('/admin/cubixcraft-variants/draft'), { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ filePath:file, output:draft.output, source:draft.source }) });
      setVariants(old => [result.variant, ...old.filter(v => v.id !== result.variant.id)]);
      setSelection(result.variant);
      setStatus(result.variant.active ? 'Этот вариант уже активен; состояние не изменено.' : 'Копия сохранена как неактивный вариант. Исходный рецепт не изменён.');
    } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  const files = [...new Set(variants.map(v => v.filePath))];
  const needle = query.trim().toLowerCase();
  const filtered = variants.filter(v => (!file || v.filePath === file) && (!needle || `${v.output} ${v.source}`.toLowerCase().includes(needle)));
  return <details className="unified-cubix-variants" open={open} onToggle={event => {
    const next = event.currentTarget.open;
    if (next !== open) { setOpen(next); if (next) void loadList(); }
  }}>
    <summary>Сохранённые варианты CubixCraft</summary>
    {open && <div className="unified-cubix-variant-content">
      <div className="unified-cubix-variant-toolbar"><select aria-label="Файл вариантов CubixCraft" value={file} onChange={event => setFile(event.target.value)}><option value="">Все файлы</option>{files.map(path => <option key={path} value={path}>{path.split(/[\\/]/).pop() || path}</option>)}</select><button type="button" className="ghost-button" disabled={busy} onClick={loadList}>Обновить</button></div>
      <input aria-label="Поиск вариантов CubixCraft" placeholder="Поиск по предмету" value={query} onChange={event => setQuery(event.target.value)} />
      <div className="unified-cubix-variant-list">{filtered.slice(0,100).map(v => <button key={v.id} type="button" className={`ghost-button ${selection?.id === v.id ? 'is-active' : ''}`} disabled={busy} onClick={() => void choose(v)}><span>{v.active ? '★' : '☆'}</span><code>{v.output}</code><span>{v.active ? 'активен' : 'черновик'}</span></button>)}</div>
      {filtered.length > 100 && <small>Показаны первые 100 из {filtered.length}. Уточни поиск.</small>}
      {!filtered.length && !busy && <small>Нет совпадений</small>}
      <button type="button" disabled={busy || !file} onClick={saveDraft} className="secondary-button">Сохранить как новый черновик</button>
      <small>Редактирование и копирование здесь. Активация и публикация в .zs пока в старом разделе CubixCraft.</small>
      {status && <p role="status">{status}</p>}
    </div>}
  </details>;
}
