import {useEffect,useRef,useState} from 'react';
import {apiPath,request} from '../../services/api/client';
import {appEntryPath} from '../../config/runtime';
import {useNei3DSource} from '../../services/atlas/Nei3DSourceProvider';
import './Nei3DPreviewPanel.css';

type Version={version:string;pack:string;created_at:string;size:number;items:number;with_model:number;structures:number;visibility:'admin_preview'|'active'};
type Upload={id:string;chunk_size:number;size:number;received:number;status:'uploading'|'validating'|'ready'|'error';version?:string;verified_files?:number;total_files?:number;error?:string};
type Icon=[string,number,number,number];
type Item={key:number;id:string|null;name:string;meta:number|null;numeric:number|null;asset:number|null;icon:Icon|null;model_kind:string|null};
type Details=Item&{snbt:string|null;model:Record<string,unknown>|null};
const PAGE=48;
const FILE_LIMIT=384*1024*1024;
const formatMb=(n:number)=>(n/1024/1024).toFixed(1)+' МБ';
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
const endpoint=(path:string)=>apiPath('/admin/nei3d'+path);

export function Nei3DPreviewPanel({serverId}:{serverId:string}){
 const source=useNei3DSource();
 const [versions,setVersions]=useState<Version[]>([]),[version,setVersion]=useState(source.lookup?.version??'');
 const [published,setPublished]=useState<string|null>(null),[confirmRelease,setConfirmRelease]=useState<{version:string|null;expected:string|null}|null>(null),[publishing,setPublishing]=useState(false);
 const [confirmDelete,setConfirmDelete]=useState<{version:Version;expected:string|null;server:string}|null>(null),[deleting,setDeleting]=useState(false),[deleteNotice,setDeleteNotice]=useState('');
 const [file,setFile]=useState<File|null>(null),[upload,setUpload]=useState<Upload|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [query,setQuery]=useState(''),[page,setPage]=useState(1),[structures,setStructures]=useState(false),[items,setItems]=useState<Item[]>([]),[total,setTotal]=useState(0),[details,setDetails]=useState<Details|null>(null),[loading,setLoading]=useState(false);
 const iframe=useRef<HTMLIFrameElement>(null),abort=useRef<AbortController|null>(null),selectedAbort=useRef<AbortController|null>(null),resume=useRef<{file:File;upload:Upload}|null>(null);
 const headers={'X-Server-Id':serverId};
 const get=<T,>(path:string,signal?:AbortSignal)=>request<T>(endpoint(path),{headers,cache:'no-store',signal});
 async function refreshVersions(signal?:AbortSignal,preferred?:string){
   const data=await get<{versions:Version[];active_version?:string|null}>('/versions',signal);
   if(signal?.aborted)return;
   setVersions(data.versions);setPublished(data.active_version??null);setVersion(v=>preferred&&data.versions.some(x=>x.version===preferred)?preferred:data.versions.some(x=>x.version===v)?v:(data.versions[0]?.version||''));
 }
 useEffect(()=>{const c=new AbortController();refreshVersions(c.signal).catch(e=>{if(!c.signal.aborted)setError(errorText(e))});return()=>{c.abort();abort.current?.abort();selectedAbort.current?.abort()}},[serverId]);
 useEffect(()=>{setPage(1);setDetails(null);selectedAbort.current?.abort()},[version,query,structures]);
 useEffect(()=>{if(source.enabled&&version)source.activate(version)},[source.enabled,source.activate,version]);
 useEffect(()=>{
   setItems([]);setTotal(0);setDetails(null);if(!version)return;
   const c=new AbortController();setLoading(true);
   const timer=window.setTimeout(()=>get<{items:Item[];total:number}>('/items?version='+encodeURIComponent(version)+'&q='+encodeURIComponent(query)+'&page='+page+'&limit='+PAGE+'&structures='+structures,c.signal)
      .then(x=>{if(!c.signal.aborted){setItems(x.items);setTotal(x.total);setLoading(false)}})
      .catch(e=>{if(!c.signal.aborted){setError(errorText(e));setLoading(false)}}),200);
   return()=>{clearTimeout(timer);c.abort();selectedAbort.current?.abort()};
 },[serverId,version,query,page,structures]);
 async function publishRelease(){
   if(!source.canPublish||!confirmRelease||publishing||deleting)return;
   setPublishing(true);setError('');
   try{
     await request(endpoint('/publish'),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({version:confirmRelease.version,expected_active:confirmRelease.expected,confirmed:true})});
     setConfirmRelease(null);await refreshVersions(undefined,confirmRelease.version??undefined);await source.refreshActive();source.useActive();
   }catch(e){setError(errorText(e))}finally{setPublishing(false)}
 }
 async function deleteRelease(){
   if(!source.canPublish||!confirmDelete||confirmDelete.server!==serverId||deleting||publishing||busy)return;
   const target=confirmDelete;
   setDeleting(true);setError('');setDeleteNotice('');
   // Stop preview reads of the closed release; return to the approved source.
   selectedAbort.current?.abort();setDetails(null);source.useActive();
   try{
     const result=await request<{deleted_version:string;archive_bytes:number;active_version:string|null}>(endpoint('/versions/'+encodeURIComponent(target.version.version)+'/delete'),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({expected_active:target.expected,confirmed:true})});
     if(result.deleted_version!==target.version.version)throw Error('Сервер подтвердил другую версию');
     setConfirmDelete(null);
     setDeleteNotice('Версия '+target.version.version.slice(0,8)+' удалена.');
     await refreshVersions(undefined,result.active_version??undefined);
     await source.refreshActive();source.useActive();
   }catch(e){setError(errorText(e))}
   finally{setDeleting(false)}
 }
 async function uploadFile(){
   if(!file||busy||deleting||publishing)return;
   if(file.size>FILE_LIMIT||!file.name.toLowerCase().endsWith('.zip')){setError('Выберите ZIP до 384 МБ.');return}
   const c=new AbortController();abort.current=c;setBusy(true);setError('');
   try{
     let state:Upload;
     if(resume.current?.file===file){state=await get<Upload>('/uploads/'+resume.current.upload.id,c.signal)}
     else{state=await request<Upload>(endpoint('/uploads'),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({filename:file.name,size:file.size}),signal:c.signal});resume.current={file,upload:state}}
     setUpload(state);
     if(state.status==='uploading'){
       for(let offset=state.received;offset<file.size;offset=state.received){
         const index=Math.floor(offset/state.chunk_size),chunk=file.slice(offset,offset+state.chunk_size);
         state=await request<Upload>(endpoint('/uploads/'+state.id+'/chunks/'+index),{method:'PUT',headers,body:chunk,signal:c.signal});setUpload(state);resume.current={file,upload:state}
       }
     }
     if(state.status!=='ready'&&state.status!=='validating')state=await request<Upload>(endpoint('/uploads/'+state.id+'/finish'),{method:'POST',headers,signal:c.signal});
     setUpload(state);
     while(state.status==='validating'){
       await new Promise<void>((resolve,reject)=>{const t=window.setTimeout(resolve,1300);c.signal.addEventListener('abort',()=>{clearTimeout(t);reject(new Error('Остановлено'))},{once:true})});
       state=await get<Upload>('/uploads/'+state.id,c.signal);setUpload(state);
     }
     if(state.status!=='ready')throw new Error(state.error||'Проверка ZIP не завершена.');
     resume.current=null;await refreshVersions(c.signal,state.version);
   }catch(e){if(!c.signal.aborted)setError(errorText(e))}
   finally{setBusy(false);abort.current=null}
 }
 async function select(item:Item){
   selectedAbort.current?.abort();const c=new AbortController();selectedAbort.current=c;
   setError('');setDetails(null);
   try{const x=await get<Details>('/items/'+item.key+'?version='+encodeURIComponent(version),c.signal);if(!c.signal.aborted)setDetails(x)}
   catch(e){if(!c.signal.aborted)setError(errorText(e))}
 }
 function resource(path:string){return endpoint('/files/'+path.split('/').map(encodeURIComponent).join('/'))+'?version='+encodeURIComponent(version)+'&server='+encodeURIComponent(serverId)}
 function showModel(){iframe.current?.contentWindow?.postMessage({type:'cubix-nei3d:show',asset:details?.model||null,name:details?.name||'',base:endpoint('/files/'),server:serverId,version},window.location.origin)}
 useEffect(()=>{showModel()},[details,serverId,version]);
 function tile(icon:Icon|null){if(!icon)return <span className="nei3d-missing">?</span>;const [p,x,y,n]=icon;return <span className="nei3d-tile"><span style={{width:n,height:n,backgroundImage:'url("'+resource(p)+'")',backgroundPosition:'-'+x+'px -'+y+'px',transform:'scale('+44/n+')'}}/></span>}
 const chosen=versions.find(v=>v.version===version);
 return <section className="nei3d-preview">
  <div className="nei3d-header"><div><h3>3D NEI · эксперимент</h3><p>Только администраторы. Выбранная версия заменяет иконки в NEI, крафтах и справочниках в твоей сессии. Если точной модели нет, остаётся старая иконка.</p></div><b className="nei3d-private">🔒 Закрыто</b></div>
  {source.enabled&&<div className="nei3d-global-status" role="status">{source.loading?'Подключаем 3D-источник ко всему сайту…':source.lookup?'3D NEI включён по всему сайту · '+source.lookup.count.toLocaleString('ru')+' точных иконок':source.error?'3D не подключён: '+source.error:'Старый режим активен, пока не загружена версия.'}</div>}
  <div className="nei3d-import"><label>ZIP от экспортёра CubixRecipe<input aria-label="Архив 3D NEI" type="file" accept=".zip,application/zip" disabled={busy||deleting||publishing} onChange={e=>{setFile(e.target.files?.[0]||null);setUpload(null);resume.current=null}}/></label><button type="button" className="primary-button" disabled={!file||busy||deleting||publishing} onClick={()=>void uploadFile()}>{busy?'Загрузка и проверка…':'Загрузить ZIP'}</button>{busy&&<button type="button" onClick={()=>abort.current?.abort()}>Остановить</button>}</div>
  {upload&&<div className="nei3d-progress" role="status"><progress value={upload.status==='validating'?(upload.verified_files||0):upload.received} max={upload.status==='validating'?(upload.total_files||1):upload.size}/><span>{upload.status==='validating'?'Проверка файлов: '+(upload.verified_files||0)+'/'+(upload.total_files||'…'):upload.status==='ready'?'ZIP проверен':formatMb(upload.received)+' / '+formatMb(upload.size)}</span></div>}
  {error&&<div role="alert" className="nei3d-error">{error}</div>}
  {!versions.length?<p className="inline-hint">Загрузите архив, чтобы проверить каталог. До этого старый NEI остаётся рабочим.</p>:<>
  <div className="nei3d-version"><label>Тестовая версия <select aria-label="Тестовая версия" value={version} disabled={deleting||publishing||busy} onChange={e=>{setConfirmRelease(null);setConfirmDelete(null);setDeleteNotice('');setVersion(e.target.value)}}>{versions.map(v=><option key={v.version} value={v.version}>{v.visibility==='active'?'🟢 Основная':'🔒 Закрытая'} · {v.pack} · {v.created_at.slice(0,10)} · {v.version.slice(0,8)}</option>)}</select></label>{chosen&&<span>{chosen.items.toLocaleString('ru')} стеков · {chosen.with_model.toLocaleString('ru')} моделей · {chosen.structures} конструкций · {formatMb(chosen.size)}</span>}</div>
  {source.canPublish&&<div className="nei3d-global-status"><strong>Основная версия сервера</strong><p>{published?'Опубликована: '+published.slice(0,8):'Пока действует старый NEI.'} Загрузка нового ZIP никогда не переключает игроков автоматически.</p>{chosen&&chosen.version!==published&&<button type="button" className="primary-button" disabled={publishing||busy||deleting} onClick={()=>{setConfirmDelete(null);setConfirmRelease({version:chosen.version,expected:published})}}>Сделать основной для всех</button>}{published&&<button type="button" disabled={publishing||busy||deleting} onClick={()=>{setConfirmDelete(null);setConfirmRelease({version:null,expected:published})}}>Вернуть старый атлас всем</button>}{confirmRelease&&<div role="alert"><p>{confirmRelease.version?'Версия '+confirmRelease.version.slice(0,8)+' станет доступна всем пользователям этого сервера. Убедись, что это не закрытый набор следующего вайпа.':'Все пользователи этого сервера вернутся к старым атласам. ZIP останутся на сервере.'}</p><button type="button" className="primary-button" disabled={publishing} onClick={()=>void publishRelease()}>{publishing?'Применение…':'Подтвердить переключение'}</button><button type="button" disabled={publishing} onClick={()=>setConfirmRelease(null)}>Отмена</button></div>}</div>}
  {source.canPublish&&chosen&&chosen.visibility==='admin_preview'&&chosen.version!==published&&<div className="nei3d-delete-section">
    <button type="button" className="nei3d-delete-button" disabled={deleting||publishing||busy} onClick={()=>{setConfirmRelease(null);setConfirmDelete({version:chosen,expected:published,server:serverId});setDeleteNotice('')}}>Удалить версию</button>
    {confirmDelete&&confirmDelete.server===serverId&&confirmDelete.version.version===chosen.version&&<div role="alertdialog" aria-label="Подтверждение удаления версии" className="nei3d-delete-confirm">
      <p>Окончательно удалить закрытую версию {confirmDelete.version.version.slice(0,8)} ({confirmDelete.version.pack}, {formatMb(confirmDelete.version.size)})? ZIP, модели и индекс будут удалены с сервера. Основная версия останется без изменений. Убедись, что это не набор следующего вайпа.</p>
      <button type="button" className="nei3d-delete-button" disabled={deleting} onClick={()=>void deleteRelease()}>{deleting?'Удаление…':'Удалить окончательно'}</button>
      <button type="button" disabled={deleting} onClick={()=>setConfirmDelete(null)}>Отмена удаления</button>
    </div>}
  </div>}
  {deleteNotice&&<p role="status" className="nei3d-global-status">{deleteNotice}</p>}
  <div className="nei3d-main">
    <div><div className="nei3d-search"><input aria-label="Поиск 3D NEI" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Название, ID, meta…"/><label><input type="checkbox" checked={structures} onChange={e=>setStructures(e.target.checked)}/> Мультиблоки</label></div>
      <div className="nei3d-grid">{items.map(r=><button type="button" aria-label={r.name+' '+(r.id||'')+' '+(r.meta??'')} title={r.name+'\n'+(r.id||'')+':'+(r.meta??'')} key={r.key} className={details?.key===r.key?'selected':''} onClick={()=>void select(r)}>{tile(r.icon)}<small>{r.asset==null?'—':r.model_kind==='geo_mesh'?'GEO':r.model_kind==='runtime_mesh'?'MC':'3D'}</small></button>)}</div>
      {loading&&<p role="status">Загрузка…</p>}{!loading&&!items.length&&<p>Ничего не найдено</p>}
      <div className="nei3d-pagination"><button type="button" disabled={page<=1} onClick={()=>setPage(v=>v-1)}>◀</button><span>{page} / {Math.max(1,Math.ceil(total/PAGE))} · {total}</span><button type="button" disabled={page*PAGE>=total} onClick={()=>setPage(v=>v+1)}>▶</button></div>
    </div>
    <div className="nei3d-details"><iframe title="Просмотр 3D-модели" ref={iframe} src={appEntryPath()+'nei3d-viewer/index.html'} onLoad={showModel}/>{details?<><h4>{details.name}</h4><small>{details.id} · meta {details.meta??'—'} · ID {details.numeric??'—'}</small>{!details.model&&<p>Подтверждённая модель отсутствует.</p>}{details.snbt&&<details><summary>NBT</summary><pre>{details.snbt}</pre></details>}</>:<p>Выберите предмет для вращения.</p>}</div>
  </div></>}
 </section>
}
