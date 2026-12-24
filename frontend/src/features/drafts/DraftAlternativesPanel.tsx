import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getDraftAlternatives, updateDraftAlternatives, type DraftAlternativeRow, type DraftAlternativesReport } from '../../services/api/draftAlternatives';
import type { RecipeDraftTemplate } from '../../types';
import { DraftAlternativePreview } from './DraftAlternativePreview';
import './DraftAlternativesPanel.css';

interface Props {
  draft: RecipeDraftTemplate;
  scope: string;
  renderIcon?: (raw: string) => ReactNode;
  resolveTitle?: (raw: string) => string;
  onUpdated: (template: RecipeDraftTemplate, scope: string) => void;
  onReload?: () => void;
  onPending?: (draftId: string, scope: string, pending: boolean) => void;
}

const stationNames: Record<string, string> = {
  crafting: 'Верстак', inventory: 'Инвентарь', furnace: 'Печь', avaritia: 'Аварития',
  hypercube: 'Гиперкуб', cubixcraft: 'CubixCraft', unknown: 'Неизвестная станция'
};

function Row({ row, excluded, editable, pending, onChange, renderIcon, resolveTitle }: {
  row: DraftAlternativeRow; excluded: boolean; editable: boolean; pending: boolean; onChange: () => void;
  renderIcon?: (raw:string)=>ReactNode; resolveTitle?: (raw:string)=>string;
}) {
  const available = row.removable && Boolean(row.statement);
  return (
    <li className="draft-alternative-row" data-availability={available ? 'known' : 'opaque'} data-remove={excluded}>
      <label className="draft-alternative-choice">
        <input type="checkbox" checked={!excluded} disabled={!available || !editable || pending}
          onChange={onChange} aria-label={`Сохранить старый крафт ${row.id}`}/>
        <span>
          <strong>{stationNames[row.station] ?? row.station} · {row.recipe_type}</strong>
          <small>{row.scope === 'station_group' ? 'Группа станции: удаляется целиком одним вызовом' : row.scope === 'exact_matrix' ? 'Точный рецепт' : 'Недоступен для точного удаления'}</small>
          <small>{excluded ? 'Будет удалён при применении экспортированного скрипта' : 'Останется без изменений'}</small>
        </span>
      </label>
      <ul className="draft-alternative-sources">
        {row.sources.map(source => <li key={`${source.kind}:${source.id}`}>
          {source.kind === 'native' ? 'Сервер' : 'Скрипт'} · {source.label}
          {!source.details_available ? ' · без точных данных' : ''}
        </li>)}
      </ul>
      {row.reason ? <small className="draft-alternative-reason">{row.reason}</small> : null}
      <DraftAlternativePreview row={row} renderIcon={renderIcon} resolveTitle={resolveTitle}/>
      {available && row.statement && <small>Команда при снятой отметке:</small>}
      {available && row.statement && <code className="draft-alternative-command">{row.statement}</code>}
    </li>
  );
}

