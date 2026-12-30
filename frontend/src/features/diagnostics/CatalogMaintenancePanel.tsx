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
  const currentMode=()=>source.mode==='preview'?'3d':source.mode==='active'&&source.activeVersion?'active':'legacy';
  const [mode,setMode]=useState<'legacy'|'3d'|'active'>(currentMode);
  useEffect(()=>{setMode(currentMode())},[serverId,canPreview3D]);
  useEffect(()=>{if(source.mode==='active'&&source.activeVersion)setMode(v=>v==='3d'?v:'active')},[source.mode,source.activeVersion]);
  useEffect(()=>{if(navRequest?.view&&['atlases','aliases','ore'].includes(navRequest.view))setActive(navRequest.view as View);},[navRequest?.revision]);
  return <section className="debug-section-grid catalog-maintenance">
    <div className="catalog-maintenance-head"><div><h2>Каталог и источники</h2><p>Загрузка данных сервера, атласы и сопоставление ID.</p></div>
      <button type="button" className="primary-button" onClick={onImport}>Обновление вайпа</button></div>
    <TechnicalSubnav label="Инструменты каталога" items={views} active={active} onSelect={setActive} alwaysVisible/>
    {active==='atlases'?<><div className="nei3d-mode-bar" role="group" aria-label="Источник NEI">{source.activeVersion&&<button type="button" className={mode==='active'?'active':''} aria-pressed={mode==='active'} onClick={()=>{source.useActive();setMode('active')}}>Основной 3D NEI</button>}<button type="button" className={mode==='legacy'?'active':''} aria-pressed={mode==='legacy'} onClick={()=>{source.disable();setMode('legacy')}}>Текущая логика</button>{canPreview3D&&serverId&&<button type="button" className={mode==='3d'?'active':''} aria-pressed={mode==='3d'} onClick={()=>setMode('3d')}>3D NEI · тест</button>}</div>{mode==='3d'&&canPreview3D&&serverId?<Nei3DPreviewPanel key={serverId} serverId={serverId}/>:mode==='active'?<section className="nei3d-global-status"><h3>Основной режим: 3D NEI</h3><p>{source.loading?'Загрузка активной версии…':source.lookup?source.lookup.count.toLocaleString('ru')+' точных иконок · действует для всех пользователей сервера.':'Старые иконки используются как резерв.'}</p><p>Для загрузки и публикации следующей версии открой 3D NEI · тест.</p></section>:atlases()}</>:active==='aliases'?aliases():ore()}
  </section>;
}
