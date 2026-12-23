import { act, render, screen, waitFor, cleanup, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import { AuthGate } from './AuthGate';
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

test('renders the cached session while auth refresh is pending', async () => {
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

  expect(screen.getByText('workspace:user@example.com')).toBeTruthy();
  expect(screen.queryByText('Checking account...')).toBeNull();

  resolveAuth(authenticatedResponse);
  await waitFor(() => expect(getCurrentUser).toHaveBeenCalledTimes(1));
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
