import { useEffect, useRef, useState } from 'react';
import { type ResourceAnnotationPatch, type ResourceProfile, updateResourceAnnotation } from '../../services/api/resourceCatalog';
import { ApiConflictError } from '../../services/api/client';
import { modDomainLabel, modFamilyLabel, modRelationLabel, semanticLabel, semanticTag, shadeLabel } from './resourceLabels';
import './ResourceAnnotationDialog.css';
import { ResourceProgressionDetails } from './ResourceProgression';

type Props = { serverId: string; profile: ResourceProfile; onClose: () => void; onSaved: (profile: ResourceProfile) => void; onReload: () => void };
const scalarFields = ['purpose','category','material','form','color','rarity','local_notes'] as const;
type Scalar = typeof scalarFields[number];
type Editable = Scalar | 'roles';
type Values = Record<Editable|'tags',string>;
type Changes = Partial<Record<Editable, 'manual' | 'auto'>>;
const list = (value:string) => [...new Set(value.split(',').map(s=>s.trim()).filter(Boolean))];
const nullable = (value:string) => value.trim() || null;

function initialValues(profile:ResourceProfile):Values {
  const a=profile.annotation, g=profile.global;
  return {tags:a.tags.join(', '), purpose:a.purpose ?? g.purpose ?? '', local_notes:a.local_notes ?? profile.local.notes ?? '',
    rarity:a.rarity ?? g.rarity ?? '', color:a.color ?? (g.colors ?? []).join(', '), form:a.form ?? g.form ?? '',
    category:a.category ?? g.category ?? '', material:a.material ?? g.material ?? '',
    roles:(a.roles ?? g.roles ?? []).join(', ')};
}

