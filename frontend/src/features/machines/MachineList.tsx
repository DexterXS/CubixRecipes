import {useMemo,type ReactNode} from 'react';
import {adapterNames,modTitle,type MachineRecipe,type MachineTemplate} from './model';
import {MachineIdentityIcon,machineSubtitle,type MachineIdentity} from './MachineIdentityBadge';
type Props={templates:MachineTemplate[];recipes:MachineRecipe[];advanced:boolean;mods:string[];selected:string;query:string;mod:string;status:string;kind:string;
identityFor:(t:MachineTemplate)=>MachineIdentity;renderIcon:(raw:string)=>ReactNode;
onQuery:(v:string)=>void;onMod:(v:string)=>void;onStatus:(v:string)=>void;onKind:(v:string)=>void;onSelect:(id:string)=>void;onReset:()=>void};
export function MachineList({templates,recipes,advanced,mods,selected,query,mod,status,kind,identityFor,renderIcon,onQuery,onMod,onStatus,onKind,onSelect,onReset}:Props){
  const sections=useMemo(()=>{
    const groups=new Map<string,MachineTemplate[]>();
    for(const t of templates){const group=groups.get(t.modId)??[];group.push(t);groups.set(t.modId,group);}
    return Array.from(groups);
  },[templates]);
  const counts=useMemo(()=>{
    const map=new Map<string,number>();for(const r of recipes)if(r.status==='active')map.set(r.templateId,(map.get(r.templateId)??0)+1);return map;
  },[recipes]);
  return <aside className="mach-list-pane" aria-label="Список механизмов">
    <h2 className="mach-list-title">{advanced?'Шаблоны':'1. Выберите механизм'}</h2>
    <div className="mach-filters">
      <label className="mach-field"><span className="mach-sr">Поиск механизмов</span><input value={query} onChange={e=>onQuery(e.target.value)} placeholder="Найти механизм…"/></label>
      <label className="mach-field"><span className="mach-sr">Мод</span><select value={mod} onChange={e=>onMod(e.target.value)}><option value="">Все моды</option>{mods.map(m=><option key={m} value={m}>{modTitle(m)}</option>)}</select></label>
      {advanced&&<details className="mach-advanced-filters"><summary>Фильтры и архив</summary><div className="mach-fields two">
        <label className="mach-field"><span>Статус</span><select value={status} onChange={e=>onStatus(e.target.value)}><option value="active">Активные</option><option value="archived">Архив</option><option value="all">Все</option></select></label>
        <label className="mach-field"><span>Тип шаблона</span><select value={kind} onChange={e=>onKind(e.target.value)}><option value="">Все</option>{Object.entries(adapterNames).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
      </div><button type="button" onClick={onReset}>Сбросить</button></details>}
    </div>
    <div className="mach-machine-list">
      {sections.map(([modName,items])=><section className="mach-mod-group" key={modName}>
        <h3>{modTitle(modName)}</h3>
        {items.map(t=>{const identity=identityFor(t);const subtitle=machineSubtitle(identity,t.name);return <button type="button" className={'mach-machine-card '+(selected===t.id?'selected':'')} key={t.id} onClick={()=>onSelect(t.id)}>
          <MachineIdentityIcon identity={identity} renderIcon={renderIcon}/><div><strong>{identity.title}</strong>{subtitle&&<small>{subtitle}</small>}<small>{!identity.raw?'Предмет не привязан · ':''}{counts.get(t.id)??0} рецептов{t.adapter.kind==='custom'&&!advanced?' · черновик':''}</small></div>
          {advanced?<span className={`mach-badge kind-${t.adapter.kind}`}>{t.status==='archived'?'Архив':t.adapter.kind==='verified'?'Документирован':t.adapter.kind==='legacy'?'Проверить':'Свой'}</span>:<span aria-hidden="true" className="mach-chevron">›</span>}
        </button>})}
      </section>)}
      {!templates.length&&<div className="mach-empty-list"><strong>Не найдено</strong><p className="mach-muted">{query||mod?'Измените запрос или выберите другой мод.':'Нет активных механизмов. Откройте конструктор, чтобы добавить их.'}</p>{(query||mod)&&<button type="button" onClick={onReset}>Сбросить поиск</button>}</div>}
    </div>
  </aside>;
}
