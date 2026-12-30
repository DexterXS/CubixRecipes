import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {apiPath,request} from '../api/client';
import {appEntryPath} from '../../config/runtime';
import '../../features/diagnostics/Nei3DPreviewPanel.css';
import {createNei3DIconLookup,nei3dEndpoint,type Nei3DAccess,type Nei3DIconIndex,type Nei3DIconLookup} from './nei3dLookup';

type Model={name:string;model:Record<string,unknown>|null};
type Mode='active'|'legacy'|'preview';
type Source={enabled:boolean;canPublish:boolean;activeVersion:string|null;mode:Mode;lookup:Nei3DIconLookup|null;loading:boolean;error:string;activate:(version:string)=>void;disable:()=>void;useActive:()=>void;refreshActive:()=>Promise<void>;openModel:(raw:string)=>void};
const noop=()=>{};
const Context=createContext<Source>({enabled:false,canPublish:false,activeVersion:null,mode:'active',lookup:null,loading:false,error:'',activate:noop,disable:noop,useActive:noop,refreshActive:async()=>{},openModel:noop});
export function useNei3DSource(){return useContext(Context)}

/** Verified server and account scope. Published assets are the default, with
 * staged previews available solely to explicitly authorized admin sessions. */
export function Nei3DSourceProvider({serverId,enabled,canPublish=false,children}:{serverId:string;enabled:boolean;canPublish?:boolean;children:ReactNode}){
 const [lookup,setLookup]=useState<Nei3DIconLookup|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [activeVersion,setActiveVersion]=useState<string|null>(null),[mode,setMode]=useState<Mode>('active');
 const [model,setModel]=useState<Model|null>(null),[modelError,setModelError]=useState(''),[modelOpen,setModelOpen]=useState(false);
 const fetchRef=useRef<AbortController|null>(null),statusRef=useRef<AbortController|null>(null),modelRef=useRef<AbortController|null>(null),requested=useRef(''),iframe=useRef<HTMLIFrameElement>(null),modeRef=useRef<Mode>('active'),activeRef=useRef<string|null>(null);
 const clear=useCallback(()=>{fetchRef.current?.abort();modelRef.current?.abort();requested.current='';setLookup(null);setLoading(false);setError('');setModelOpen(false);setModel(null)},[]);
 const loadIndex=useCallback((version:string|null,access:Nei3DAccess)=>{
   if(access==='preview'&&!enabled)return;
   if(!version){clear();return}
   const identity=access+':'+version;if(requested.current===identity)return;
   fetchRef.current?.abort();modelRef.current?.abort();const controller=new AbortController();fetchRef.current=controller;requested.current=identity;
   setLookup(null);setLoading(true);setError('');setModelOpen(false);setModel(null);
   void request<Nei3DIconIndex>(nei3dEndpoint(access)+'/icon-index?version='+encodeURIComponent(version),{headers:{'X-Server-Id':serverId},signal:controller.signal,cache:'no-store'})
     .then(index=>{if(controller.signal.aborted)return;if(index.version!==version)throw Error('Неверная версия каталога');const resolved=createNei3DIconLookup(index,serverId,access);if(!resolved.count)throw Error('Нет подходящих 3D-иконок');setLookup(resolved)})
     .catch(e=>{if(!controller.signal.aborted){requested.current='';setError(e instanceof Error?e.message:String(e))}})
     .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
 },[enabled,serverId,clear]);
 const refreshActive=useCallback(async()=>{
   statusRef.current?.abort();const controller=new AbortController();statusRef.current=controller;
   try{
     const data=await request<{version:string|null;mode:string}>(nei3dEndpoint('active')+'/active',{headers:{'X-Server-Id':serverId},signal:controller.signal,cache:'no-store'});
     if(controller.signal.aborted)return;
     const version=typeof data.version==='string'&&/^[a-f0-9]{24}$/.test(data.version)?data.version:null;
     activeRef.current=version;setActiveVersion(version);if(modeRef.current==='active')loadIndex(version,'active');
   }catch{if(!controller.signal.aborted&&modeRef.current==='active'){clear();activeRef.current=null;setActiveVersion(null)}}
 },[serverId,loadIndex,clear]);
 useEffect(()=>{
   modeRef.current='active';setMode('active');activeRef.current=null;setActiveVersion(null);clear();void refreshActive();
   const focus=()=>{if(document.visibilityState!=='hidden')void refreshActive()};
   window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);const timer=window.setInterval(focus,120000);
   return()=>{window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);window.clearInterval(timer);statusRef.current?.abort();fetchRef.current?.abort();modelRef.current?.abort()};
 },[serverId,enabled,refreshActive,clear]);
 const activate=useCallback((version:string)=>{if(!enabled||!version)return;modeRef.current='preview';setMode('preview');loadIndex(version,'preview')},[enabled,loadIndex]);
 const disable=useCallback(()=>{if(!enabled)return;modeRef.current='legacy';setMode('legacy');clear()},[enabled,clear]);
 const useActive=useCallback(()=>{modeRef.current='active';setMode('active');loadIndex(activeRef.current,'active');void refreshActive()},[loadIndex,refreshActive]);
 const activeLookup=lookup?.serverId===serverId&&(lookup.access==='active'||enabled)?lookup:null;
 const endpoint=nei3dEndpoint(activeLookup?.access??'active');
 const openModel=useCallback((raw:string)=>{
   const key=activeLookup?.modelKey(raw);if(key==null||!activeLookup)return;
   modelRef.current?.abort();const controller=new AbortController();modelRef.current=controller;setModel(null);setModelOpen(true);setModelError('');
   void request<Model>(endpoint+'/items/'+key+'?version='+encodeURIComponent(activeLookup.version),{headers:{'X-Server-Id':serverId},signal:controller.signal,cache:activeLookup.access==='active'?'default':'no-store'})
     .then(data=>{if(!controller.signal.aborted)setModel(data)}).catch(e=>{if(!controller.signal.aborted)setModelError(e instanceof Error?e.message:String(e))});
 },[activeLookup,endpoint,serverId]);
 const showModel=()=>{if(model&&activeLookup)iframe.current?.contentWindow?.postMessage({type:'cubix-nei3d:show',asset:model.model,name:model.name,base:endpoint+'/files/',server:serverId,version:activeLookup.version},window.location.origin)};
 useEffect(showModel,[model,activeLookup,serverId,endpoint]);
 const closeModel=()=>{modelRef.current?.abort();setModelOpen(false);setModel(null);setModelError('')};
 return <Context.Provider value={{enabled,canPublish,activeVersion,mode,lookup:activeLookup,loading,error,activate,disable,useActive,refreshActive,openModel}}>{children}{modelOpen&&activeLookup&&<div role="dialog" aria-modal="true" aria-label="3D модель предмета" className="nei3d-global-modal" onClick={closeModel}><section onClick={e=>e.stopPropagation()}><header><strong>{model?.name??'3D модель'}</strong><button type="button" onClick={closeModel} aria-label="Закрыть 3D модель">×</button></header>{modelError&&<p role="alert">{modelError}</p>}{!model&&!modelError&&<p role="status">Загрузка модели…</p>}<iframe title="3D модель предмета" ref={iframe} src={appEntryPath()+'nei3d-viewer/index.html'} onLoad={showModel}/></section></div>}</Context.Provider>;
}
