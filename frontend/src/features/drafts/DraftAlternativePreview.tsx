import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { CUBE_FACES } from '../../components/CubeGrid';
import type { DraftAlternativeMember, DraftAlternativeRow } from '../../services/api/draftAlternatives';

type Matrix = (string | null)[][];
type Renderer = { renderIcon?: (raw: string) => ReactNode; resolveTitle?: (raw: string) => string };
const hasIngredient = (raw: string | null): raw is string => Boolean(raw && raw !== 'null');

function VisualGrid({ matrix, label, renderIcon, resolveTitle }: Renderer & { matrix: Matrix; label: string }) {
  const columns = Math.max(1,...matrix.map(line=>line.length));
  return (
    <div className="draft-alt-grid-scroll">
      <div className="draft-alt-grid" role="group" aria-label={label}
        style={{'--draft-alt-columns':columns} as CSSProperties}>
        {matrix.flatMap((line,r)=>line.map((raw,c)=><div key={`${r}-${c}`}
          className={`draft-alt-cell ${hasIngredient(raw)?'is-filled':''}`}
          style={{gridRow:r+1,gridColumn:c+1}}
          aria-label={hasIngredient(raw)?`Строка ${r+1}, столбец ${c+1}: ${raw}`:`Строка ${r+1}, столбец ${c+1}: пусто`}
          title={hasIngredient(raw)?`${resolveTitle?.(raw) ?? raw}\n${raw}`:'Пустая ячейка'}>
          {hasIngredient(raw) && <span className="draft-alt-icon">{renderIcon?.(raw) ?? '?'}</span>}
        </div>))}
      </div>
    </div>
  );
}

function MemberMatrix({ member, renderIcon, resolveTitle }: Renderer & { member: DraftAlternativeMember }) {
  const m=member.matrix;
  if (!m?.length || !m.some(row=>row.some(hasIngredient))) {
    return <p className="draft-alt-no-preview">{member.reason ?? 'Точный состав недоступен. Не показываем выдуманный крафт.'}</p>;
  }
  const cube=member.recipe_type==='hypercube' && m.length===18 && m.every(row=>row.length===3);
  const ingredients=new Map<string,number>();
  for (const raw of m.flat()) if(hasIngredient(raw)) ingredients.set(raw,(ingredients.get(raw)??0)+1);
  return (
    <div className="draft-alt-matrix-view">
      {member.output_raw && <div className="draft-alt-result">
        <span className="draft-alt-icon">{renderIcon?.(member.output_raw) ?? '?'}</span>
        <span><strong>{resolveTitle?.(member.output_raw) ?? member.output_raw}{member.output_amount && member.output_amount>1 ? ` ×${member.output_amount}`:''}</strong>
          <code>{member.output_raw}</code></span>
      </div>}
      {member.recipe_type==='ct_shapeless' && <small>Бесформенный рецепт, расположение ингредиентов не важно.</small>}
      {cube ? <div className="draft-alt-faces">{CUBE_FACES.map(face=><div key={face.id}>
        <small>{face.label}</small>
        <VisualGrid label={`Грань: ${face.label}`} matrix={m.slice(face.offset,face.offset+3)} renderIcon={renderIcon} resolveTitle={resolveTitle}/>
      </div>)}</div> : <VisualGrid label="Сетка старого рецепта" matrix={m} renderIcon={renderIcon} resolveTitle={resolveTitle}/>}
      {cube && <small>Время: {member.cube_parameter ?? 'не указано'} · Поворот: {member.cube_rotatable===undefined ? 'неизвестно' : member.cube_rotatable ? 'да' : 'нет'}</small>}
      <details className="draft-alt-ingredient-list">
        <summary>Точные ингредиенты ({ingredients.size})</summary>
        <ul>{[...ingredients].map(([raw,count])=><li key={raw}><code>{raw}</code>{count>1 && <span> · ячеек: {count}</span>}</li>)}</ul>
      </details>
      {member.reason && <small>{member.reason}</small>}
    </div>
  );
}

function Member({ member, expandInitially, ...renderer }: Renderer & { member: DraftAlternativeMember; expandInitially: boolean }) {
  const [open,setOpen]=useState(expandInitially);
  const id=useId();
  return <section className="draft-alt-member">
    <div className="draft-alt-member-heading">
      <strong>{member.source.kind==='native'?'Сервер':'Скрипт'} · {member.source.label}</strong>
      {!expandInitially && <button type="button" className="secondary-button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
        {open?'Скрыть состав':'Просмотреть состав'}
      </button>}
    </div>
    {open && <div id={id}><MemberMatrix member={member} {...renderer}/></div>}
  </section>;
}

/** Read-only, inline preview. Static visual cells deliberately do not use
 * the editor's interactive craft-cell selectors or edit callbacks. */
export function DraftAlternativePreview({row,...renderer}: Renderer & {row: DraftAlternativeRow}) {
  const [open,setOpen]=useState(false);
  const id=useId();
  const members:DraftAlternativeMember[]=row.members?.length ? row.members : row.sources.map(source=>({
    source,matrix:null,reason:'Состав этого источника пока недоступен.'
  }));
  // Earlier reports expose only the canonical removal matrix, not the exact
  // orientation for each source. Label it accurately and never infer members.
  const onlyRemovalMatrix=Boolean(row.matrix?.length) && !members.some(member=>member.matrix?.length);
  return <div className="draft-alt-preview">
    <button type="button" className="secondary-button draft-alt-preview-toggle" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
      {open?'Скрыть альтернативу':'Просмотреть'}
    </button>
    {open && <div className="draft-alt-preview-body" id={id} role="region" aria-label="Просмотр старого крафта">
      {onlyRemovalMatrix ? <><small>Матрица команды удаления (ориентация исходника не подтверждена отдельно).</small>
        <VisualGrid label="Матрица команды удаления" matrix={row.matrix!} {...renderer}/></> : null}
      {!members.length && <p className="draft-alt-no-preview">Точный состав недоступен.</p>}
      {members.map((member,index)=><Member key={`${member.source.kind}:${member.source.id}:${member.source.run_id??''}:${index}`}
        member={member} expandInitially={members.length===1} {...renderer}/>)}
    </div>}
  </div>;
}
