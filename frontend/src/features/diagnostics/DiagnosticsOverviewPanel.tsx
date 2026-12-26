import {useState} from 'react';

type DiagnosticsOverviewPanelProps = {
  status:string;
  backendAvailable:boolean;
  lastApiStatus:string;
  lastParseResult:string;
  debugActive:boolean;
  textureLoadState:string;
  iconsResolved:number;
  iconTotal:number;
  draftCount:number;
  recipeType:string;
  bindingMode:string;
  summary:string;
  filledCells:number;
  nullCells:number;
  unresolvedCells:number;
  outputIconFound:boolean;
  showDetails?:boolean;
};

export function DiagnosticsOverviewPanel(props:DiagnosticsOverviewPanelProps) {
  const [copied,setCopied]=useState(false);
  // A small explicit report rather than serializing recipe objects, accounts,
  // credentials, arbitrary form contents, browser storage or internal paths.
  const report={backend:props.backendAvailable?'online':'unavailable',debug:props.debugActive,
    catalog:{icons:props.iconsResolved,total:props.iconTotal,loader:props.textureLoadState},
    draftCount:props.draftCount,recipe:{type:props.recipeType,binding:props.bindingMode,size:props.summary,
      filled:props.filledCells,empty:props.nullCells,unresolved:props.unresolvedCells,outputIconFound:props.outputIconFound}};
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='cubixrecipes-diagnostics.json';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  async function copy(){try{await navigator.clipboard.writeText(JSON.stringify(report,null,2));setCopied(true);}catch{download();}}
  if(props.showDetails===false)return <section className="settings-section"><div className="settings-section-title"><h3>Состояние сайта</h3></div><div className="kv-grid"><div><span>Сервер</span><strong>{props.backendAvailable?"Доступен":"Недоступен"}</strong></div><div><span>Иконки каталога</span><strong>{props.iconsResolved}/{props.iconTotal}</strong></div></div></section>;
  return <div className="debug-section-grid">
    <section className="settings-section">
      <div className="settings-section-title"><h3>Состояние сайта</h3><span>{props.status}</span></div>
      <div className="kv-grid">
        <div><span>Сервер</span><strong>{props.backendAvailable?'Доступен':'Недоступен'}</strong></div>
        <div><span>Последний запрос</span><strong>{props.lastApiStatus}</strong></div>
        <div><span>Последнее распознавание рецепта</span><strong>{props.lastParseResult}</strong></div>
        <div><span>Иконки каталога</span><strong>{props.iconsResolved}/{props.iconTotal}</strong></div>
        <div><span>Загрузка иконок</span><strong>{props.textureLoadState}</strong></div>
        <div><span>Черновики</span><strong>{props.draftCount}</strong></div>
        <div><span>Журнал Debug</span><strong>{props.debugActive?'Включён':'Выключен'}</strong></div>
      </div>
    </section>
    <details className="settings-section">
      <summary>Текущий рецепт · {props.unresolvedCells} проблемных ячеек</summary>
      <div className="kv-grid">
        <div><span>Тип</span><strong>{props.recipeType}</strong></div>
        <div><span>Сетка</span><strong>{props.summary}</strong></div>
        <div><span>Позиция</span><strong>{props.bindingMode}</strong></div>
        <div><span>Заполнено / пусто</span><strong>{props.filledCells} / {props.nullCells}</strong></div>
        <div><span>Иконка результата</span><strong>{props.outputIconFound?'Найдена':'Не найдена'}</strong></div>
      </div>
    </details>
    <section className="settings-section">
      <div className="settings-section-title"><h3>Отчёт для диагностики</h3><span>Краткое состояние без личных данных и полного содержимого рецептов.</span></div>
      <div className="file-actions"><button type="button" className="secondary-button" onClick={()=>void copy()}>{copied?'Скопировано':'Копировать отчёт'}</button><button type="button" onClick={download}>Скачать JSON</button></div>
    </section>
  </div>;
}
