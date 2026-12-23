import { useState } from 'react';
import { importMinimumItemPrices, previewMinimumItemPricesImport, type ItemPriceRule, type ItemPricesDiff, type ItemPricesPayload, type ItemPricesResponse } from '../../services/api/itemPrices';
import { validateItemPricesPayload } from './itemPrices';
import './ItemPricesPanel.css';

type Props = {
  canManage: boolean;
  current: ItemPricesResponse;
  status?: string;
  onRefresh: () => void;
  onImported: (response: ItemPricesResponse & ItemPricesDiff) => void;
};

function fileData(file: File): Promise<unknown> {
  if (typeof file.text === 'function') return file.text().then((text) => JSON.parse(text) as unknown);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try { resolve(JSON.parse(String(reader.result ?? '')) as unknown); }
      catch (error) { reject(error); }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Не удалось прочитать файл.'));
    reader.readAsText(file);
  });
}

export function ItemPricesPanel({ canManage, current, status: externalStatus, onRefresh, onImported }: Props) {
  const [mode, setMode] = useState<'replace' | 'merge'>('merge');
  const [payload, setPayload] = useState<ItemPricesPayload | ItemPriceRule[] | null>(null);
  const [incomingCount, setIncomingCount] = useState(0);
  const [fileName, setFileName] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [diff, setDiff] = useState<ItemPricesDiff | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file?: File) {
    if (!file) return;
    setError(''); setStatus(''); setDiff(null); setPayload(null); setIncomingCount(0); setFileName(file.name);
    setBusy(true);
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Файл больше 20 МБ.');
      const value = await fileData(file);
      const validation = validateItemPricesPayload(value);
      if (!validation.ok) { setError(validation.error); return; }
      setPayload(value as ItemPricesPayload | ItemPriceRule[]);
      setIncomingCount(validation.rules.length);
      setStatus(`Проверено правил: ${validation.rules.length}`);
    } catch (reason) {
      setError(reason instanceof Error ? `JSON: ${reason.message}` : 'Не удалось прочитать JSON.');
    } finally { setBusy(false); }
  }

  async function preview() {
    if (!payload) return;
    setBusy(true); setError('');
    try {
      const next = await previewMinimumItemPricesImport({ mode, data: payload, expected_revision: current.revision });
      setDiff(next); setStatus('Предпросмотр обновлён. Сервер ничего не изменял.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function apply() {
    if (!payload || !diff) return;
    if (diff.revision !== current.revision) {
      setError('Данные на сервере изменились после предпросмотра. Обновите цены и повторите предпросмотр.');
      setDiff(null);
      return;
    }
    const changeSummary = `Текущих: ${current.prices.length}, входящих: ${incomingCount}, итог: ${diff.final_count}. Добавится: ${diff.added}, обновится: ${diff.updated}, удалится: ${diff.removed}.`;
    if (!window.confirm(`${mode === 'replace' ? 'Заменить текущие правила?' : 'Применить изменения?'} ${changeSummary}${mode === 'replace' ? ' Отсутствующие правила будут удалены.' : ''}`)) return;
    setBusy(true); setError('');
    try {
      const next = await importMinimumItemPrices({ mode, data: payload, expected_revision: diff.revision });
      onImported(next); setStatus(`Импорт завершён: ${next.final_count ?? next.prices.length} правил.`); setDiff(null); setPayload(null); setIncomingCount(0); setFileName('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  function downloadCurrent() {
    const blob = new Blob([JSON.stringify({ successful: true, data: { prices: current.prices } }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = 'cubix-item-prices.json'; link.click(); URL.revokeObjectURL(url);
  }

  if (!canManage) return <div className="inline-hint inline-hint-warning">Импорт минимальных цен доступен только администраторам.</div>;
  return (
    <div className="item-prices-panel">
      <div className="item-prices-toolbar">
        <label className="field-block"><span>Режим</span><select disabled={busy} value={mode} onChange={(event) => { setMode(event.target.value as 'replace' | 'merge'); setDiff(null); }}><option value="merge">Merge: добавить и обновить</option><option value="replace">Полная замена</option></select></label>
        <label className="item-prices-file"><span>JSON с ценами</span><input disabled={busy} type="file" accept="application/json,.json" onChange={(event) => void handleFile(event.target.files?.[0])} /></label>
      </div>
      <div className="item-prices-actions">
        <button type="button" className="secondary-button" disabled={!payload || busy} onClick={() => void preview()}>Показать изменения</button>
        <button type="button" disabled={!payload || !diff || busy} onClick={() => void apply()}>Импортировать</button>
        <button type="button" className="ghost-button" disabled={busy} onClick={onRefresh}>Обновить цены</button>
        <button type="button" className="ghost-button" disabled={!current.prices.length} onClick={downloadCurrent}>Скачать текущие</button>
      </div>
      {fileName ? <div className="item-prices-meta">Файл: <strong>{fileName}</strong> · входящих правил: {incomingCount}</div> : null}
      {diff ? <div className="item-prices-diff" aria-label="item-prices-diff"><span>Добавлено: <b>{diff.added}</b></span><span>Обновлено: <b>{diff.updated}</b></span><span>Без изменений: <b>{diff.unchanged}</b></span><span>Удалено: <b>{diff.removed}</b></span><span>Итого: <b>{diff.final_count}</b></span></div> : null}
      {externalStatus ? <div className="inline-hint">{externalStatus}</div> : null}
      {status ? <div className="inline-hint inline-hint-success">{status}</div> : null}
      {error ? <div className="inline-hint inline-hint-warning">{error}</div> : null}
      <div className="item-prices-current">Текущая ревизия: <code>{current.revision ?? 'нет'}</code> · правил: <strong>{current.prices.length}</strong></div>
    </div>
  );
}
