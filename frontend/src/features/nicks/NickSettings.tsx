import {useEffect,useRef,useState} from 'react';
import {loadNickConfig,updateNickConfig} from './api';
import type {NickConfig} from './model';
import './nicks.css';
export default function NickSettings(){
 const [config,setConfig]=useState<NickConfig|null>(null);
 const [base,setBase]=useState('');
 const [enabled,setEnabled]=useState(false);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [retry,setRetry]=useState(0);
 const tokenRef=useRef<HTMLInputElement|null>(null);
 const controllerRef=useRef<AbortController|null>(null);
 const populate=(saved:NickConfig)=>{
   setConfig(saved);setBase(saved.base_url||'');setEnabled(saved.enabled);
 };
 useEffect(()=>{
   const c=new AbortController();controllerRef.current=c;setBusy(true);setError('');
   loadNickConfig(c.signal).then(saved=>{if(!c.signal.aborted)populate(saved);})
     .catch(()=>{if(!c.signal.aborted)setError('Не удалось получить настройки NickSync. Проверьте права и подключение.');})
     .finally(()=>{if(!c.signal.aborted)setBusy(false);});
   return ()=>controllerRef.current?.abort();
 },[retry]);
 async function save(){
   if(!config||busy)return;
   setError('');setNotice('');
   // Keep the secret only in the password element before submit and short-lived request data.
   const token=tokenRef.current?.value.trim()||'';
   const url=base.trim();
   if(enabled&&!config.token_configured&&!token){setError('Для включения подключения введите токен.');return;}
   if(url){try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error();}
     catch{setError('Укажите HTTPS-адрес NickSync без учётных данных, параметров и фрагментов URL.');return;}}
   else if(enabled){setError('Укажите адрес API.');return;}
   if(tokenRef.current)tokenRef.current.value='';
   const c=new AbortController();controllerRef.current=c;setBusy(true);
   try{const saved=await updateNickConfig({enabled,base_url:url,...(token?{token}:{})},c.signal);if(!c.signal.aborted){populate(saved);setNotice('Настройки подключения сохранены.');}}
   catch{if(!c.signal.aborted)setError('Не удалось сохранить. Проверьте адрес и права доступа, при необходимости введите токен повторно.');}
   finally{if(!c.signal.aborted)setBusy(false);}
 }
 return <section className="nicks nicks-settings">
   <h2>Подключение NickSync</h2><p className="nicks-muted">Сайт запрашивает данные и выгружает списки через свой сервер. Ключ доступа хранится только на сервере и после сохранения не отображается.</p>
   {error&&<p role="alert" className="nicks-error">{error}{!config&&<button type="button" disabled={busy} onClick={()=>setRetry(x=>x+1)}>Повторить</button>}</p>}
   {notice&&<p role="status">{notice}</p>}
   {!config&&busy&&<p>Загрузка…</p>}
   {config&&<form className="nicks-filters" onSubmit={e=>{e.preventDefault();void save();}}>
     <label className="nicks-check"><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/> Включить интеграцию</label>
     <label>HTTPS-адрес API<input type="url" placeholder="https://nick.dexterxi.de" value={base} disabled={busy} onChange={e=>setBase(e.target.value)} autoComplete="off"/></label>
     <label>Токен доступа <span className="nicks-muted">({config.token_configured?'сохранён':'не настроен'})</span><input type="password" ref={tokenRef} disabled={busy} autoComplete="new-password" spellCheck={false} placeholder={config.token_configured?'Пустое поле оставляет прежний токен':'Введите токен'}/></label>
     <button type="submit" className="nicks-primary" disabled={busy}>{busy?'Сохранение…':'Сохранить настройки'}</button>
   </form>}
 </section>;
}
