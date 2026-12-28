import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import type {AuthMeResponse,AuthUser,ServerAccessGrant,UserRole} from '../types';
import {AuthGate} from './AuthGate';
import {ServerGate} from './ServerGate';
import {getCurrentUser,listServers} from '../services/api';
import {AUTH_RECHECK_EVENT} from '../services/api/client';
import {RECOVERY_FLUSH_EVENT} from '../app/recovery';
import {projectServerUser} from './serverAccess';

const {records}=vi.hoisted(()=>({records:[] as {server:string;user:AuthUser;header:string|null}[]}));
vi.mock('../services/api',()=>({
  getCurrentUser:vi.fn(),listServers:vi.fn(),createServer:vi.fn(),renameServer:vi.fn(),deleteServer:vi.fn(),
  getGoogleLoginUrl:vi.fn(()=>'/api/auth/google/start'),logoutCurrentUser:vi.fn()
}));
vi.mock('../pages/App',async()=>{
  const {MobileAppMenu}=await import('../features/mobile-shell/MobileAppMenu');
  const {can}=await import('./permissions');
  return {default:({authUser,activeServerId,onResetServer,onLogout}:{authUser:AuthUser;activeServerId:string;onResetServer:()=>void;onLogout:()=>Promise<void>})=>{
    records.push({server:activeServerId,user:authUser,header:window.localStorage.getItem('active_server_id')});
    return <><main data-testid="workspace">{activeServerId}:{authUser.role}
      {can(authUser,'tab:technical')&&<p>Admin tools</p>}
      {can(authUser,'nicks:export')&&<p>Nick export</p>}
    </main><MobileAppMenu appName="CubixRecipes" userEmail={authUser.email} userRole={authUser.role} serverName={activeServerId}
      tabs={[{id:'editor',label:'Крафты'}]} activeTab="editor" onSelectTab={()=>{}} onResetServer={onResetServer} language="ru" canManageSettings={false} canOpenSettings={false}
      onLanguageChange={()=>{}} onOpenSettings={()=>{}} onLogout={onLogout}/></>;
  }};
});
vi.mock('../features/item-database/ItemDatabasePage',()=>({ItemDatabasePage:()=> <p>Item database</p>}));
const player:ServerAccessGrant={role:'default',permissions:['view','tab:editor'],status:'manual'};
const admin:ServerAccessGrant={role:'admin',permissions:['view','tab:technical','tab:nicks','nicks:export','tab:itemdb'],status:'manual'};
const user=(map:Record<string,ServerAccessGrant>,role:UserRole='admin'):AuthUser=>({
  id:9,email:'staff@example.org',role,is_root_admin:false,permissions:['tab:technical','nicks:export','tab:itemdb'],access_mode:'manual',server_access:map
});
const auth=(u:AuthUser):AuthMeResponse=>({authenticated:true,auth_configured:true,root_admin_email:'root@example.org',access_allowed:true,user:u});
const entry=()=>render(<AuthGate>{(u,l,v)=><ServerGate authUser={u} onLogout={l} verifySession={v}/>}</AuthGate>);
beforeEach(()=>{
  cleanup();records.length=0;window.localStorage.clear();window.sessionStorage.clear();
  window.history.replaceState({},'','/');vi.clearAllMocks();vi.mocked(listServers).mockResolvedValue({servers:[{id:'hitech',name:'HiTech'},{id:'mobile',name:'HiTech Mobile'},{id:'unknown',name:'Unknown'}]});
});
afterEach(()=>{cleanup();vi.useRealTimers();});
const clickMobileReset=()=>{fireEvent.click(screen.getByLabelText('mobile-app-menu'));fireEvent.click(within(screen.getByLabelText('mobile-app-navigation')).getByRole('button',{name:'Сменить сервер'}));};

it('initial verified selected server uses its own role and no unscoped fallback or grant union',async()=>{
  window.localStorage.setItem('active_server_id','mobile');
  vi.mocked(getCurrentUser).mockResolvedValue(auth(user({hitech:admin,mobile:player})));
  entry();expect((await screen.findByTestId('workspace')).textContent).toContain('mobile:default');
  expect(screen.queryByText('Admin tools')).toBeNull();expect(screen.queryByText('Nick export')).toBeNull();
  expect(records.every(r=>r.server==='mobile'&&r.user.access_server==='mobile'&&!r.user.server_access&&!r.user.permissions?.includes('nicks:export'))).toBe(true);
  expect(window.sessionStorage.getItem('cubixrecipes:auth-session-v1')).not.toContain('server_access');
});

it('real mobile server selection unmounts old permissions, flushes, and waits for a new verified map before mounting',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  let verify!:(v:AuthMeResponse)=>void;
  vi.mocked(getCurrentUser).mockResolvedValueOnce(auth(user({hitech:admin,mobile:admin}))).mockImplementationOnce(()=>new Promise(res=>{verify=res}));
  const flush=vi.fn();window.addEventListener(RECOVERY_FLUSH_EVENT,flush);
  try{
    entry();expect(await screen.findByText('Admin tools')).toBeTruthy();
    clickMobileReset();expect(flush).toHaveBeenCalled();expect(screen.queryByTestId('workspace')).toBeNull();
    fireEvent.click(await screen.findByRole('heading',{name:'HiTech Mobile'}));
    expect(screen.getByText('Проверяем права для выбранного сервера…')).toBeTruthy();expect(screen.queryByText('Admin tools')).toBeNull();
    expect(window.localStorage.getItem('active_server_id')).toBeNull();
    await waitFor(()=>expect(getCurrentUser).toHaveBeenCalledTimes(2));
    await act(async()=>verify(auth(user({hitech:admin,mobile:player}))));
    expect((await screen.findByTestId('workspace')).textContent).toContain('mobile:default');
    expect(screen.queryByText('Admin tools')).toBeNull();expect(screen.queryByText('Nick export')).toBeNull();
    expect(records.filter(r=>r.server==='mobile').every(r=>r.header==='mobile'&&r.user.role==='default')).toBe(true);
  }finally{window.removeEventListener(RECOVERY_FLUSH_EVENT,flush);}
});

