import { useState } from 'react';
import { apiPath, request, requestBlob } from '../../services/api/client';
import { buildPublishedVariantFile, extractVariantBlocks } from './variantFile';
import './UnifiedCubixVariants.css';

export type CubixVariant = { id: string; filePath: string; output: string; source: string; active: boolean; preferred?: boolean };
export type CubixVariantDraft = { output: string; source: string };
type CloudFile = { path: string; name: string; recipeCount?: number; size?: number };
type Props = { onLoad: (variant: CubixVariant) => Promise<void>; getDraft: () => CubixVariantDraft | null };
const basename = (path: string) => path.replace(/\\/g, '/').split('/').filter(Boolean).pop() || path;

export function UnifiedCubixVariants({ onLoad, getDraft }: Props) {
  const [variants, setVariants] = useState<CubixVariant[]>([]);
  const [cloudFiles, setCloudFiles] = useState<CloudFile[]>([]);
  const [query, setQuery] = useState('');
  const [file, setFile] = useState('');
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<CubixVariant | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  async function loadList() {
    setBusy(true); setStatus('');
    try {
      const [variantResult, fileResult] = await Promise.all([
        request<{ variants: CubixVariant[] }>(apiPath('/admin/cubixcraft-variants')),
        request<{ files: CloudFile[] }>(apiPath('/admin/zs-cloud/files')).catch(() => ({ files: [] }))
      ]);
      setVariants(variantResult.variants ?? []);
      setCloudFiles((fileResult.files ?? []).filter((entry) => /\.zs$/i.test(entry.path || entry.name)));
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function choose(variant: CubixVariant) {
    if (!window.confirm('Открыть вариант в текущем редакторе? Несохранённые изменения могут быть заменены.')) return;
    setBusy(true); setStatus('');
    try { await onLoad(variant); setSelection(variant); setFile(variant.filePath); setStatus('Открыто для редактирования в общем NEI.'); }
    catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function setActive(variant: CubixVariant, active: boolean) {
    const action = active ? 'Активировать' : 'Деактивировать';
    if (!window.confirm(`${action} вариант ${variant.output}?`)) return;
    setBusy(true); setStatus('');
    try {
      const result = await request<{ ok: boolean; variant: CubixVariant }>(apiPath(`/admin/cubixcraft-variants/${encodeURIComponent(variant.id)}`), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active })
      });
      setVariants((current) => current.map((item) => item.id === variant.id ? result.variant : item));
      setSelection(result.variant); setStatus(active ? 'Вариант активирован.' : 'Вариант деактивирован.');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function remove(variant: CubixVariant) {
    if (!window.confirm(`Удалить вариант ${variant.output} из списка? Это не изменит .zs-файл.`)) return;
    setBusy(true); setStatus('');
    try {
      await request<{ ok: boolean }>(apiPath(`/admin/cubixcraft-variants/${encodeURIComponent(variant.id)}`), { method: 'DELETE' });
      setVariants((current) => current.filter((item) => item.id !== variant.id));
      if (selection?.id === variant.id) setSelection(null);
      setStatus('Вариант удалён из списка.');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function readSelectedFile() {
    if (!file) throw new Error('Сначала выбери .zs-файл.');
    const downloaded = await requestBlob(apiPath(`/admin/zs-cloud/files/download?path=${encodeURIComponent(file)}`));
    return { text: await downloaded.blob.text(), path: file };
  }

  async function importPublishedFile() {
    if (!file) { setStatus('Сначала выбери .zs-файл из облака.'); return; }
    if (!window.confirm(`Импортировать опубликованные рецепты из ${basename(file)}? Существующие выключенные варианты не будут включены автоматически.`)) return;
    setBusy(true); setStatus('');
    try {
      const current = await readSelectedFile();
      const blocks = extractVariantBlocks(current.text);
      if (!blocks.length) throw new Error('В выбранном файле не найдено рецептов CubixCraft.');
      const result = await request<{ ok: boolean; variants: CubixVariant[] }>(apiPath('/admin/cubixcraft-variants/sync'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: current.path, recipes: blocks.map((block) => ({ output: block.output, source: block.source })) })
      });
      setVariants((currentVariants) => {
        const merged = new Map(currentVariants.map((item) => [item.id, item]));
        (result.variants ?? []).forEach((item) => merged.set(item.id, item));
        return [...merged.values()];
      });
      setStatus(`Импортировано рецептов: ${blocks.length}. Файл не изменён.`);
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function publishSelectedFile() {
    if (!file) { setStatus('Сначала выбери .zs-файл из облака.'); return; }
    setBusy(true); setStatus('');
    try {
      // Re-read the server-side state immediately before publishing. The star
      // means “use on next publish”; it does not change the .zs file itself.
      const fresh = await request<{ variants: CubixVariant[] }>(apiPath(`/admin/cubixcraft-variants?file_path=${encodeURIComponent(file)}`));
      const tracked = fresh.variants ?? [];
      if (!tracked.length) throw new Error('Сначала импортируй этот .zs-файл: в списке нет сохранённых вариантов.');
      const current = await readSelectedFile();
      const publishedCount = extractVariantBlocks(current.text).length;
      const active = tracked.filter((variant) => variant.active);
      const message = `Заменить ${publishedCount} опубликованных рецептов на ${active.length} активных в ${basename(file)}? Все сторонние блоки будут сохранены.`;
      if (!window.confirm(message)) return;
      const activeSources = active.map((variant) => variant.preferred && !variant.source.startsWith('// CubixRecipes:preferred')
        ? `// CubixRecipes:preferred\n${variant.source}`
        : variant.source);
      const source = buildPublishedVariantFile(current.text, activeSources);
      const result = await request<{ ok: boolean; path: string }>(apiPath('/admin/zs-cloud/files/upload'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: basename(current.path), text: source, mode: 'overwrite' })
      });
      setVariants((currentVariants) => {
        const merged = new Map(currentVariants.map((item) => [item.id, item]));
        tracked.forEach((item) => merged.set(item.id, item));
        return [...merged.values()];
      });
      setStatus(`Опубликовано: ${active.length} рецептов в ${basename(result.path || current.path)}.`);
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function saveDraft() {
    const draft = getDraft();
    if (!draft) { setStatus('Проверь результат и ингредиенты.'); return; }
    if (!file) { setStatus('Выбери файл существующего варианта.'); return; }
    setBusy(true); setStatus('');
    try {
      const result = await request<{ ok: boolean; variant: CubixVariant }>(apiPath('/admin/cubixcraft-variants/draft'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filePath: file, output: draft.output, source: draft.source })
      });
      setVariants((old) => [result.variant, ...old.filter((v) => v.id !== result.variant.id)]);
      setSelection(result.variant); setStatus(result.variant.active ? 'Этот вариант уже активен; состояние не изменено.' : 'Копия сохранена как неактивный вариант. Исходный рецепт не изменён.');
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  const files = [...new Set([...variants.map((v) => v.filePath), ...cloudFiles.map((v) => v.path)])].filter(Boolean);
  const needle = query.trim().toLowerCase();
  const filtered = variants.filter((v) => (!file || v.filePath === file) && (!needle || `${v.output} ${v.source}`.toLowerCase().includes(needle)));
  return <details className="unified-cubix-variants" open={open} onToggle={(event) => {
    const next = event.currentTarget.open;
    if (next !== open) { setOpen(next); if (next) void loadList(); }
  }}>
    <summary>Сохранённые варианты CubixCraft</summary>
    {open && <div className="unified-cubix-variant-content">
      <div className="unified-cubix-variant-toolbar"><select aria-label="Файл вариантов CubixCraft" value={file} onChange={(event) => setFile(event.target.value)}><option value="">Все файлы</option>{files.map((path) => <option key={path} value={path}>{basename(path)}</option>)}</select><button type="button" className="ghost-button" disabled={busy} onClick={() => void loadList()}>Обновить</button></div>
      <div className="unified-cubix-file-actions"><button type="button" className="secondary-button" disabled={busy || !file} onClick={() => void importPublishedFile()}>Импортировать из .zs</button><button type="button" className="primary-button" disabled={busy || !file} onClick={() => void publishSelectedFile()}>Опубликовать активные</button></div>
      <input aria-label="Поиск вариантов CubixCraft" placeholder="Поиск по предмету" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="unified-cubix-variant-list">{filtered.slice(0, 100).map((variant) => <div key={variant.id} className="unified-cubix-variant-row"><button type="button" className={`ghost-button ${selection?.id === variant.id ? 'is-active' : ''}`} disabled={busy} onClick={() => void choose(variant)}><span>{variant.active ? '★' : '☆'}</span><code>{variant.output}</code><span>{variant.active ? 'активен' : 'черновик'}</span></button><button type="button" className="ghost-button" disabled={busy} onClick={() => void setActive(variant, !variant.active)}>{variant.active ? 'Выкл.' : 'Вкл.'}</button><button type="button" className="ghost-button danger-button" disabled={busy} onClick={() => void remove(variant)} aria-label={`Удалить ${variant.output}`}>×</button></div>)}</div>
      {filtered.length > 100 && <small>Показаны первые 100 из {filtered.length}. Уточни поиск.</small>}
      {!filtered.length && !busy && <small>Нет совпадений</small>}
      <button type="button" disabled={busy || !file} onClick={() => void saveDraft()} className="secondary-button">Сохранить как новый черновик</button>
      <small>Импорт и публикация выполняются только по явной кнопке. Публикация перечитывает свежий .zs и сохраняет сторонние блоки.</small>
      {status && <p role="status">{status}</p>}
    </div>}
  </details>;
}
