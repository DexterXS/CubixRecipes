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

export function ResourceStageBadge({ progression, compact = true }: { progression?: ResourceProgression; compact?: boolean }) {
  const stage = stageNumber(progression);
  const title = !progression ? 'Этап ещё не рассчитан' : stage ? `Этап ${stage}: ${stageLabel(progression)}` : 'Этап неизвестен';
  return <span className="resource-stage-badge" data-stage={stage} title={title} aria-label={title}>
    {stage ? (compact ? `Этап ${stage}` : `Этап ${stage} · ${stageLabel(progression)}`) : (compact ? 'Этап ?' : progression ? 'Этап неизвестен' : 'Этап не рассчитан')}
  </span>;
}

export function ResourceProgressionDetails({ progression, readOnly = false }: { progression?: ResourceProgression; readOnly?: boolean }) {
  const score = progression?.confidence_score;
  const hasScore = progression?.confidence !== 'unknown' && typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1;
  const confidence = progression?.confidence && CONFIDENCE_LABELS[progression.confidence] || 'Нет данных';
  const reasons = progression?.reasons ?? [];
  const limitations = progression?.limitations ?? [];
  return <section className="resource-progression-details" aria-label="Этап развития">
    <header><strong>📈 Этап развития</strong>{readOnly && <span className="resource-stage-readonly">Только чтение</span>}</header>
    <div className="resource-stage-information">
      <ResourceStageBadge progression={progression} compact={false} />
      <span className="resource-stage-confidence">Уверенность: {confidence}{hasScore ? ` · ${Math.round(score*100)}%` : ''}</span>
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
