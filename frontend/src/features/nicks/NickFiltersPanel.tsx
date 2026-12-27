import { DATE_FIELDS,SORTS,filterCount,type NickFilters } from './model';

export default function NickFiltersPanel({value,onChange,onApply,onReset,dirty,busy}:{value:NickFilters;onChange:(v:NickFilters)=>void;onApply:()=>void;onReset:()=>void;dirty:boolean;busy:boolean}){
  const set=<K extends keyof NickFilters>(key:K,v:NickFilters[K])=>onChange({...value,[key]:v});
  return <form className="nicks-filters" onSubmit={e=>{e.preventDefault();onApply();}}>
    <div className="nicks-search-row">
      <label className="nicks-search">Поиск ника<input value={value.search} maxLength={32} placeholder="Введите ник…" onChange={e=>set('search',e.target.value)}/></label>
      <label>Совпадение<select value={value.match} onChange={e=>set('match',e.target.value as NickFilters['match'])}><option value="prefix">Начинается с</option><option value="contains">Содержит</option><option value="exact">Точное</option></select></label>
      <label>Последний сервер<input value={value.server} maxLength={250} placeholder="HiTech, HiTech Mobile" onChange={e=>set('server',e.target.value)}/></label>
    </div>
    <div className="nicks-wipe">
      <div><strong>Участники после вайпа</strong><small>Учитываются только реальные входы на сервер с выбранной даты (МСК).</small></div>
      <label>Дата вайпа (МСК)<input type="date" value={value.wipe_date} onChange={e=>set('wipe_date',e.target.value)}/></label>
      <label>Время (необязательно)<input type="time" value={value.wipe_time} onChange={e=>set('wipe_time',e.target.value)}/></label>
    </div>
    <div className="nicks-grid nicks-basic">
      <label>Статус сейчас<select value={value.online} onChange={e=>set('online',e.target.value as NickFilters['online'])}><option value="any">Все</option><option value="online">Онлайн</option><option value="offline">Офлайн</option></select></label>
      <label>Сортировка<select value={value.sort} onChange={e=>set('sort',e.target.value)}>{SORTS.map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
      <label>Записей за раз<select value={value.limit} onChange={e=>set('limit',Number(e.target.value))}>{[25,50,100,200].map(n=><option key={n}>{n}</option>)}</select></label>
    </div>
    <details className="nicks-advanced"><summary>Расширенные фильтры <span className="nicks-muted">· {filterCount(value)} активных</span></summary>
      <p className="nicks-muted">Периоды включают обе даты (МСК). Несколько серверов указываются через запятую, название должно совпадать.</p>
      <div className="nicks-grid">
        <label>Источник активности<select value={value.activity_data} onChange={e=>set('activity_data',e.target.value as NickFilters['activity_data'])}><option value="any">Любой</option><option value="real">Реальные наблюдения</option><option value="legacy">Старая база</option><option value="unknown">Неизвестен</option></select></label>
        <label>Мин. длина ника<input inputMode="numeric" type="number" min="1" max="64" value={value.min_nick_length} onChange={e=>set('min_nick_length',e.target.value)}/></label>
        <label>Макс. длина ника<input inputMode="numeric" type="number" min="1" max="64" value={value.max_nick_length} onChange={e=>set('max_nick_length',e.target.value)}/></label>
      </div>
      <div className="nicks-ranges">{DATE_FIELDS.map(([key,label])=><fieldset key={key}><legend>{label}</legend>
        <label>С<input aria-label={label+' с'} type="date" value={value[`${key}_from`]} onChange={e=>set(`${key}_from`,e.target.value)}/></label>
        <label>По<input aria-label={label+' по'} type="date" value={value[`${key}_to`]} onChange={e=>set(`${key}_to`,e.target.value)}/></label>
      </fieldset>)}</div>
    </details>
    <div className="nicks-actions">
      <button type="submit" className="nicks-primary" disabled={busy}>Применить фильтры</button>
      <button type="button" disabled={busy} onClick={onReset}>Сбросить</button>
      {dirty&&<small className="nicks-muted">Есть неприменённые изменения</small>}
    </div>
  </form>;
}