export function ResourceAnnotationDialog({ serverId, profile, onClose, onSaved, onReload }: Props) {
  // Pin the original revision for the lifetime of the modal. A background
  // refresh must not silently rebase a user's edits onto a new revision.
  const [opened] = useState(()=>profile);
  const original=opened.annotation, global=opened.global, local=opened.local;
  const [initial] = useState<Values>(()=>initialValues(opened));
  const [values,setValues]=useState<Values>(()=>initial);
  const [changes,setChanges]=useState<Changes>({});
  const [noRoles,setNoRoles]=useState(Array.isArray(original.roles)&&original.roles.length===0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [conflict,setConflict]=useState(false);
  const request=useRef<AbortController|null>(null);
  const first=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{first.current?.focus();return()=>request.current?.abort();},[]);
  const field=(name:Editable|'tags',value:string)=>{
    setValues(prev=>({...prev,[name]:value}));
    if(name!=='tags')setChanges(prev=>{const next={...prev};if(value===initial[name])delete next[name];else next[name]='manual';return next;});
  };
  const reset=(name:Editable)=>{
    setChanges(prev=>({...prev,[name]:'auto'}));
    // The true automatic value beneath a manual override is recomputed by
    // the backend after saving; do not pretend the override is that value.
    const auto=original[name]==null ? initial[name] : '';
    setValues(prev=>({...prev,[name]:auto}));
    if(name==='roles')setNoRoles(false);
  };
  const pin=(name:Editable)=>setChanges(prev=>({...prev,[name]:'manual'}));
  const isManual=(name:Editable)=>changes[name]==='manual'||(!changes[name]&&original[name]!=null);
  const status=(name:Editable)=>changes[name]==='auto'?'Авто после сохранения':isManual(name)?'Вручную':values[name]?(name==='purpose'&&global.research?'Источник':name==='purpose'&&global.provenance.purpose==='indexed_recipe_graph'?'Крафты сайта':'Авто'):'Неизвестно';
  const tags=list(values.tags);
  const dirty=JSON.stringify(tags)!==JSON.stringify(original.tags)||Object.keys(changes).length>0;
  async function save(){
    if(busy||request.current)return;
    if(!dirty){onClose();return;}
    const controller=new AbortController();request.current=controller;
    setBusy(true);setError('');setConflict(false);
    // Backend requires tags; all other fields are PATCH-only. In particular,
    // automatic values displayed on screen never become manual overrides just
    // because a user edits one different field or saves the card.
    const patch:ResourceAnnotationPatch={raw:opened.item.raw,expected_revision:original.revision,tags};
    for(const name of scalarFields)if(changes[name])patch[name]=changes[name]==='auto'?null:nullable(values[name]);
    if(changes.roles)patch.roles=changes.roles==='auto'?null:noRoles?[]:nullable(values.roles)?list(values.roles):null;
    try{
      const updated=await updateResourceAnnotation(serverId,patch,controller.signal);
      if(!controller.signal.aborted){onSaved(updated);onClose();}
    }catch(reason){if(!controller.signal.aborted){setError(reason instanceof Error?reason.message:'Не удалось сохранить описание.');setConflict(reason instanceof ApiConflictError);}}
    finally{if(!controller.signal.aborted){setBusy(false);request.current=null;}}
  }
  const autoTags=global.tags.filter(tag=>!original.tags.includes(tag));
  const appearance=global.appearance;
  const palette=(appearance?.palette??[]).filter(p=>/^#[0-9a-f]{6}$/i.test(p.hex)&&Number.isFinite(p.share)&&p.share>0&&p.share<=1);
  const mod=opened.item.mod_profile;
  function controls(name:Editable){
    return <span className="resource-edit-controls"><span className={`resource-edit-badge ${isManual(name)?'manual':''}`}>{status(name)}</span>
      {isManual(name)?<button type="button" className="resource-edit-reset" aria-label={`Вернуть авто: ${name}`} disabled={busy} onClick={()=>reset(name)} title="Убрать ручное значение; вернуть автоматическое">↺</button>:
      values[name]&&changes[name]!=='auto'&&(name!=='color'||!values[name].includes(','))&&<button type="button" className="resource-edit-reset" aria-label={`Закрепить значение: ${name}`} disabled={busy} onClick={()=>pin(name)} title="Сохранить текущее автоматическое значение как ручное">📌</button>}</span>;
  }
  function textField(name:Scalar,label:string){
    const val=values[name];const translated=semanticLabel(val);
    return <div className="resource-edit-field"><div className="resource-edit-label"><label htmlFor={`resource-edit-${name}`}>{label}</label>{controls(name)}</div>
      <input id={`resource-edit-${name}`} value={val} onChange={event=>field(name,event.target.value)} disabled={busy} maxLength={80} placeholder={changes[name]==='auto'?'Автоматически после сохранения':'Неизвестно'}/>
      {val&&translated!==val&&<small className="resource-muted">{translated}</small>}
    </div>;
  }
  return <div className="resource-dialog-backdrop" onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <section className="resource-dialog resource-annotation-dialog" role="dialog" aria-modal="true" aria-label="Редактировать описание" onKeyDown={event=>{if(event.key==='Escape'&&!busy){event.stopPropagation();onClose();}}}>
      <header><h2>✏️ Редактировать карточку</h2><button type="button" aria-label="Закрыть" className="resource-quiet" disabled={busy} onClick={onClose}>×</button></header>
      <div className="resource-edit-identity"><strong>{opened.item.name}</strong><code>{opened.item.raw}</code><span>{opened.item.mod} · Meta {opened.item.meta} · {serverId}</span></div>
      <form onSubmit={event=>{event.preventDefault();void save();}}>
        <section className="resource-edit-section" aria-label="Основные свойства">
          <h3>🧠 Назначение и свойства</h3>
          <div className="resource-edit-field"><div className="resource-edit-label"><label htmlFor="resource-edit-purpose">Назначение</label>{controls('purpose')}</div>
            <textarea id="resource-edit-purpose" ref={first} rows={2} maxLength={1000} value={values.purpose} onChange={event=>field('purpose',event.target.value)} disabled={busy} placeholder="Неизвестно"/></div>
          <div className="resource-edit-grid">{textField('category','Категория')}{textField('material','Материал')}{textField('form','Форма')}{textField('color','Цвет')}{textField('rarity','Редкость')}</div>
          <small className="resource-muted">Редкость вручную только при подтверждении. Цвет предмета отдельно от пикселей иконки.</small>
          <div className="resource-edit-field"><div className="resource-edit-label"><label htmlFor="resource-edit-roles">Роли (через запятую)</label>{controls('roles')}</div>
            <input id="resource-edit-roles" value={values.roles} onChange={event=>field('roles',event.target.value)} disabled={busy||noRoles} placeholder="Авто / неизвестно"/>
            {values.roles&&<small className="resource-muted">{list(values.roles).map(semanticLabel).join(', ')}</small>}
            <label className="resource-role-clear"><input type="checkbox" checked={noRoles} onChange={event=>{setNoRoles(event.target.checked);setChanges(prev=>({...prev,roles:'manual'}));}} disabled={busy}/> Не указывать роли</label>
            {global.roles.length>0&&<small className="resource-muted">Текущие роли: {global.roles.map(semanticLabel).join(', ')}. Наблюдаемые связи рецептов сохраняются.</small>}
          </div>
        </section>
        <ResourceProgressionDetails progression={global.progression} readOnly />
        <section className="resource-edit-section" aria-label="Ярлыки и вектор">
          <h3>🏷️ Ярлыки и смысл</h3>
          <label>Ярлыки (через запятую)<input value={values.tags} onChange={event=>field('tags',event.target.value)} disabled={busy} placeholder="Дополнительные ручные ярлыки"/></label>
          <details className="resource-edit-observed" open><summary>Автоматические ярлыки · {autoTags.length}</summary>
            <div className="resource-edit-tags">{autoTags.length?autoTags.map(tag=><span key={tag} title={tag}>#{semanticTag(tag)}</span>):<small className="resource-muted">Автоматических ярлыков нет.</small>}</div>
          </details>
          <small className="resource-muted">Автоярлыки отображаются отдельно; вектор пересчитывается после сохранения.</small>
        </section>
        <section className="resource-edit-section" aria-label="Наблюдаемые данные">
          <h3>🎨 Иконка и контекст мода <span className="resource-edit-badge">Только чтение</span></h3>
          {palette.length>0 ? <><div className="resource-edit-palette-bar" role="img" aria-label="Распределение оттенков">{palette.map((p,i)=><span key={i} style={{width:`${p.share*100}%`,backgroundColor:p.hex}}/>)}</div>
            <div className="resource-edit-palette">{palette.map((p,i)=><span key={i}><i style={{backgroundColor:p.hex}}/>{shadeLabel(p.color,p.shade)} <b>{(p.share*100).toLocaleString('ru-RU',{maximumFractionDigits:1})}%</b></span>)}</div>
            <small className="resource-muted">{appearance?.source==='nei_icon_exact'?'Точная 2D-иконка NEI':'Приблизительно по отображаемой иконке'}{appearance?.silhouette?` · Силуэт: ${({wide:'широкий',tall:'высокий',balanced:'сбалансированный'} as Record<string,string>)[appearance.silhouette]||appearance.silhouette}`:''}</small></>:<small className="resource-muted">Палитра пока неизвестна.</small>}
          {mod&&<div className="resource-edit-facts"><span>{modDomainLabel(mod.domain)}</span><span>{modFamilyLabel(mod.family)}</span><span>{modRelationLabel(mod.relation)}</span></div>}
          <div className="resource-edit-facts"><span>Крафтов сайта: {local.recipe_counts.produced}</span><span>Использований: {local.recipe_counts.used}</span><span>Мин. цена: {local.price.price==null?'неизвестно':`${local.price.price.toLocaleString('ru-RU')} куб${local.price.status==='derived_partial'?' + X':''} / шт.`}</span></div>
        </section>
        <section className="resource-edit-section"><h3>📝 Заметка сервера</h3><div className="resource-edit-field"><div className="resource-edit-label"><label htmlFor="resource-edit-local_notes">Заметка для текущего сервера</label>{controls('local_notes')}</div>
          <textarea id="resource-edit-local_notes" rows={2} maxLength={2000} value={values.local_notes} onChange={event=>field('local_notes',event.target.value)} disabled={busy} placeholder="Особенности использования на сервере"/></div></section>
        <small className="resource-muted">Изменяются только ручные поля этой карточки. Автоматические сведения, цены и рецепты не перезаписываются.</small>
        {error&&<div role="alert" className="resource-error">{error}</div>}
        <footer>{conflict&&<button type="button" className="resource-quiet" onClick={onReload}>Обновить карточку</button>}<button type="button" className="resource-quiet" disabled={busy} onClick={onClose}>Отмена</button><button type="submit" disabled={busy||conflict}>{busy?'Сохраняю…':'Сохранить'}</button></footer>
      </form>
    </section>
  </div>;
}
