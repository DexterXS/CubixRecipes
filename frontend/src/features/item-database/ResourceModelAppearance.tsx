import type { ResourceAppearance, ResourcePaletteEntry } from '../../services/api/resourceCatalog';
import { shadeLabel } from './resourceLabels';
import './ResourceModelAppearance.css';

const directions = [['top','Верх'],['bottom','Низ'],['front','Передняя'],['back','Задняя'],['left','Левая'],['right','Правая']] as const;
const shapes: Record<string,string> = {flat:'Плоский предмет',cube_like:'Кубическая форма',volume:'Объёмная модель',panel:'Тонкая панель',cross:'Пересекающиеся плоскости',unknown:'Форма не определена'};
const formats:Record<string,string>={runtime_mesh:'Геометрия из игры',geo_mesh:'Модель GEO',source_mesh:'Исходная сетка',obj:'OBJ',shape:'Составная форма',cross:'Пересекающиеся текстуры',sprite:'Текстура предмета',inventory_sprite:'Текстура инвентаря',recovered_cube:'Восстановленный блок',cutout_panel:'Вырезанный силуэт',plane:'Плоскость',json:'Модель JSON',cube:'Куб'};
const pct=(x:number)=>`${(100*x).toLocaleString('ru-RU',{maximumFractionDigits:1})}%`;
function Palette({entries,onFilter,face}:{entries:ResourcePaletteEntry[];onFilter:(tag:string)=>void;face?:string}) {
  const colors=entries.filter(p=>/^#[0-9a-f]{6}$/i.test(p.hex)&&Number.isFinite(p.share)&&p.share>0&&p.share<=1);
  const total=Math.max(1,colors.reduce((n,p)=>n+p.share,0));
  return <><div className="resource-model-bar" role="img" aria-label={colors.map(p=>`${shadeLabel(p.color,p.shade)} ${pct(p.share)}`).join(', ')}>
    {colors.map((p,i)=><span key={i} style={{width:`${100*p.share/total}%`,background:p.hex}} title={`${p.hex} · ${pct(p.share)}`}/>)}
  </div><div className="resource-model-chips">{colors.map((p,i)=><button type="button" key={i} onClick={()=>onFilter(face?`face_${face}:${p.color}`:`display_color:${p.color}`)} title={`${shadeLabel(p.color,p.shade)} · ${p.hex}`}><i style={{background:p.hex}}/>{shadeLabel(p.color,p.shade)} <b>{pct(p.share)}</b></button>)}</div></>;
}
export function ResourceModelAppearance({appearance,onFilter}:{appearance:ResourceAppearance;onFilter:(tag:string)=>void}) {
  const shape=appearance.geometry_type||'unknown';const flat=shape==='flat';
  return <section className="resource-color-palette resource-model-appearance" aria-label="Внешний вид 3D">
    <header><strong>🎨 Внешний вид 3D</strong><span>3D NEI</span></header>
    <div className="resource-model-properties"><button type="button" onClick={()=>onFilter(`geometry:${shape}`)} disabled={shape==='unknown'}>{shapes[shape]||shape}</button>
      {appearance.model_kind&&<span>{formats[appearance.model_kind]||appearance.model_kind}</span>}
      {appearance.triangles!==undefined&&<span>{appearance.triangles.toLocaleString('ru-RU')} треуг.</span>}
      {appearance.dimensions&&<span title="Размеры модели по её локальным осям X × Y × Z; не размер в игровом мире">{appearance.dimensions.map(x=>+x.toFixed(3)).join(' × ')}</span>}
      {appearance.translucent_share!==undefined&&<span>Полупрозрачные пиксели: {pct(appearance.translucent_share)}</span>}
    </div>
    <strong>Общая палитра</strong>
    {appearance.palette?.length?<Palette entries={appearance.palette} onFilter={onFilter}/>:<small>Цвет не удалось измерить.</small>}
    {flat?<small>Палитра исходной текстуры. У плоского предмета нет шести независимых граней.</small>:shape==='unknown'?<small>Надёжные данные геометрии отсутствуют.</small>:<>
      <div className="resource-model-faces">{directions.map(([id,label])=>{const face=appearance.faces?.[id];return <div className={`resource-model-face face-${id}`} key={id}><strong>{label}</strong>{face?<><Palette entries={face.palette} onFilter={onFilter} face={id}/>{face.other_share>.005&&<small>Прочие оттенки: {pct(face.other_share)}</small>}<small>Заполнение {pct(face.coverage)} · полупрозрачность {pct(face.translucent_share)}</small></>:<small>Нет наблюдаемой поверхности</small>}</div>})}</div>
      <small>Шесть ортографических проекций в локальных осях модели. Не направление установки в мире. Палитры без освещения, выборка {appearance.sample_resolution||16} × {appearance.sample_resolution||16}.</small>
    </>}
  </section>;
}
