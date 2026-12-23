import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentUser, getGoogleLoginUrl, logoutCurrentUser } from '../services/api';
import { AUTH_RECHECK_EVENT } from '../services/api/client';
import { rememberBestiaryRouteForLogin, readBestiaryRoute, bestiaryPath } from '../features/bestiary/routes';
import { firstPartyAppLink } from '../config/runtime';
import { flushLocalRecovery } from '../app/recovery';
import { AuthMeResponse, AuthUser } from '../types';

const AUTH_SESSION_CACHE_KEY = 'cubixrecipes:auth-session-v1';
interface AuthGateProps { children: (user: AuthUser, onLogout: () => Promise<void>) => JSX.Element; }
function readCachedAuth(): AuthMeResponse | null {
  try {
    const parsed=JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_CACHE_KEY)??'null') as AuthMeResponse|null;
    if(!parsed?.authenticated||!parsed.user?.email||!parsed.user.role)return null;
    return parsed;
  }catch{return null;}
}
function persistAuth(auth:AuthMeResponse):void {
  try {
    if(auth.authenticated&&auth.user)window.sessionStorage.setItem(AUTH_SESSION_CACHE_KEY,JSON.stringify(auth));
    else window.sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
  }catch{/* Cache is never a credential or substitute for API authorization. */}
}
export function AuthGate({children}:AuthGateProps) {
  // The cache signals that a denial may be surprising; it does not identify
  // the user for a private workspace. Verify the real cookie on every reload.
  const [auth,setAuth]=useState<AuthMeResponse|null>(null);
  const authRef=useRef(auth);
  const knownSession=useRef(Boolean(readCachedAuth()));
  const [loading,setLoading]=useState(auth===null);
  const [retry,setRetry]=useState(0);
  const [recovery,setRecovery]=useState<'connection'|'session'|null>(null);
  const denialProbe=useRef(0);
  const mounted=useRef(false);
  const epoch=useRef(0);
  const inFlight=useRef<Promise<void>|null>(null);
  const lastCheck=useRef(0);
  const signedOut=useRef(false);
  const publish=useCallback((next:AuthMeResponse)=>{
    const previous=authRef.current?.user;
    // Flush locally before revocation, sign-out or switching accounts/roles.
    if(previous&&(!next.authenticated||!next.user||next.access_allowed===false||
      previous.id!==next.user.id||previous.email!==next.user.email||previous.role!==next.user.role||
      previous.is_root_admin!==next.user.is_root_admin))flushLocalRecovery('auth-session');
    authRef.current=next;
    knownSession.current=Boolean(next.authenticated&&next.user);
    signedOut.current=!knownSession.current;
    setAuth(next);
    persistAuth(next);
  },[]);
  const refreshAuth=useCallback(()=>{
    if(signedOut.current)return Promise.resolve();
    if(inFlight.current)return inFlight.current;
    const generation=epoch.current;
    lastCheck.current=Date.now();
    const task=(async()=>{
      try{
        const next=await getCurrentUser();
        if(!mounted.current||generation!==epoch.current)return;
        // A deployment may temporarily have no database connection or auth
        // configuration. This is not a verified logout; never clear recovery.
        if(next.auth_retryable||!next.auth_configured){
          denialProbe.current=0;setRecovery('connection');setRetry(n=>n+1);return;
        }
        // Confirm a surprising loss of a previously working session once. A
        // second definitive denial is real, not something a cached user can override.
        if((!next.authenticated||!next.user)&&knownSession.current&&!denialProbe.current){
          denialProbe.current=1;setRecovery('session');setRetry(n=>n+1);return;
        }
        denialProbe.current=0;setRetry(0);setRecovery(null);publish(next);
      }catch{
        if(mounted.current&&generation===epoch.current){denialProbe.current=0;setRecovery('connection');setRetry(n=>n+1);}
      }finally{
        if(mounted.current&&generation===epoch.current)setLoading(false);
      }
    })();
    inFlight.current=task;
    void task.finally(()=>{if(inFlight.current===task)inFlight.current=null;});
    return task;
  },[publish]);
  async function handleLogout(){
    try{
      // Do not leave an in-flight account check capable of restoring a logged-out user.
      epoch.current++;inFlight.current=null;setRetry(0);setRecovery(null);
      signedOut.current=true;
      flushLocalRecovery('auth-session');
      await logoutCurrentUser();
      epoch.current++;inFlight.current=null;
      const prev=authRef.current;
      if(prev)publish({...prev,authenticated:false,user:null});
    }catch{signedOut.current=false;setRecovery('connection');setRetry(n=>n+1);}
  }
  useEffect(()=>{
    mounted.current=true;void refreshAuth();
    return()=>{mounted.current=false;};
  },[refreshAuth]);
  useEffect(()=>{
    if(!retry)return;
    const delay=recovery==='session'?1500:Math.min(30000,retry*5000);
    const timer=window.setTimeout(()=>{if(document.visibilityState!=='hidden')void refreshAuth();},delay);
    const visible=()=>{if(document.visibilityState!=='hidden')void refreshAuth();};
    document.addEventListener('visibilitychange',visible);
    return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  },[retry,recovery,refreshAuth]);
  useEffect(()=>{
    let timer:number|undefined;
    const recheck=()=>{
      if(signedOut.current||!knownSession.current||inFlight.current||timer!==undefined)return;
      // Coalesce a burst of startup/rollout 401s. Never replay mutations.
      setRecovery('session');
      const delay=Math.max(0,2000-(Date.now()-lastCheck.current));
      timer=window.setTimeout(()=>{timer=undefined;if(!signedOut.current)void refreshAuth();},delay);
    };
    window.addEventListener(AUTH_RECHECK_EVENT,recheck);
    return()=>{window.removeEventListener(AUTH_RECHECK_EVENT,recheck);if(timer!==undefined)window.clearTimeout(timer);};
  },[refreshAuth]);
  if(retry&&!auth?.authenticated){
    return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>{recovery==='session'?'Проверяем сохранённую сессию…':'Восстанавливаем соединение…'}</span><button type="button" onClick={()=>void refreshAuth()}>Повторить проверку</button></div></main>;
  }
  if(loading)return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>Проверяем сессию…</span></div></main>;
  if(auth?.authenticated&&auth.user&&auth.access_allowed===false){
    return <main className="auth-shell"><section className="auth-panel"><div><strong>CubixRecipes</strong><p>Доступ закрыт: ваш аккаунт не добавлен в whitelist.</p></div><div className="inline-hint inline-hint-warning">{auth.user.email}</div><button type="button" onClick={()=>void handleLogout()}>Выйти</button></section></main>;
  }
  if(auth?.authenticated&&auth.user){
    return <>{children(auth.user,handleLogout)}{recovery&&<div className="inline-status inline-status-warning" role="status" style={{position:'fixed',top:8,left:'50%',transform:'translateX(-50%)',zIndex:99999,maxWidth:'min(94vw,640px)',padding:10,borderRadius:8,background:'var(--panel,#182236)',color:'var(--text,#eee)'}}>
      {recovery==='session'?'Проверяем сессию после обновления…':'Связь с сервером временно недоступна. Локальная работа сохранена.'} <button type="button" className="ghost-button" onClick={()=>void refreshAuth()}>Повторить проверку</button>
    </div>}</>;
  }
  const signIn=(choose=false)=>{rememberBestiaryRouteForLogin();window.location.href=getGoogleLoginUrl(choose);};
  const trialLink=firstPartyAppLink();
  const bookRoute=readBestiaryRoute(window.location.search);
  const trialQuery=bookRoute?.kind==='valid' ? bestiaryPath(bookRoute.server, bookRoute.draftId, bookRoute.edit).split('?')[1] : '';
  return <main className="auth-shell"><section className="auth-panel"><div><strong>CubixRecipes</strong><p>Для доступа к облаку нужна действующая сессия Google.</p></div><button type="button" onClick={()=>signIn()}>Войти с Google</button><button type="button" className="ghost-button" onClick={()=>signIn(true)}>Выбрать другой аккаунт</button>
    {trialLink && <div><p>Если браузер сбрасывает вход между обновлениями, попробуйте приложение на домене сервера. Облачные черновики сохраняются; несохранённые локальные данные остаются на прежнем сайте.</p><a className="ghost-button" href={trialLink+(trialQuery?'?'+trialQuery:'')} target="_blank" rel="noopener noreferrer">Открыть стабильную сессию ↗</a></div>}
  </section></main>;
}
