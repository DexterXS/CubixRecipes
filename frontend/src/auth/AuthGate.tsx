import {IdentityGate} from './IdentityGate';
import {TelegramEnrollment,TelegramRegistrationIntro,TelegramReturn} from './TelegramRegistration';
import {restoreTelegramRegistration,rememberTelegramRegistration,finishTelegramRegistration} from './telegramRegistrationRoute';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentUser, getGoogleLoginUrl, logoutCurrentUser } from '../services/api';
import { AUTH_RECHECK_EVENT } from '../services/api/client';
import { rememberBestiaryRouteForLogin } from '../features/bestiary/routes';
import { usesFrontendProxy } from '../config/runtime';
import { flushLocalRecovery } from '../app/recovery';
import { AuthMeResponse, AuthUser } from '../types';
import { selectedGrantFingerprint } from './serverAccess';

const AUTH_SESSION_CACHE_KEY = 'cubixrecipes:auth-session-v1';
export type VerifySession = () => Promise<AuthMeResponse|null>;
interface AuthGateProps { children: (user: AuthUser, onLogout: () => Promise<void>, verifySession:VerifySession) => JSX.Element; }
function readCachedAuth(): AuthMeResponse | null {
  try {
    const parsed=JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_CACHE_KEY)??'null') as AuthMeResponse|null;
    if(!parsed?.authenticated||!parsed.user?.email||!parsed.user.role)return null;
    return parsed;
  }catch{return null;}
}
function persistAuth(auth:AuthMeResponse):void {
  try {
    if(auth.authenticated&&auth.user){
      // Only a prior-session indication is cached, never per-server privileges.
      const {server_access: _serverAccess,...user}=auth.user;
      window.sessionStorage.setItem(AUTH_SESSION_CACHE_KEY,JSON.stringify({...auth,user}));
    }
    else window.sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
  }catch{/* Cache is never a credential or substitute for API authorization. */}
}
export function AuthGate({children}:AuthGateProps) {
  // The cache signals that a denial may be surprising; it does not identify
  // the user for a private workspace. Verify the real cookie on every reload.
  const [registration,setRegistration]=useState(restoreTelegramRegistration);
  const [auth,setAuth]=useState<AuthMeResponse|null>(null);
  const authRef=useRef(auth);
  const knownSession=useRef(Boolean(readCachedAuth()));
  const knownDurableSession=useRef(readCachedAuth()?.session_status==='active');
  const [loading,setLoading]=useState(auth===null);
  const [retry,setRetry]=useState(0);
  const [recovery,setRecovery]=useState<'connection'|'session'|null>(null);
  const denialProbe=useRef(0);
  const mounted=useRef(false);
  const epoch=useRef(0);
  const inFlight=useRef<Promise<AuthMeResponse|null>|null>(null);
  const lastCheck=useRef(0);
  const signedOut=useRef(false);
  const publish=useCallback((next:AuthMeResponse)=>{
    const previous=authRef.current?.user;
    // Flush locally before revocation, sign-out or switching accounts/roles.
    if(previous&&(!next.authenticated||!next.user||next.access_allowed===false||
      previous.id!==next.user.id||previous.email!==next.user.email||previous.role!==next.user.role||
      previous.is_root_admin!==next.user.is_root_admin||selectedGrantFingerprint(previous,window.localStorage.getItem('active_server_id'))!==selectedGrantFingerprint(next.user,window.localStorage.getItem('active_server_id'))))flushLocalRecovery('auth-session');
    authRef.current=next;
    knownSession.current=Boolean(next.authenticated&&next.user);
    knownDurableSession.current=knownSession.current&&next.session_status==='active';
    signedOut.current=!knownSession.current;
    setAuth(next);
    persistAuth(next);
  },[]);
  const refreshAuth=useCallback(()=>{
    if(signedOut.current)return Promise.resolve(null);
    if(inFlight.current)return inFlight.current;
    const generation=epoch.current;
    lastCheck.current=Date.now();
    const task=(async():Promise<AuthMeResponse|null>=>{
      try{
        const next=await getCurrentUser();
        if(!mounted.current||generation!==epoch.current)return null;
        // A deployment may temporarily have no database connection or auth
        // configuration. This is not a verified logout; never clear recovery.
        if(next.auth_retryable||!next.auth_configured){
          denialProbe.current=0;setRecovery('connection');setRetry(n=>n+1);return null;
        }
        // Confirm a surprising loss of a previously working session once. A
        // second definitive denial is real, not something a cached user can override.
        const denied=!next.authenticated||!next.user;
        // During a rolling deploy an older worker may not recognize the new
        // opaque cookie or know how to report its status. Retry only when a
        // durable session was verified previously and the response has the
        // old schema. New definitive revoked/expired/missing results still win.
        const limit=knownDurableSession.current&&!next.session_status?5:1;
        if(denied&&knownSession.current&&denialProbe.current<limit){
          denialProbe.current++;setRecovery('session');setRetry(n=>n+1);return null;
        }
        denialProbe.current=0;setRetry(0);setRecovery(null);publish(next);return next;
      }catch{
        if(mounted.current&&generation===epoch.current){denialProbe.current=0;setRecovery('connection');setRetry(n=>n+1);}
        return null;
      }finally{
        if(mounted.current&&generation===epoch.current)setLoading(false);
      }
    })();
    inFlight.current=task;
    void task.finally(()=>{if(inFlight.current===task)inFlight.current=null;});
    return task;
  },[publish]);
  const verifyForServer=useCallback(async():Promise<AuthMeResponse|null>=>{
    // A mobile transition must not reuse a session probe that began before the
    // user chose the destination. Wait for it, then fetch a new no-store map.
    if(inFlight.current)await inFlight.current;
    return refreshAuth();
  },[refreshAuth]);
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
    const delay=recovery==='session'?(denialProbe.current>1?Math.min(10000,1500*2**(denialProbe.current-1)):1500):Math.min(30000,retry*5000);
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
  useEffect(()=>{const check=()=>{if(document.visibilityState==='visible'&&knownSession.current)void refreshAuth();};const t=window.setInterval(check,60000);document.addEventListener('visibilitychange',check);return()=>{window.clearInterval(t);document.removeEventListener('visibilitychange',check);};},[refreshAuth]);
  if(retry&&!auth?.authenticated){
    return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>{recovery==='session'?'Проверяем сохранённую сессию…':'Восстанавливаем соединение…'}</span><button type="button" onClick={()=>void refreshAuth()}>Повторить проверку</button></div></main>;
  }
  if(loading)return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>Проверяем сессию…</span></div></main>;
  if(auth?.authenticated&&auth.user&&auth.access_allowed===false&&(auth.admission_mode==='google_sheet'||['not_in_personnel_sheet','personnel_sheet_unavailable'].includes(auth.access_denied_reason||''))){
    const unavailable=auth.access_denied_reason==='personnel_sheet_unavailable';
    return <main className="auth-shell"><section className="auth-panel telegram-registration-panel"><strong>CubixRecipes</strong><h2 role="alert">{unavailable?'Не удалось проверить доступ к таблице персонала':'У вас нет доступа к таблице персонала'}</h2><p>{unavailable?'Список доступа временно недоступен. Попробуйте позже или обратитесь к владельцу.':'Войдите с Google-аккаунтом, которому предоставлен доступ к таблице персонала, или обратитесь к владельцу.'}</p><small>{auth.user.email}</small><button type="button" onClick={()=>void refreshAuth()}>Проверить доступ</button><button type="button" className="ghost-button" onClick={()=>void handleLogout()}>Сменить Google-аккаунт</button>{registration&&<TelegramReturn username={auth.telegram_bot_username}/>}</section></main>;
  }
  if(registration&&auth?.authenticated&&auth.user)return <TelegramEnrollment key={auth.user.id} user={auth.user} botUsername={auth.telegram_bot_username} accessAllowed={auth.access_allowed!==false} refresh={async()=>{await refreshAuth();}} logout={handleLogout} exit={()=>{finishTelegramRegistration();setRegistration(false);}}/>;
  if(auth?.authenticated&&auth.user&&!auth.user.is_root_admin&&auth.user.identity&&['pending','rejected'].includes(auth.user.identity.status))return <IdentityGate user={auth.user} refresh={async()=>{await refreshAuth();}} logout={handleLogout}/>;
  if(auth?.authenticated&&auth.user&&auth.access_allowed===false){
    return <main className="auth-shell"><section className="auth-panel"><div><strong>CubixRecipes</strong><p>Доступ закрыт: ваш аккаунт не добавлен в whitelist.</p></div><div className="inline-hint inline-hint-warning">{auth.user.email}</div><button type="button" onClick={()=>void handleLogout()}>Выйти</button></section></main>;
  }
  if(auth?.authenticated&&auth.user){
    return <>{children(auth.user,handleLogout,verifyForServer)}{recovery&&<div className="inline-status inline-status-warning" role="status" style={{position:'fixed',top:8,left:'50%',transform:'translateX(-50%)',zIndex:99999,maxWidth:'min(94vw,640px)',padding:10,borderRadius:8,background:'var(--panel,#182236)',color:'var(--text,#eee)'}}>
      {recovery==='session'?'Проверяем сессию после обновления…':'Связь с сервером временно недоступна. Локальная работа сохранена.'} <button type="button" className="ghost-button" onClick={()=>void refreshAuth()}>Повторить проверку</button>
    </div>}</>;
  }
  const signIn=(choose=false)=>{rememberBestiaryRouteForLogin();rememberTelegramRegistration(registration);window.location.href=getGoogleLoginUrl(choose);};
  const sessionMessage=auth?.session_status==='expired_session'?'Срок предыдущей сессии истёк.':auth?.session_status==='invalid_legacy_session'?'Предыдущая cookie больше не подтверждается сервером.':auth?.session_status==='invalid_session'?'Предыдущая сессия завершена или недействительна.':auth?.session_status==='missing_identity'?'Аккаунт предыдущей сессии больше не доступен.':null;
  return <main className="auth-shell"><section className="auth-panel"><div><strong>CubixRecipes</strong>{registration?<TelegramRegistrationIntro/>:<p>Для доступа к облаку нужна действующая сессия Google.</p>}{sessionMessage&&<p>{sessionMessage}</p>}</div><button type="button" onClick={()=>signIn()}>Войти с Google</button><button type="button" className="ghost-button" onClick={()=>signIn(true)}>Выбрать другой аккаунт</button>
    {registration&&<><TelegramReturn username={auth?.telegram_bot_username}/><button type="button" className="ghost-button" onClick={()=>{finishTelegramRegistration();setRegistration(false);}}>Отменить регистрацию Telegram</button></>}
    {usesFrontendProxy() && <p>Обычный вход сначала проверит, сохранилась ли ваша прежняя сессия. Если она ещё действительна, повторный вход в Google не потребуется.</p>}
  </section></main>;
}