it('unknown saved server or missing scoped map never mounts an app, including direct item-db URL',async()=>{
  window.localStorage.setItem('active_server_id','deleted');
  window.history.replaceState({},'','/?workspace=itemdb');
  vi.mocked(getCurrentUser).mockResolvedValueOnce(auth(user({hitech:admin}))).mockResolvedValueOnce(auth({...user({}),server_access:undefined}));
  entry();
  await screen.findByText(/Доступ к выбранному серверу не подтверждён/);
  expect(window.localStorage.getItem('active_server_id')).toBeNull();
  expect(screen.queryByText('Item database')).toBeNull();expect(records).toHaveLength(0);
  fireEvent.click(await screen.findByRole('heading',{name:'Unknown'}));
  expect(await screen.findByText(/Не удалось подтвердить доступ/)).toBeTruthy();
  expect(screen.queryByTestId('workspace')).toBeNull();expect(records).toHaveLength(0);
});

it('live auth recheck revokes a selected server permission and never inherits rights from another server',async()=>{
  window.localStorage.setItem('active_server_id','mobile');
  vi.mocked(getCurrentUser).mockResolvedValueOnce(auth(user({hitech:admin,mobile:admin}))).mockResolvedValueOnce(auth(user({hitech:admin,mobile:{...player,status:'unresolved'}})));
  const flush=vi.fn();window.addEventListener(RECOVERY_FLUSH_EVENT,flush);
  vi.useFakeTimers();
  try{
    entry();await act(async()=>{await vi.advanceTimersByTimeAsync(0);});expect(screen.getByText('Admin tools')).toBeTruthy();
    act(()=>window.dispatchEvent(new Event(AUTH_RECHECK_EVENT)));
    await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
    expect(screen.getByText('Для выбранного сервера пока нет доступных разделов.')).toBeTruthy();
    expect(screen.queryByTestId('workspace')).toBeNull();expect(screen.queryByText('Admin tools')).toBeNull();expect(screen.queryByText('Nick export')).toBeNull();
    expect(flush).toHaveBeenCalled();
  }finally{window.removeEventListener(RECOVERY_FLUSH_EVENT,flush);}
});

it('legacy root/account behavior stays unscoped and malformed/non-grant states fail closed',async()=>{
  const legacy:AuthUser={id:1,email:'legacy@example.org',role:'admin',is_root_admin:false,permissions:['tab:technical']};
  expect(projectServerUser(legacy,'something')).toBe(legacy);
  const nullMode={...legacy,access_mode:null};expect(projectServerUser(nullMode,'something')).toBe(nullMode);
  const owner={...user({}),is_root_admin:true};expect(projectServerUser(owner,'anything')).toBe(owner);
  expect(projectServerUser(user({other:admin}),'unknown')).toBeNull();
  expect(projectServerUser(user({mobile:{...admin,status:'conflict'}}),'mobile')?.permissions).toEqual(['view']);
  expect(projectServerUser(user({mobile:{...admin,permissions:undefined as unknown as string[]}}),'mobile')).toBeNull();
  vi.mocked(getCurrentUser).mockResolvedValue(auth(legacy));
  entry();fireEvent.click(await screen.findByRole('heading',{name:'HiTech Mobile'}));
  expect((await screen.findByTestId('workspace')).textContent).toContain('mobile:admin');
  expect(getCurrentUser).toHaveBeenCalledTimes(1);
});


it('cancelling an in-flight scoped switch cannot later resurrect its workspace',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  let verify!:(v:AuthMeResponse)=>void;
  vi.mocked(getCurrentUser).mockResolvedValueOnce(auth(user({hitech:admin,mobile:player}))).mockImplementationOnce(()=>new Promise(res=>{verify=res}));
  entry();await screen.findByTestId('workspace');clickMobileReset();
  fireEvent.click(await screen.findByRole('heading',{name:'HiTech Mobile'}));
  await screen.findByRole('button',{name:'Отмена'});
  fireEvent.click(screen.getByRole('button',{name:'Отмена'}));
  await act(async()=>verify(auth(user({hitech:admin,mobile:admin}))));
  expect(await screen.findByRole('heading',{name:'HiTech Mobile'})).toBeTruthy();
  expect(screen.queryByTestId('workspace')).toBeNull();
  expect(window.localStorage.getItem('active_server_id')).toBeNull();
});

it('fresh auth removing a previously selected server returns to selector before App can use unknown grants',async()=>{
  window.localStorage.setItem('active_server_id','mobile');
  vi.mocked(getCurrentUser).mockResolvedValueOnce(auth(user({mobile:admin,hitech:player}))).mockResolvedValueOnce(auth(user({hitech:admin})));
  vi.useFakeTimers();
  entry();await act(async()=>{await vi.advanceTimersByTimeAsync(0);});expect(screen.getByTestId('workspace')).toBeTruthy();
  act(()=>window.dispatchEvent(new Event(AUTH_RECHECK_EVENT)));
  await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
  expect(screen.queryByTestId('workspace')).toBeNull();expect(screen.getByText(/Доступ к выбранному серверу не подтверждён/)).toBeTruthy();
  expect(window.localStorage.getItem('active_server_id')).toBeNull();
});
