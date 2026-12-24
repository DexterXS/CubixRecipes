import { act, render, screen, waitFor, cleanup, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import { AuthGate } from './AuthGate';
import { AUTH_RECHECK_EVENT } from '../services/api/client';
import { getCurrentUser } from '../services/api';

vi.mock('../services/api', () => ({
  getCurrentUser: vi.fn(),
  getGoogleLoginUrl: vi.fn(() => '/api/auth/google/start'),
  logoutCurrentUser: vi.fn()
}));

const authenticatedResponse = {
  authenticated: true,
  auth_configured: true,
  root_admin_email: 'root@example.com',
  access_allowed: true,
  user: {
    id: 1,
    email: 'user@example.com',
    name: 'User',
    avatar_url: null,
    role: 'admin' as const,
    is_root_admin: true
  }
};

beforeEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.clearAllMocks();
});

test('reload confirms an existing signed session without forcing Google login', async () => {
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1', JSON.stringify(authenticatedResponse));
  let resolveAuth!: (value: typeof authenticatedResponse) => void;
  vi.mocked(getCurrentUser).mockReturnValue(new Promise((resolve) => {
    resolveAuth = resolve;
  }));

  render(
    <AuthGate>
      {(user) => <div>workspace:{user.email}</div>}
    </AuthGate>
  );

  expect(screen.queryByText('workspace:user@example.com')).toBeNull();
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
  resolveAuth(authenticatedResponse);
  await waitFor(() => expect(screen.getByText('workspace:user@example.com')).toBeTruthy());
  expect(getCurrentUser).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
});

test('recovers after a cold start without exposing database errors', async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(getCurrentUser).mockResolvedValueOnce({
      ...authenticatedResponse, authenticated: false, user: null, auth_configured: false,
      auth_retryable: true, configuration_error: 'private-host'
    }).mockResolvedValueOnce(authenticatedResponse);
    const view = render(<AuthGate>{(user) => <div>{user.email}</div>}</AuthGate>);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByText('Восстанавливаем соединение…')).toBeTruthy();
    expect(screen.queryByText(/private-host/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('user@example.com')).toBeTruthy();
    view.unmount();
  } finally {
    vi.useRealTimers();
  }
});


test('direct Bestiary book link does not mount a cached account before fresh authentication',async()=>{
  window.history.replaceState(null,'','/?workspace=bestiary&server=hitech&draft='+'a'.repeat(32)+'&mode=edit');
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1',JSON.stringify(authenticatedResponse));
  let resolve!: (value:typeof authenticatedResponse)=>void;
  vi.mocked(getCurrentUser).mockReturnValue(new Promise(res=>{resolve=res}));
  const view=render(<AuthGate>{user=><div>workspace:{user.email}</div>}</AuthGate>);
  try{
    expect(within(view.container).queryByText('workspace:user@example.com')).toBeNull();
    await act(async()=>resolve({...authenticatedResponse,user:{...authenticatedResponse.user,email:'fresh@example.com'}}));
    expect(within(view.container).getByText('workspace:fresh@example.com')).toBeTruthy();
    expect(within(view.container).queryByText('workspace:user@example.com')).toBeNull();
  }finally{view.unmount();window.history.replaceState(null,'','/')}
});

const denied={...authenticatedResponse,authenticated:false,user:null,access_allowed:false};

test('transient missing auth response after deployment rechecks server before showing Google login', async()=>{
 vi.useFakeTimers();
 try{
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1',JSON.stringify(authenticatedResponse));
  vi.mocked(getCurrentUser).mockResolvedValueOnce(denied).mockResolvedValueOnce(authenticatedResponse);
  const view=render(<AuthGate>{user=><div>workspace:{user.email}</div>}</AuthGate>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByText('Проверяем сохранённую сессию…')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);});
  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
  view.unmount();
 }finally{vi.useRealTimers();}
});

test('confirmed missing or expired session still requires explicit Google login, and clears cached identity', async()=>{
 vi.useFakeTimers();
 try{
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1',JSON.stringify(authenticatedResponse));
  vi.mocked(getCurrentUser).mockResolvedValue(denied);
  const view=render(<AuthGate>{user=><div>workspace:{user.email}</div>}</AuthGate>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);});
  expect(screen.getByRole('button',{name:'Войти с Google'})).toBeTruthy();
  expect(screen.queryByText('workspace:user@example.com')).toBeNull();
  expect(window.sessionStorage.getItem('cubixrecipes:auth-session-v1')).toBeNull();
  expect(getCurrentUser).toHaveBeenCalledTimes(2);
  view.unmount();
 }finally{vi.useRealTimers();}
});

test('a configured or network outage does not trigger Google sign-in while session recovery is pending',async()=>{
 vi.useFakeTimers();
 try{
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1',JSON.stringify(authenticatedResponse));
  vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({...denied,auth_configured:false}).mockResolvedValueOnce(authenticatedResponse);
  const view=render(<AuthGate>{user=><div>{user.email}</div>}</AuthGate>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByText('Восстанавливаем соединение…')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);});
  expect(screen.getByText('Восстанавливаем соединение…')).toBeTruthy();
  await act(async()=>{await vi.advanceTimersByTimeAsync(10000);});
  expect(screen.getByText('user@example.com')).toBeTruthy();
  view.unmount();
 }finally{vi.useRealTimers();}
});

test('a burst of protected API 401s rechecks active session without resetting the editor; actual revocation is respected',async()=>{
 vi.useFakeTimers();
 try{
  vi.mocked(getCurrentUser).mockResolvedValueOnce(authenticatedResponse).mockResolvedValueOnce(denied).mockResolvedValueOnce(authenticatedResponse).mockResolvedValueOnce({...authenticatedResponse,access_allowed:false});
  const view=render(<AuthGate>{user=><div>workspace:{user.email}</div>}</AuthGate>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  act(()=>{for(let i=0;i<10;i++)window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));});
  await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
  expect(getCurrentUser).toHaveBeenCalledTimes(2);
  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);});
  expect(getCurrentUser).toHaveBeenCalledTimes(3);
  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  act(()=>window.dispatchEvent(new Event(AUTH_RECHECK_EVENT)));
  await act(async()=>{await vi.advanceTimersByTimeAsync(2000);});
  expect(screen.getByText(/Доступ закрыт/)).toBeTruthy();
  expect(screen.queryByText('workspace:user@example.com')).toBeNull();
  view.unmount();
 }finally{vi.useRealTimers();}
});

test('previous durable session tolerates an older rollout worker without forcing Google login', async()=>{
 vi.useFakeTimers();
 try{
  const durable={...authenticatedResponse,session_status:'active' as const};
  window.sessionStorage.setItem('cubixrecipes:auth-session-v1',JSON.stringify(durable));
  vi.mocked(getCurrentUser).mockResolvedValueOnce(denied).mockResolvedValueOnce(denied).mockResolvedValueOnce(denied).mockResolvedValueOnce(durable);
  const view=render(<AuthGate>{user=><div>workspace:{user.email}</div>}</AuthGate>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  for(const ms of [1500,3000,6000]){
   expect(screen.queryByRole('button',{name:'Войти с Google'})).toBeNull();
   await act(async()=>{await vi.advanceTimersByTimeAsync(ms);});
  }
  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  expect(getCurrentUser).toHaveBeenCalledTimes(4);
  view.unmount();
 }finally{vi.useRealTimers();}
});
