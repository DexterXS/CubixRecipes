import type { ResourceAppearance } from '../../services/api/resourceCatalog';
import { semanticLabel, shadeLabel } from './resourceLabels';
import './ResourceColorPalette.css';
import { ResourceModelAppearance } from './ResourceModelAppearance';

const silhouettes: Record<string,string> = {wide:'широкая',tall:'высокая',balanced:'сбалансированная'};
const toPercent = (share: number) => share * 100;
const formatPercent = (share: number) => `${toPercent(share).toLocaleString('ru-RU', {maximumFractionDigits: 1})}%`;

export function ResourceColorPalette({appearance, onFilter, modelStatus}: { appearance?: ResourceAppearance; onFilter: (tag: string) => void; modelStatus?: 'pending'|'running'|'complete'|'error' }) {
  if (appearance?.source === 'nei3d_exact') return <ResourceModelAppearance appearance={appearance} onFilter={onFilter}/>;
  if (modelStatus && !appearance) return <section className="resource-color-palette" aria-label="Внешний вид 3D"><header><strong>🎨 Внешний вид 3D</strong></header><small>{modelStatus==='complete'?'Нет подтверждённой модели для точного варианта':modelStatus==='error'?'Анализ пока недоступен':'Ожидает анализа текущего архива'}</small></section>;
  const palette = (appearance?.palette ?? []).filter(entry => /^#[0-9a-f]{6}$/i.test(entry.hex) && Number.isFinite(entry.share) && entry.share > 0 && entry.share <= 1);
  const exact = appearance?.source === 'nei_icon_exact';
  const total = palette.reduce((sum, entry) => sum + entry.share, 0);
  const remainder = appearance?.other_share !== undefined && Number.isFinite(appearance.other_share) ? Math.max(0, Math.min(1, appearance.other_share)) : Math.max(0,1-total);
  return <section className="resource-color-palette" aria-label="Цвет иконки" title={appearance?.scope || 'Наблюдение 2D-графики, не физического материала или формы.'}>
    <header><strong>🎨 Цвет иконки</strong>{palette.length > 0 && <span>{exact ? 'NEI' : '≈ прибл.'}</span>}</header>
    {palette.length > 0 ? <>
      <div className="resource-color-bar" role="img" aria-label={palette.map(p=>`${shadeLabel(p.color,p.shade)} ${formatPercent(p.share)}`).join(', ')}>
        {palette.map((p,index)=><span key={index} style={{width:`${toPercent(p.share)/Math.max(1,total)}%`,backgroundColor:p.hex}} title={`${shadeLabel(p.color,p.shade)} ${formatPercent(p.share)}`}/>)}
      </div>
      <div className="resource-color-chips">
        {palette.map((p,index)=><div className="resource-color-chip" key={index}>
          <button type="button" className="resource-palette-hue" title={`Все предметы: ${semanticLabel(p.color)}`} aria-label={`Найти по цвету: ${semanticLabel(p.color)}`} onClick={()=>onFilter(`display_color:${p.color}`)}>
            <i style={{backgroundColor:p.hex}}/><span>{semanticLabel(p.color)}</span><b>{formatPercent(p.share)}</b>
          </button>
          <div className="resource-shade-line">{p.shade && <button type="button" title={`Все предметы: ${shadeLabel(p.color,p.shade)}`} onClick={()=>onFilter(`display_shade:${p.shade}`)}>{shadeLabel(p.color,p.shade)} ›</button>}<code>{p.hex.toUpperCase()}</code></div>
        </div>)}
      </div>
      {remainder > .005 && <small>Остальные оттенки: ≈ {formatPercent(remainder)}</small>}
      <small>{exact?'Точная привязка NEI · 2D изображение.':'Цвет приближённой отображаемой иконки. Не подтверждает цвет точного варианта.'}</small>
      {appearance?.silhouette&&<small>Силуэт иконки: {silhouettes[appearance.silhouette]||appearance.silhouette} (2D)</small>}
    </> : <strong className="resource-muted">Неизвестно · нет анализа иконки</strong>}
  </section>;
}
