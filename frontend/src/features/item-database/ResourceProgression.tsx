import type { ResourceProgression, ResourceStage } from '../../services/api/resourceCatalog';
import './ResourceProgression.css';

export const STAGE_LABELS: Record<ResourceStage, string> = {
  0: 'Неизвестно', 1: 'Старт', 2: 'Ранняя игра', 3: 'Раннее развитие', 4: 'Мидгейм',
  5: 'Позднее развитие', 6: 'Эндгейм', 7: 'Финальный этап'
};
export const STAGES: ResourceStage[] = [1, 2, 3, 4, 5, 6, 7, 0];
const CONFIDENCE_LABELS = {high:'Высокая', medium:'Средняя', low:'Низкая', unknown:'Нет данных'};

function stageNumber(value: ResourceProgression | undefined): ResourceStage {
  return value?.stage != null && STAGES.includes(value.stage) ? value.stage : 0;
}
function stageLabel(value: ResourceProgression | undefined): string {
  const stage = stageNumber(value);
  return value?.label?.trim() || STAGE_LABELS[stage];
}

export type StageChange = (stage: Exclude<ResourceStage, 0> | null) => void;
export function ResourceStageBadge({ progression, compact = true, onChange, disabled = false, itemName }: { progression?: ResourceProgression; compact?: boolean; onChange?: StageChange; disabled?: boolean; itemName?: string }) {
  const stage = stageNumber(progression);
  const title = !progression ? 'Этап ещё не рассчитан' : stage ? `Этап ${stage}: ${stageLabel(progression)}` : 'Этап неизвестен';
  const label = stage ? (compact ? `Этап ${stage}` : `Этап ${stage} · ${stageLabel(progression)}`) : (compact ? 'Этап ?' : progression ? 'Этап неизвестен' : 'Этап не рассчитан');
  const manual = progression?.manual === true;
  const description = `${title}${manual ? ' · задан вручную' : ' · автоматически'}`;
  if (!onChange || !Number.isInteger(progression?.revision)) return <span className="resource-stage-badge" data-stage={stage} title={description} aria-label={description}>{label}{manual && <span aria-hidden="true"> ✎</span>}</span>;
  return <label className="resource-stage-picker" onClick={event => event.stopPropagation()}>
    <span className="resource-stage-badge" data-stage={stage} aria-hidden="true" title={description}>{label}{manual ? ' ✎' : ''} <span>▾</span></span>
    <select aria-label={`Изменить этап${itemName ? `: ${itemName}` : ''}`} title={description} value={manual && stage ? String(stage) : 'auto'} disabled={disabled}
      onChange={event => onChange(event.target.value === 'auto' ? null : Number(event.target.value) as Exclude<ResourceStage,0>)}>
      <option value="auto">↺ Автоматически{progression?.automatic_stage ? ` (${STAGE_LABELS[progression.automatic_stage]})` : ''}</option>
      {STAGES.filter(value => value !== 0).map(value => <option value={value} key={value}>{value}. {STAGE_LABELS[value]}</option>)}
    </select>
  </label>;
}

export function ResourceProgressionDetails({ progression, readOnly = false, onChange, disabled, itemName }: { progression?: ResourceProgression; readOnly?: boolean; onChange?: StageChange; disabled?: boolean; itemName?: string }) {
  const score = progression?.confidence_score;
  const hasScore = progression?.confidence !== 'unknown' && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1;
  const confidence = progression?.confidence && CONFIDENCE_LABELS[progression.confidence] || 'Нет данных';
  const reasons = progression?.reasons ?? [];
  const limitations = progression?.limitations ?? [];
  return <section className="resource-progression-details" aria-label="Этап развития">
    <header><strong>📈 Этап развития</strong>{readOnly && <span className="resource-stage-readonly">Только чтение</span>}</header>
    <div className="resource-stage-information">
      <ResourceStageBadge progression={progression} compact={false} onChange={readOnly ? undefined : onChange} disabled={disabled} itemName={itemName} />
      <span className="resource-stage-confidence">{progression?.manual ? `Задано вручную · Автооценка: ${progression.automatic_stage ? `этап ${progression.automatic_stage}` : 'неизвестно'}` : <>Уверенность: {confidence}{hasScore ? ` · ${Math.round(score*100)}%` : ''}</>}</span>
    </div>
    <small className="resource-muted">Оценка прогрессии, а не цена, редкость или ограничение доступа.</small>
    {progression?.stage_band && progression.stage_band[0] !== progression.stage_band[1] && <small className="resource-muted">Типичный диапазон: этапы {progression.stage_band[0]}–{progression.stage_band[1]} (не гарантированная доступность).</small>}
    {!!(reasons.length || limitations.length) && <details className="resource-stage-reasons">
      <summary>Почему такой этап? ({reasons.length + limitations.length})</summary>
      {!!reasons.length && <><strong>Основания</strong><ul>{reasons.map((reason,i)=><li key={`reason-${i}`}>{reason}</li>)}</ul></>}
      {!!limitations.length && <><strong>Ограничения</strong><ul>{limitations.map((limitation,i)=><li key={`limit-${i}`}>{limitation}</li>)}</ul></>}
    </details>}
  </section>;
}