export function DraftAlternativesPanel({ draft, scope, onUpdated, onReload, onPending, renderIcon, resolveTitle }: Props) {
  const [report, setReport] = useState<DraftAlternativesReport | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const locked = useRef(false);
  const reload = useRef(onReload); reload.current = onReload;
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (draft.localOnly) return;
    let cancelled = false;
    setError('');
    getDraftAlternatives(draft.id).then(result => {
      if (result.draft_id !== draft.id || !Array.isArray(result.rows) || !Array.isArray(result.excluded_ids) || !Array.isArray(result.stale_ids)) throw new Error('Сервер вернул неполный или другой список альтернатив.');
      if (!cancelled) {
        setReport(result);
        if (result.updated_at !== draft.updatedAt) reload.current?.();
      }
    }).catch(err => {
      if (!cancelled) {setReport(null);setError(err instanceof Error ? err.message : String(err));}
    });
    return () => { cancelled = true; };
  }, [scope, draft.id, draft.localOnly, attempt, draft.updatedAt]);

  if (draft.localOnly) return <p className="draft-alternatives-empty">Альтернативные крафты: локальный черновик не синхронизирован. Удаление недоступно.</p>;

  async function save(nextIds: string[]) {
    if (!report || !report.can_edit || report.updated_at !== draft.updatedAt || locked.current) return;
    locked.current = true;
    setPending(true);
    setError('');
    onPending?.(draft.id, scope, true);
    try {
      const result = await updateDraftAlternatives(draft.id, report.updated_at, nextIds);
      // A server-confirmed mutation must update the shared draft even if the
      // detail panel was navigated away from while it was saving.
      onUpdated(result.template, scope);
      if (alive.current) setReport(result.alternatives);
    } catch (err) {
      if (alive.current) {
        setError(err instanceof Error ? err.message : String(err));
        // Retain the last confirmed choices; require explicit reload before retry.
        setReport(null);
      }
    } finally {
      onPending?.(draft.id, scope, false);
      locked.current = false;
      if (alive.current) setPending(false);
    }
  }

  if (!report) return <div className="draft-alternatives-empty" aria-live="polite">
    {error ? <>Не удалось получить альтернативные крафты: {error} <button type="button" onClick={()=>{onReload?.();setAttempt(a=>a+1)}}>Обновить</button></> : 'Проверяем альтернативные крафты…'}
  </div>;

  const excluded = new Set(report.excluded_ids);
  const editable = report.can_edit && report.updated_at === draft.updatedAt;
  const removable = report.rows.filter(row => row.removable && row.statement);
  const opaque = report.rows.filter(row => !row.removable || !row.statement);
  const problem = report.stale_ids.length > 0 || report.excluded_ids.some(id => !removable.some(row=>row.id === id));
  if (!report.rows.length && !excluded.size && !report.legacy_removal) {
    return <p className="draft-alternatives-empty">Нет альтернативных крафтов в доступных данных{report.complete ? '.' : ' (покрытие неполное).'}</p>;
  }
  const renderRow = (row: DraftAlternativeRow) => <Row key={row.id} row={row} excluded={excluded.has(row.id)} editable={editable} pending={pending} renderIcon={renderIcon} resolveTitle={resolveTitle}
    onChange={()=>{ const next = new Set(excluded); if(next.has(row.id)) next.delete(row.id); else next.add(row.id); void save([...next]); }} />;
  return (
    <details className="draft-alternatives" aria-label="Альтернативные крафты">
      <summary>
        <strong>Альтернативные крафты</strong>
        <span>{report.rows.length} · удалить: {excluded.size}{pending ? ' · сохранение…' : ''}</span>
      </summary>
      <div className="draft-alternatives-body">
        <p>✓ Оставить старый рецепт. Снимите отметку для добавления команды удаления перед новым крафтом при выгрузке. На сервере ничего не изменяется.</p>
        {!report.can_edit && <p>Изменять отметки может только автор черновика.</p>}
        {report.can_edit && !editable && <p role="alert">Версия черновика изменена. Обновите список черновиков перед редактированием.</p>}
        {!report.complete && <p>Показаны только доступные данные сервера/скриптов; отсутствие записи не гарантирует отсутствия рецепта.</p>}
        {problem && <p role="alert">Часть отметок устарела. Чтобы выгрузить рецепт, восстановите их или пересохраните выбор после обновления.</p>}
        {report.legacy_removal && <p role="alert">Черновик уже содержит команду удаления. Проверьте её перед выгрузкой.</p>}
        {removable.length > 0 && <><h4>Подтверждённые варианты</h4><ul className="draft-alternatives-list">{removable.map(renderRow)}</ul></>}
        {opaque.length > 0 && <><h4>Оставляем: недостаточно данных для безопасного удаления</h4><ul className="draft-alternatives-list">{opaque.map(renderRow)}</ul></>}
        {!report.rows.length && <p>Нет альтернативных крафтов в доступных данных.</p>}
        {report.notes.map((note,index)=><small key={index}>{note}</small>)}
        <div className="draft-alternative-actions">
          <button type="button" className="secondary-button" disabled={!editable || pending || !excluded.size} onClick={()=>void save([])}>Оставить все</button>
          <button type="button" className="secondary-button" disabled={pending} onClick={()=>{onReload?.();setAttempt(a=>a+1)}}>Обновить список</button>
          {pending && <small aria-live="polite">Сохраняются отметки…</small>}
        </div>
      </div>
    </details>
  );
}
