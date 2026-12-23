import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { manualPriceIdentity, mergeEffectiveItemPrices, saveManualItemPrice, revokeManualItemPrice, type ManualItemPricesResponse } from '../../services/api/manualItemPrices';
import type { ItemPriceFlag, ItemPriceRule } from '../../services/api/itemPrices';
import { matchItemPrice } from './itemPrices';
import './ManualItemPriceDialog.css';

export type ManualItemPriceDialogProps = {
  targetRaw: string;
  serverId: string;
  manualSnapshot: ManualItemPricesResponse;
  installedRules: ItemPriceRule[];
  onSaved: (snapshot: ManualItemPricesResponse) => void;
  onClose: () => void;
};

export function parseManualPriceTarget(raw: string): { registryName: string; meta: number; nbt: string | null } | null {
  const value = raw.trim().replace(/\s*\*\s*\d+\s*$/, '');
  const match = value.match(/^(?:<([^<>]+)>|([^<>]+?))(?:\.withTag\(([\s\S]*)\))?$/);
  if (!match) return null;
  const token = (match[1] ?? match[2]).trim();
  const identity = token.match(/^([^:<>\s*]+:[^:<>\s*]+)(?::(\d+))?$/);
  if (!identity || identity[1].startsWith('ore:')) return null;
  const meta = Number(identity[2] ?? 0);
  const nbt = match[3]?.trim() ?? null;
  if (!Number.isSafeInteger(meta) || meta > 2147483647 || (nbt !== null && (!nbt.startsWith('{') || !nbt.endsWith('}')))) return null;
  return { registryName: identity[1], meta, nbt };
}

export function ManualItemPriceDialog({ targetRaw, serverId, manualSnapshot, installedRules, onSaved, onClose }: ManualItemPriceDialogProps) {
  const target = parseManualPriceTarget(targetRaw);
  const [exactNbt, setExactNbt] = useState(Boolean(target?.nbt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);
  const flags: ItemPriceFlag[] = exactNbt && target?.nbt ? ['META', 'NBT'] : ['META'];
  const nbt = flags.includes('NBT') ? target?.nbt ?? null : null;
  const identity = target ? manualPriceIdentity({ ...target, flags, nbt }) : '';
  const pending = manualSnapshot.changes.find(change => manualPriceIdentity(change.rule) === identity);
  const effective = mergeEffectiveItemPrices(installedRules, manualSnapshot.prices);
  const exactRule = effective.find(rule => manualPriceIdentity(rule) === identity);
  const match = target ? matchItemPrice(`<${target.registryName}:${target.meta}>${nbt ? '.withTag(' + nbt + ')' : ''}`, effective) : null;
  const effectivePrice = exactRule?.price ?? (match?.status === 'exact' ? match.price : null);
  const [price, setPrice] = useState(effectivePrice === null ? '' : String(effectivePrice));
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setPrice(effectivePrice === null ? '' : String(effectivePrice)); }, [effectivePrice, dirty]);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => { if (event.key === 'Escape' && !pendingRef.current) onClose(); };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [onClose]);

  const numericPrice = Number(price.trim().replace(',', '.'));
  const validPrice = Boolean(price.trim()) && Number.isFinite(numericPrice) && numericPrice > 0;
  async function submit(revoke = false) {
    if (pendingRef.current || !target || (!revoke && !validPrice) || (revoke && !pending)) return;
    pendingRef.current = true; setBusy(true); setError('');
    try {
      const current = revoke
        ? await revokeManualItemPrice(serverId, pending!.id, manualSnapshot.revision)
        : await saveManualItemPrice(serverId, { ...target, flags, nbt, price: numericPrice, expected_revision: manualSnapshot.revision });
      onSaved(current);
      onClose();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { pendingRef.current = false; setBusy(false); }
  }
  return createPortal(<div className="manual-price-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="manual-price-dialog" role="dialog" aria-modal="true" aria-labelledby="manual-price-title">
      <header><h2 id="manual-price-title">Минимальная цена</h2><button type="button" className="ghost-button" aria-label="Закрыть" disabled={busy} onClick={onClose}>×</button></header>
      {target ? <>
        <div className="manual-price-target"><strong>{target.registryName}</strong> · Meta: {target.meta}</div>
        <div className="manual-price-status">{pending ? 'Ожидает переноса на игровой сервер' : effectivePrice !== null ? `Текущая цена: ${effectivePrice} куб. / шт.` : 'Цена для этого предмета не указана'}</div>
        <form onSubmit={event => { event.preventDefault(); void submit(); }}>
          <label className="field-block"><span>Цена за 1 шт. (куб.)</span><input ref={inputRef} value={price} inputMode="decimal" disabled={busy} onChange={event => { setDirty(true); setPrice(event.target.value); }} placeholder="0.00" /></label>
          {target.nbt ? <label className="manual-price-check"><input type="checkbox" checked={exactNbt} disabled={busy} onChange={event => { setExactNbt(event.target.checked); setDirty(false); }} />Только с этим NBT</label> : null}
          {exactNbt && nbt ? <details><summary>Посмотреть NBT</summary><pre>{nbt}</pre></details> : null}
          {!exactNbt ? <small>Цена относится к этому ID и Meta без ограничения NBT.</small> : null}
          <small>Изменение остаётся на сайте. Цена в игре не меняется до отдельного переноса через MCP.</small>
          {error ? <div role="alert" className="manual-price-error">{error}</div> : null}
          <div className="manual-price-actions">
            {pending ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void submit(true)}>Отменить правку</button> : null}
            <button type="submit" disabled={!validPrice || busy}>{busy ? 'Сохранение…' : 'Сохранить цену'}</button>
          </div>
        </form>
      </> : <div role="alert">Выберите конкретный предмет с точным Meta. Группы и wildcard нельзя использовать для цены.</div>}
    </section>
  </div>, document.body);
}

export default ManualItemPriceDialog;
