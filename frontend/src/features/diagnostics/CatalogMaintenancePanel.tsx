import {useState,useEffect,type ReactNode} from 'react';
import {TechnicalSubnav} from './TechnicalSubnav';

type View='atlases'|'aliases'|'ore';
const views:readonly {id:View;label:string}[]=[
  {id:'atlases',label:'Атласы'},
  {id:'aliases',label:'Регистр ID'},
  {id:'ore',label:'OreDict'}
];

/** One catalog workshop: the import wizard is the canonical upload entry. */
export function CatalogMaintenancePanel({atlases,aliases,ore,onImport,navRequest}:{atlases:()=>ReactNode;aliases:()=>ReactNode;ore:()=>ReactNode;onImport:()=>void;navRequest?:{view?:string;revision:number}}){
  const [active,setActive]=useState<View>('atlases');
  useEffect(()=>{if(navRequest?.view&&['atlases','aliases','ore'].includes(navRequest.view))setActive(navRequest.view as View);},[navRequest?.revision]);
  return <section className="debug-section-grid catalog-maintenance">
    <div className="catalog-maintenance-head"><div><h2>Каталог и источники</h2><p>Загрузка данных сервера, атласы и сопоставление ID.</p></div>
      <button type="button" className="primary-button" onClick={onImport}>Обновление вайпа</button></div>
    <TechnicalSubnav label="Инструменты каталога" items={views} active={active} onSelect={setActive} alwaysVisible/>
    {active==='atlases'?atlases():active==='aliases'?aliases():ore()}
  </section>;
}
