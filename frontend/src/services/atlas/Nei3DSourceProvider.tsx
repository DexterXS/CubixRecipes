import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {apiPath,request} from '../api/client';
import {appEntryPath} from '../../config/runtime';
import '../../features/diagnostics/Nei3DPreviewPanel.css';
import {createNei3DIconLookup,type Nei3DIconIndex,type Nei3DIconLookup} from './nei3dLookup';

type Model={name:string;model:Record<string,unknown>|null};
type Source={enabled:boolean;lookup:Nei3DIconLookup|null;loading:boolean;error:string;activate:(version:string)=>void;disable:()=>void;openModel:(raw:string)=>void};
const noop=()=>{};
const Context=createContext<Source>({enabled:false,lookup:null,loading:false,error:'',activate:noop,disable:noop,openModel:noop});
export function useNei3DSource(){return useContext(Context)}

/** A verified, selected-server admin session owns this in-memory preview. */
export function Nei3DSourceProvider({serverId,enabled,children}:{serverId:string;enabled:boolean;children:ReactNode}){
 const [lookup,setLookup]=useState<Nei3DIconLookup|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [model,setModel]=useState<Model|null>(null),[modelError,setModelError]=useState(''),[modelOpen,setModelOpen]=useState(false);
 const fetchRef=useRef<AbortController|null>(null),modelRef=useRef<AbortController|null>(null),requested=useRef(''),iframe=useRef<HTMLIFrameElement>(null);
 const endpoint=apiPath('/admin/nei3d');
 const disable=useCallback(()=>{fetchRef.current?.abort();modelRef.current?.abort();requested.current='';setLookup(null);setLoading(false);setError('');setModelOpen(false);setModel(null)},[]);
 useEffect(()=>()=>{fetchRef.current?.abort();modelRef.current?.abort()},[]);
 useEffect(()=>{disable()},[serverId,enabled,disable]);
 const activate=useCallback((version:string)=>{
   if(!enabled||!version||requested.current===version)return;
   fetchRef.current?.abort();modelRef.current?.abort();const controller=new AbortController();fetchRef.current=controller;requested.current=version;
   setLookup(null);setLoading(true);setError('');setModelOpen(false);setModel(null);
   void request<Nei3DIconIndex>(endpoint+'/icon-index?version='+encodeURIComponent(version),{headers:{'X-Server-Id':serverId},signal:controller.signal,cache:'no-store'})
     .then(index=>{if(controller.signal.aborted)return;if(index.version!==version)throw Error('Неверная версия каталога');const resolved=createNei3DIconLookup(index,serverId);if(!resolved.count)throw Error('Нет подходящих 3D-иконок');setLookup(resolved)})
     .catch(e=>{if(!controller.signal.aborted){requested.current='';setError(e instanceof Error?e.message:String(e))}})
     .finally(()=>{if(!controller.signal.aborted)setLoading(false)});
 },[enabled,serverId,endpoint]);
 const activeLookup=enabled&&lookup?.serverId===serverId?lookup:null;
 const openModel=useCallback((raw:string)=>{
   const key=activeLookup?.modelKey(raw);if(key==null||!activeLookup)return;
   modelRef.current?.abort();const controller=new AbortController();modelRef.current=controller;setModel(null);setModelOpen(true);setModelError('');
   void request<Model>(endpoint+'/items/'+key+'?version='+encodeURIComponent(activeLookup.version),{headers:{'X-Server-Id':serverId},signal:controller.signal,cache:'no-store'})
     .then(data=>{if(!controller.signal.aborted)setModel(data)}).catch(e=>{if(!controller.signal.aborted)setModelError(e instanceof Error?e.message:String(e))});
 },[activeLookup,endpoint,serverId]);
 const showModel=()=>{if(model&&activeLookup)iframe.current?.contentWindow?.postMessage({type:'cubix-nei3d:show',asset:model.model,name:model.name,base:endpoint+'/files/',server:serverId,version:activeLookup.version},window.location.origin)};
 useEffect(showModel,[model,activeLookup,serverId,endpoint]);
 const closeModel=()=>{modelRef.current?.abort();setModelOpen(false);setModel(null);setModelError('')};
 return <Context.Provider value={{enabled,lookup:activeLookup,loading,error,activate,disable,openModel}}>{children}{modelOpen&&activeLookup&&<div role="dialog" aria-modal="true" aria-label="3D модель предмета" className="nei3d-global-modal" onClick={closeModel}><section onClick={e=>e.stopPropagation()}><header><strong>{model?.name??'3D модель'}</strong><button type="button" onClick={closeModel} aria-label="Закрыть 3D модель">×</button></header>{modelError&&<p role="alert">{modelError}</p>}{!model&&!modelError&&<p role="status">Загрузка модели…</p>}<iframe title="3D модель предмета" ref={iframe} src={appEntryPath()+'nei3d-viewer/index.html'} onLoad={showModel}/></section></div>}</Context.Provider>;
}
