import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import App from '../pages/App';
import {ServerSelect} from './ServerSelect';
import {ItemDatabasePage} from '../features/item-database/ItemDatabasePage';
import {useSpecialWorkspace} from '../app/specialWorkspace';
import {readBestiaryRoute} from '../features/bestiary/routes';
import {flushLocalRecovery} from '../app/recovery';
import {can} from './permissions';
import {Nei3DSourceProvider} from '../services/atlas/Nei3DSourceProvider';
import {setScopedRequestServer} from '../services/api/client';
import type {AuthUser} from '../types';
import type {VerifySession} from './AuthGate';
import {hasScopedAccess,projectServerUser,selectedGrantFingerprint} from './serverAccess';

interface ServerGateProps {
  authUser:AuthUser;
  onLogout:()=>Promise<void>;
  verifySession:VerifySession;
}
type ConfirmedSelection={server:string;account:AuthUser};

/** AuthGate verifies the account and supplies the live per-server access map. */
export function ServerGate({authUser,onLogout,verifySession}:ServerGateProps){
  const [selectedServer,setSelectedServer]=useState<string|null>(()=>window.localStorage.getItem('active_server_id'));
  const [checking,setChecking]=useState(false);
  const [confirmed,setConfirmed]=useState<ConfirmedSelection|null>(null);
  const [message,setMessage]=useState('');
  const transition=useRef(0);
  const mounted=useRef(true);
  const specialWorkspace=useSpecialWorkspace();
  const effective=useMemo(()=>selectedServer?projectServerUser(authUser,selectedServer):null,[authUser,selectedServer]);
  const itemDatabaseOpen=!!selectedServer&&!!effective&&specialWorkspace==='itemdb'&&can(effective,'tab:itemdb');

  useLayoutEffect(()=>{
    setScopedRequestServer(true,effective?selectedServer:null);
    return ()=>setScopedRequestServer(true,null);
  },[authUser.access_mode,authUser.is_root_admin,effective===null,selectedServer]);
  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;transition.current++;};
  },[]);
  useEffect(()=>{
    document.body.classList.toggle('itemdb-integrated',itemDatabaseOpen);
    return()=>{document.body.classList.remove('itemdb-integrated');};
  },[itemDatabaseOpen]);

  const reset=()=>{
    setScopedRequestServer(true,null);
    transition.current++;
    flushLocalRecovery('auth-session');
    window.localStorage.removeItem('active_server_id');
    setConfirmed(null);setChecking(false);setSelectedServer(null);
  };
  useEffect(()=>{
    // An unknown/deleted/revoked server is never rendered, even during the
    // frame before this effect returns to the selector.
    if(selectedServer&&!effective){
      reset();setMessage('Доступ к выбранному серверу не подтверждён. Выберите другой сервер.');
    }
  },[selectedServer,effective===null]);
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{
      if(event.key!=='active_server_id'||event.newValue===selectedServer)return;
      // Do not follow another tab's choice using this tab's stale permissions.
      setScopedRequestServer(true,null);
      transition.current++;flushLocalRecovery('auth-session');
      setConfirmed(null);setChecking(false);setSelectedServer(null);
      setMessage('Сервер изменился в другой вкладке. Выберите сервер заново.');
    };
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[selectedServer,authUser.access_mode,authUser.is_root_admin]);

  const choose=(server:string)=>{
    setScopedRequestServer(true,server);
    window.localStorage.setItem('active_server_id',server);
    setSelectedServer(server);setConfirmed(null);setChecking(false);setMessage('');
  };
  useEffect(()=>{
    if(!confirmed)return;
    // The verified snapshot has been published by AuthGate. Wait for that
    // account to be rendered in this tree before allowing the new workspace.
    if(authUser!==confirmed.account){
      const sameAccount=authUser.id===confirmed.account.id&&authUser.email===confirmed.account.email;
      // A newer identical grant is safe; a concurrent differing grant is not.
      // Wait for the published snapshot, but do not hang forever if another
      // account/session superseded it before React committed the state update.
      if(!sameAccount||selectedGrantFingerprint(authUser,confirmed.server)!==selectedGrantFingerprint(confirmed.account,confirmed.server)){
        const timer=window.setTimeout(()=>{setConfirmed(null);setChecking(false);setMessage('Права изменились во время проверки. Выберите сервер заново.');},1500);
        return()=>window.clearTimeout(timer);
      }
    }
    if(!projectServerUser(authUser,confirmed.server)){
      setConfirmed(null);setChecking(false);setMessage('Доступ к этому серверу не подтверждён.');
      return;
    }
    choose(confirmed.server);
  },[authUser,confirmed]);

  async function handleSelectServer(server:string){
    setMessage('');
    if(!hasScopedAccess(authUser)){choose(server);return;}
    const generation=++transition.current;
    setChecking(true);setConfirmed(null);
    let fresh;
    try{fresh=await verifySession();}catch{fresh=null;}
    if(!mounted.current||generation!==transition.current)return;
    if(!fresh?.authenticated||!fresh.user||fresh.access_allowed===false||
        fresh.user.id!==authUser.id||fresh.user.email!==authUser.email||
        !projectServerUser(fresh.user,server)){
      setChecking(false);setMessage('Не удалось подтвердить доступ к этому серверу. Попробуйте снова.');
      return;
    }
    // Never use the previous server's grants in the small gap between refresh
    // and React updating the parent. Only the freshly published user can commit.
    setConfirmed({server,account:fresh.user});
  }

  if(checking)return <main className="auth-shell"><section className="auth-panel"><strong>CubixRecipes</strong><span role="status">Проверяем права для выбранного сервера…</span><button type="button" className="ghost-button" onClick={()=>{reset();setMessage('');}}>Отмена</button></section></main>;
  if(!selectedServer||!effective){
    const requested=readBestiaryRoute(window.location.search);
    return <><ServerSelect authUser={authUser} onSelect={server=>void handleSelectServer(server)} requestedServerId={requested?.kind==='valid'?requested.server:undefined}/>
      {message&&<div className="inline-status inline-status-warning" role="status">{message}</div>}
    </>;
  }
  // A verified, known server can still be unresolved or have no visible
  // tabs. Avoid bootstrapping unrelated requests with no workspace grants.
  if(hasScopedAccess(effective)&&!effective.permissions?.some(p=>p.startsWith('tab:'))){
    return <main className="auth-shell"><section className="auth-panel">
      <strong>CubixRecipes</strong><p role="status">Для выбранного сервера пока нет доступных разделов.</p>
      <div className="inline-hint">Обратитесь к администратору для проверки назначенных прав.</div>
      <button type="button" onClick={()=>{reset();setMessage('');}}>Сменить сервер</button>
      <button type="button" className="ghost-button" onClick={()=>void onLogout()}>Выйти</button>
    </section></main>;
  }
  const scopedKey=JSON.stringify([effective.id,effective.email,effective.role,effective.is_root_admin,effective.permissions,selectedServer]);
  const canTest3D=!!effective.is_root_admin||(['admin','senior_admin','deputy_manager','manager'].includes(effective.role)&&can(effective,'mod-icons:manage'));
  return <Nei3DSourceProvider key={scopedKey} serverId={selectedServer} enabled={canTest3D} canPublish={!!effective.is_root_admin}>
    <App key={scopedKey}
      authUser={effective} onLogout={onLogout} onResetServer={()=>{reset();setMessage('');}} activeServerId={selectedServer}/>
    {itemDatabaseOpen&&<div className="item-db-embedded"><ItemDatabasePage activeServerId={selectedServer} canEdit={can(effective,'resources:edit')} canManagePrices={can(effective,'prices:manage')} canUseArchive={!hasScopedAccess(effective)||can(effective,'archive:intelligence:read')}/></div>}
  </Nei3DSourceProvider>;
}
