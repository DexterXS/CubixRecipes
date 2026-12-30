import { useEffect,useState } from 'react';
import type {RecipeDraftTemplate} from '../../types';
import {recipeTypeLabel,type DraftOrganization,type DraftOrganizationOperation} from './draftOrganization';
import './DraftOrganization.css';

export function DraftOrganizationFilters({organization:o,onViewChange}:{organization:DraftOrganization;onViewChange?:()=>void}) {
  const {filters:f,facets}=o;
  return <section className="draft-organization" aria-label="Организация черновиков">
    <div className="draft-view-tabs" role="group" aria-label="Активные или архив">
      <button type="button" aria-pressed={f.view==='active'} onClick={()=>{if(f.view!=='active')onViewChange?.();o.setFilter('view','active')}}>📂 Активные <b>{o.totals.active}</b></button>
      <button type="button" aria-pressed={f.view==='archive'} onClick={()=>{if(f.view!=='archive')onViewChange?.();o.setFilter('view','archive')}}>🗄 Архив <b>{o.totals.archive}</b></button>
    </div>
    <label className="draft-folder-select">Папка<select aria-label="Папка черновика" value={JSON.stringify(f.folder)} onChange={e=>o.setFilter('folder',JSON.parse(e.target.value))}>
      <option value="null">Все папки</option>{facets.folders.map(({value,count})=><option key={value} value={JSON.stringify(value)}>{value||'Без папки'} ({count})</option>)}
      {f.folder!==null&&!facets.folders.some(x=>x.value===f.folder)&&<option value={JSON.stringify(f.folder)}>{f.folder||'Без папки'} (0)</option>}
    </select></label>
    <details className="draft-organization-filters"><summary>Дополнительные фильтры {Number(!!f.mod)+Number(!!f.author)+Number(!!f.type)||''}</summary>
      <div className="draft-organization-facet-grid">
        <select aria-label="Мод черновика" value={f.mod} onChange={e=>o.setFilter('mod',e.target.value)}><option value="">Все моды</option>{facets.mods.map(x=><option key={x.value} value={x.value}>{x.value} ({x.count})</option>)}</select>
        <select aria-label="Автор черновика" value={f.author} onChange={e=>o.setFilter('author',e.target.value)}><option value="">Все авторы</option>{facets.authors.map(x=><option key={x.value} value={x.value}>{x.value} ({x.count})</option>)}</select>
        <select aria-label="Тип крафта черновика" value={f.type} onChange={e=>o.setFilter('type',e.target.value)}><option value="">Все типы крафта</option>{facets.types.map(x=><option key={x.value} value={x.value}>{recipeTypeLabel(x.value)} ({x.count})</option>)}</select>
        <button type="button" className="ghost-button" onClick={o.reset}>Сбросить</button>
      </div>
    </details>
    {f.view==='archive'&&<small>Архив не участвует в экспорте. Восстановите черновик, чтобы редактировать или экспортировать.</small>}
    {o.status&&<small role="status">{o.status}</small>}
  </section>;
}

export function DraftOrganizationActions({organization:o,drafts,label}:{organization:DraftOrganization;drafts:readonly RecipeDraftTemplate[];label:string}) {
  const [action,setAction]=useState<DraftOrganizationOperation|null>(null);const [folder,setFolder]=useState('');
  const signature=drafts.map(d=>`${d.id}:${d.updatedAt}`).join('|');
  useEffect(()=>{setAction(null);setFolder('')},[signature,o.filters.view]);
  if(!drafts.length)return null;
  const allowed=drafts.every(o.canOrganize);
  if(!allowed)return <small>Организация доступна только для синхронизированных черновиков, которые вы вправе изменять.</small>;
  const archived=drafts.every(d=>Boolean(d.archivedAt));
  return <div className="draft-organization-actions" aria-label={label}>
    <button type="button" className="ghost-button" disabled={o.pending} onClick={()=>{setAction('move');setFolder(drafts.length===1?drafts[0].folder??'':'')}}>📁 В папку ({drafts.length})</button>
    <button type="button" className="ghost-button" disabled={o.pending} onClick={()=>setAction(archived?'restore':'archive')}>{archived?'↩ Восстановить':'🗄 В архив'} ({drafts.length})</button>
    {action&&<div className="draft-organization-dialog" role="group" aria-label="Подтверждение организации">
      <strong>{action==='move'?'Переместить в папку':action==='archive'?'Архивировать':'Восстановить'}: {drafts.length}</strong>
      {action==='move'&&<><select aria-label="Существующие папки" value="" onChange={e=>setFolder(e.target.value)}><option value="">Выбрать существующую папку</option>{o.facets.allFolders.map(x=><option key={x.value} value={x.value}>{x.value}</option>)}</select><input aria-label="Название папки" placeholder="Новая папка или пусто — без папки" maxLength={80} value={folder} onChange={e=>setFolder(e.target.value)}/></>}
      {action==='archive'&&<small>Рецепты будут скрыты, но не удалены.</small>}
      <div><button type="button" className="secondary-button" disabled={o.pending} onClick={async()=>{if(await o.organize(drafts,action,action==='move'?folder:undefined))setAction(null)}}>Подтвердить</button><button type="button" className="ghost-button" disabled={o.pending} onClick={()=>setAction(null)}>Отмена</button></div>
    </div>}
  </div>;
}
