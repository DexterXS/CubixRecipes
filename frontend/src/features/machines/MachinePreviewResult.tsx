import {useEffect,useRef} from 'react';
import {copyText,previewFilename,writeDownload,type MachinePreview} from './model';
export function MachinePreviewResult({preview,modId,onNotice}:{preview:MachinePreview;modId:string;onNotice:(text:string)=>void}){
  const format=preview.format==='xml'?'xml':'zs';
  const canDownload=preview.verified&&!preview.draftOnly;
  const resultRef=useRef<HTMLElement>(null);
  useEffect(()=>{resultRef.current?.scrollIntoView?.({behavior:'smooth',block:'nearest'})},[preview]);
  return <section ref={resultRef} className="mach-preview-result" aria-label="Результат проверки файла">
    <div className="mach-row"><strong>{canDownload?'Файл готов':'Черновик готов · требуется проверка'}</strong>
      <div className="mach-actions">
        {canDownload&&<button type="button" className="mach-primary" onClick={()=>writeDownload(previewFilename(preview,modId),preview.code,format==='xml'?'application/xml':'application/octet-stream')}>Скачать .{format}</button>}
        <button type="button" onClick={()=>void copyText(preview.code).then(()=>onNotice('Скопировано.')).catch(e=>onNotice(e instanceof Error?e.message:String(e)))}>Копировать код</button>
      </div>
    </div>
    {preview.warnings?.map(w=><p className="mach-warning" key={w}>{w}</p>)}
    <details className="mach-code-details"><summary>Посмотреть код</summary><pre aria-label={format==='xml'?'Готовый XML':preview.draftOnly?'Черновик текста':'Готовый ZenScript'}>{preview.code}</pre></details>
  </section>;
}
