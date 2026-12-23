import { useEffect, useRef, useState } from 'react';
import { type ResourceAnnotationPatch, type ResourceProfile, updateResourceAnnotation } from '../../services/api/resourceCatalog';
import { ApiConflictError } from '../../services/api/client';

type Props = { serverId: string; profile: ResourceProfile; onClose: () => void; onSaved: (profile: ResourceProfile) => void; onReload: () => void };

export function ResourceAnnotationDialog({ serverId, profile, onClose, onSaved, onReload }: Props) {
  const original = profile.annotation;
  const [values, setValues] = useState({
    tags: original.tags.join(', '), purpose: original.purpose ?? '', local_notes: original.local_notes ?? '',
    rarity: original.rarity ?? '', color: original.color ?? '', form: original.form ?? '',
    category: original.category ?? '', material: original.material ?? '', roles: original.roles?.join(', ') ?? ''
  });
  const [noRoles,setNoRoles] = useState(Array.isArray(original.roles) && original.roles.length===0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const request = useRef<AbortController | null>(null);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); return () => request.current?.abort(); }, []);
  const field = (name: keyof typeof values, value: string) => setValues(prev => ({ ...prev, [name]: value }));
  const trimmed = (value: string) => value.trim() || null;
  async function save() {
    if (busy || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(''); setConflict(false);
    const patch: ResourceAnnotationPatch = {
      raw: profile.item.raw, expected_revision: original.revision,
      tags: [...new Set(values.tags.split(',').map(s => s.trim()).filter(Boolean))],
      purpose: trimmed(values.purpose), local_notes: trimmed(values.local_notes), rarity: trimmed(values.rarity),
      color: trimmed(values.color), form: trimmed(values.form), category: trimmed(values.category), material: trimmed(values.material),
      roles: noRoles ? [] : trimmed(values.roles) ? [...new Set(values.roles.split(',').map(s=>s.trim()).filter(Boolean))] : null
    };
    try {
      const updated = await updateResourceAnnotation(serverId, patch, controller.signal);
      if (!controller.signal.aborted) { onSaved(updated); onClose(); }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof Error ? reason.message : 'Не удалось сохранить описание.');
        setConflict(reason instanceof ApiConflictError);
      }
    } finally { if (!controller.signal.aborted) { setBusy(false); request.current = null; } }
  }
  return <div className="resource-dialog-backdrop" onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="resource-dialog" role="dialog" aria-modal="true" aria-label="Редактировать описание" onKeyDown={event => { if (event.key === 'Escape' && !busy) { event.stopPropagation(); onClose(); } }}>
      <header><h2>✏️ Редактировать описание</h2><button type="button" aria-label="Закрыть" className="resource-quiet" disabled={busy} onClick={onClose}>×</button></header>
      <p className="resource-muted">{profile.item.name} · {profile.item.raw}</p>
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <label>Ярлыки (через запятую)<input ref={first} value={values.tags} onChange={event => field('tags', event.target.value)} disabled={busy} /></label>
        <label>Назначение<textarea rows={2} value={values.purpose} onChange={event => field('purpose', event.target.value)} disabled={busy} /></label>
        <div className="resource-edit-grid">
          <label>Категория<input value={values.category} onChange={event => field('category', event.target.value)} disabled={busy} placeholder={profile.global.category ?? 'Авто'} /></label>
          <label>Материал<input value={values.material} onChange={event => field('material', event.target.value)} disabled={busy} placeholder={profile.global.material ?? 'Авто'} /></label>
          <label>Редкость<input value={values.rarity} onChange={event => field('rarity', event.target.value)} disabled={busy} /></label>
          <label>Цвет<input value={values.color} onChange={event => field('color', event.target.value)} disabled={busy} /></label>
          <label>Форма<input value={values.form} onChange={event => field('form', event.target.value)} disabled={busy} /></label>
        </div>
        <label>Роли (через запятую)<input value={values.roles} onChange={event=>field('roles',event.target.value)} disabled={busy || noRoles} placeholder={profile.global.roles.join(', ') || 'Авто'}/></label>
        <label className="resource-role-clear"><input type="checkbox" checked={noRoles} onChange={event=>setNoRoles(event.target.checked)} disabled={busy}/> Не указывать роли</label>
        <label>Заметка для текущего сервера<textarea rows={3} value={values.local_notes} onChange={event => field('local_notes', event.target.value)} disabled={busy} /></label>
        <small className="resource-muted">Пустые поля сохраняют автоматические сведения, если они доступны. Редкость указывайте только при наличии подтверждения. Описание и заметка сохраняются для текущего сервера {serverId}.</small>
        {error && <div role="alert" className="resource-error">{error}</div>}
        <footer>{conflict && <button type="button" className="resource-quiet" onClick={onReload}>Обновить карточку</button>}
          <button type="button" className="resource-quiet" disabled={busy} onClick={onClose}>Отмена</button>
          <button type="submit" disabled={busy || conflict}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
        </footer>
      </form>
    </section>
  </div>;
}
