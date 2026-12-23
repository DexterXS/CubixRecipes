import { useEffect, useState } from 'react';
import { getCurrentUser, getGoogleLoginUrl, logoutCurrentUser } from '../services/api';
import { rememberBestiaryRouteForLogin, readBestiaryRoute } from '../features/bestiary/routes';
import { AuthMeResponse, AuthUser } from '../types';

const AUTH_SESSION_CACHE_KEY = 'cubixrecipes:auth-session-v1';

interface AuthGateProps {
  children: (user: AuthUser, onLogout: () => Promise<void>) => JSX.Element;
}

function readCachedAuth(): AuthMeResponse | null {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(AUTH_SESSION_CACHE_KEY) ?? 'null') as AuthMeResponse | null;
    if (!parsed?.authenticated || !parsed.user?.email || !parsed.user.role) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function persistAuth(auth: AuthMeResponse): void {
  try {
    if (auth.authenticated && auth.user) {
      window.sessionStorage.setItem(AUTH_SESSION_CACHE_KEY, JSON.stringify(auth));
    } else {
      window.sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
    }
  } catch {
    // Session cache is best-effort and never replaces server validation.
  }
}

export function AuthGate({ children }: AuthGateProps) {
  // A direct book link must use freshly validated identity, not a stale cached account.
  const [auth, setAuth] = useState<AuthMeResponse | null>(() => readBestiaryRoute(window.location.search)?null:readCachedAuth());
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(() => Boolean(readBestiaryRoute(window.location.search)) || readCachedAuth() === null);

  async function refreshAuth() {
    setLoading((current) => current && auth === null);

    try {
      const nextAuth = await getCurrentUser();
      if (nextAuth.auth_retryable) {
        setRetry((count) => count + 1);
        return;
      }
      setRetry(0);
      setAuth(nextAuth);
      persistAuth(nextAuth);
    } catch {
      setRetry((count) => count + 1);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await logoutCurrentUser();
    try {
      window.sessionStorage.removeItem(AUTH_SESSION_CACHE_KEY);
    } catch {
      // Ignore unavailable browser storage.
    }
    setAuth((current) => current ? { ...current, authenticated: false, user: null } : current);
  }

  useEffect(() => {
    void refreshAuth();
  }, []);

  useEffect(() => {
    if (!retry) return;
    const timer = window.setTimeout(() => void refreshAuth(), Math.min(30000, retry * 5000));
    return () => window.clearTimeout(timer);
  }, [retry]);

  if (retry && !auth?.authenticated) {
    return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>Восстанавливаем соединение…</span></div></main>;
  }

  if (loading) {
    return <main className="auth-shell"><div className="auth-panel"><strong>CubixRecipes</strong><span>Checking account...</span></div></main>;
  }

  if (auth?.authenticated && auth.user && auth.access_allowed === false) {
    return (
      <main className="auth-shell">
        <section className="auth-panel">
          <div>
            <strong>CubixRecipes</strong>
            <p>Доступ закрыт: ваш аккаунт не добавлен в whitelist.</p>
          </div>
          <div className="inline-hint inline-hint-warning">{auth.user.email}</div>
          <button type="button" onClick={() => void handleLogout()}>Выйти</button>
        </section>
      </main>
    );
  }

  if (auth?.authenticated && auth.user) {
    return children(auth.user, handleLogout);
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div>
          <strong>CubixRecipes</strong>
          <p>Google sign-in is required to use this app.</p>
        </div>
        {auth && !auth.auth_configured ? (
          <div className="inline-hint inline-hint-warning">
            Вход временно недоступен. Обратитесь к администратору.
          </div>
        ) : null}
        <button type="button" onClick={() => { rememberBestiaryRouteForLogin(); window.location.href = getGoogleLoginUrl(); }}>Sign in with Google</button>
      </section>
    </main>
  );
}
