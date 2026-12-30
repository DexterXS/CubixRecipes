import {useState,useEffect,type ReactNode} from 'react';
import {TechnicalSubnav} from './TechnicalSubnav';
import {Nei3DPreviewPanel} from './Nei3DPreviewPanel';
import {useNei3DSource} from '../../services/atlas/Nei3DSourceProvider';

type View='atlases'|'aliases'|'ore';
const views:readonly {id:View;label:string}[]=[
  {id:'atlases',label:'Атласы и Модели'},
  {id:'aliases',label:'Регистр ID'},
  {id:'ore',label:'OreDict'}
];

/** One catalog workshop: the import wizard is the canonical upload entry. */
export function CatalogMaintenancePanel({atlases,aliases,ore,onImport,navRequest,serverId,canPreview3D=false}:{atlases:()=>ReactNode;aliases:()=>ReactNode;ore:()=>ReactNode;onImport:()=>void;navRequest?:{view?:string;revision:number};serverId?:string|null;canPreview3D?:boolean}){
  const [active,setActive]=useState<View>('atlases');
  const source=useNei3DSource();
  const [mode,setMode]=useState<'legacy'|'3d'>(()=>source.lookup||source.loading?'3d':'legacy');
  useEffect(()=>{setMode(source.lookup||source.loading?'3d':'legacy')},[serverId,canPreview3D]);
  useEffect(()=>{if(navRequest?.view&&['atlases','aliases','ore'].includes(navRequest.view))setActive(navRequest.view as View);},[navRequest?.revision]);
  return <section className="debug-section-grid catalog-maintenance">
    <div className="catalog-maintenance-head"><div><h2>Каталог и источники</h2><p>Загрузка данных сервера, атласы и сопоставление ID.</p></div>
      <button type="button" className="primary-button" onClick={onImport}>Обновление вайпа</button></div>
    <TechnicalSubnav label="Инструменты каталога" items={views} active={active} onSelect={setActive} alwaysVisible/>
    {active==='atlases'?<><div className="nei3d-mode-bar" role="group" aria-label="Источник NEI"><button type="button" className={mode==='legacy'?'active':''} aria-pressed={mode==='legacy'} onClick={()=>{source.disable();setMode('legacy')}}>Текущая логика</button>{canPreview3D&&serverId&&<button type="button" className={mode==='3d'?'active':''} aria-pressed={mode==='3d'} onClick={()=>setMode('3d')}>3D NEI · тест</button>}</div>{mode==='3d'&&canPreview3D&&serverId?<Nei3DPreviewPanel key={serverId} serverId={serverId}/>:atlases()}</>:active==='aliases'?aliases():ore()}
  </section>;
}
