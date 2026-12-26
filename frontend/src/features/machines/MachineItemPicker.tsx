import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {itemFromRaw,itemSearch,type MachineCatalogItem,type MachineItemValue} from './model';
type Props={catalog:readonly MachineCatalogItem[];renderIcon:(raw:string)=>ReactNode;catalogOnly?:boolean;onPick:(value:MachineItemValue)=>void;onClose:()=>void};
function exactMachineItem(raw:string):boolean{
  const value=itemFromRaw(raw);if(!value||value.count!==1)return false;
  const meta=value.code.split(':')[2];
  return meta===undefined||(/^\d+$/.test(meta)&&Number(meta)<32767);
}
export function MachineItemPicker({catalog,renderIcon,catalogOnly=false,onPick,onClose}:Props){
  const [query,setQuery]=useState(''),[limit,setLimit]=useState(60),[manual,setManual]=useState(''),[error,setError]=useState('');
  const inputRef=useRef<HTMLInputElement>(null);
  const source=useMemo(()=>catalogOnly?catalog.filter(entry=>exactMachineItem(entry.raw)):catalog,[catalog,catalogOnly]);
  const results=useMemo(()=>itemSearch(source,query,limit+1),[source,query,limit]);
  useEffect(()=>{inputRef.current?.focus();const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',esc);return()=>window.removeEventListener('keydown',esc)},[onClose]);
  function pick(raw:string){
    const value=itemFromRaw(raw);if(!value){setError('Нужен точный ID <mod:item:meta>, при необходимости с литеральным NBT.');return;}
    if(catalogOnly&&!exactMachineItem(raw)){setError('Выберите точный вариант предмета, без wildcard.');return;}
    onPick(value);
  }
  return <div className="mach-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className="mach-picker" role="dialog" aria-modal="true" aria-label="Выбор предмета NEI">
      <header className="mach-row"><h2>Предметы NEI</h2><button type="button" onClick={onClose} aria-label="Закрыть выбор">✕</button></header>
      <label className="mach-field"><span>Поиск по названию или ID</span><input ref={inputRef} value={query} onChange={e=>{setQuery(e.target.value);setLimit(60)}} placeholder="Обсидиан, minecraft:obsidian…" onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/></label>
      <div className="mach-picker-results">
        {results.slice(0,limit).map(entry=><button type="button" key={entry.raw} onClick={()=>pick(entry.raw)} className="mach-item-result" title={entry.raw}>
          <span className="mach-icon">{renderIcon(entry.raw)}</span><span><strong>{entry.title}</strong><small>{entry.raw}</small></span>
        </button>)}
        {!results.length&&<p className="mach-muted">В каталоге выбранного сервера ничего не найдено.</p>}
        {results.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+60)}>Показать ещё</button>}
      </div>
      {!catalogOnly&&<details className="mach-picker-manual"><summary>Ввести ID вручную</summary><div className="mach-manual">
        <label className="mach-field"><span>Точный ID вручную (если нет в каталоге)</span><input value={manual} onChange={e=>{setManual(e.target.value);setError('')}} placeholder="mod:item:meta" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();if(manual.trim())pick(manual.startsWith('<')?manual:`<${manual}>`)}}}/></label><button type="button" disabled={!manual.trim()} onClick={()=>pick(manual.startsWith('<')?manual:`<${manual}>`)}>Выбрать ID</button>
      </div></details>}
      {error&&<p role="alert" className="mach-error">{error}</p>}
    </section>
  </div>;
}
