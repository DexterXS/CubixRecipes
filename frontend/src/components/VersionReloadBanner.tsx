import { useEffect, useState } from 'react';

// Provided by Vite from the same value emitted into static version.json.
declare const __CUBIX_BUILD_ID__: string;
const compiledBuild = typeof __CUBIX_BUILD_ID__ === 'string' ? __CUBIX_BUILD_ID__ : 'dev';
const manifestPath = import.meta.env.BASE_URL + 'version.json';
const minCheckGap = 60_000;
const pollPeriod = 90_000;
const fetchTimeout = 8_000;
const validVersion = (id: unknown): id is string =>
  typeof id === 'string' && id !== 'dev' && /^[a-zA-Z0-9._-]{8,128}$/.test(id);

type Props = {
  /** Optional explicit build ID for component tests. */
  buildId?: string;
  /** Optional replacement for the real reload action. */
  onReload?: () => void;
};

export function VersionReloadBanner({ buildId = compiledBuild, onReload }: Props = {}) {
  const [reason, setReason] = useState<'version' | 'chunk' | null>(null);
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    let disposed = false;
    let found = false;
    let lastStarted: number | null = null;
    let scheduled: number | undefined;
    let timeout: number | undefined;
    let active: AbortController | null = null;

    const clearScheduled = () => {
      if (scheduled !== undefined) window.clearTimeout(scheduled);
      scheduled = undefined;
    };
    const stopRequest = () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
      timeout = undefined;
      const previous = active;
      active = null;
      previous?.abort();
    };
    const stopChecks = () => { clearScheduled(); stopRequest(); };
    const isVisible = () => document.visibilityState === 'visible';
    const announce = (nextReason: 'version' | 'chunk') => {
      if (disposed) return;
      found = true;
      stopChecks();
      setReason(previous => previous === 'chunk' ? previous : nextReason);
    };
    const schedule = (delay: number) => {
      clearScheduled();
      if (disposed || found || !validVersion(buildId) || !isVisible()) return;
      scheduled = window.setTimeout(() => { scheduled = undefined; void check(); }, delay);
    };
    async function check() {
      if (disposed || found || !isVisible() || !validVersion(buildId) || active) return;
      const remaining = lastStarted === null ? 0 : minCheckGap - (Date.now() - lastStarted);
      if (remaining > 0) { schedule(remaining); return; }
      clearScheduled();
      lastStarted = Date.now();
      const controller = new AbortController();
      active = controller;
      timeout = window.setTimeout(() => {
        if (active !== controller) return;
        stopRequest();
        schedule(pollPeriod);
      }, fetchTimeout);
      try {
        // No API client, bearer token, session cookie, or backend health poll.
        const response = await fetch(manifestPath, {
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal
        });
        if (!response.ok) return;
        const payload: unknown = await response.json();
        if (disposed || controller.signal.aborted || active !== controller || !isVisible()) return;
        const remote = (payload as { version?: unknown } | null)?.version;
        if (validVersion(remote) && remote !== buildId) announce('version');
      } catch {
        // The static site may temporarily be unavailable during deployment.
        // Never show a false update or reload from a failed request.
      } finally {
        if (active === controller) {
          stopRequest();
          schedule(pollPeriod);
        }
      }
    }
    const onVisibility = () => {
      if (!isVisible()) { stopChecks(); return; }
      void check();
    };
    const onFocus = () => { if (isVisible()) void check(); };
    const onPreloadError = () => {
      // Preserve the original thrown error for the normal error boundary.
      // The banner lives outside that boundary and offers explicit reload.
      announce('chunk');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('vite:preloadError', onPreloadError);
    // Deferring the initial check also coalesces React StrictMode's
    // synchronous setup-cleanup-setup without a second HTTP request.
    schedule(0);
    return () => {
      disposed = true;
      stopChecks();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('vite:preloadError', onPreloadError);
    };
  }, [buildId]);

  if (!reason) return null;

  const reload = () => {
    // All mounted workspaces may synchronously flush local recovery or veto
    // navigation. A failed flush must not lose edits.
    const ready = window.dispatchEvent(new CustomEvent('cubixrecipes:flush-recovery', { cancelable: true, detail: { reason: 'update' } }));
    if (!ready) { setBlocked(true); return; }
    setBlocked(false);
    if (onReload) onReload();
    else window.location.reload();
  };

  return (
    <div role="status" style={{
      position: 'fixed', left: '50%', bottom: 18, zIndex: 100000,
      transform: 'translateX(-50%)', display: 'flex', flexWrap: 'wrap',
      justifyContent: 'center', alignItems: 'center', gap: 10,
      maxWidth: 'calc(100vw - 24px)', width: 'max-content',
      padding: '10px 12px', borderRadius: 10, color: '#edf4ff',
      background: '#111f33', border: '1px solid rgba(255,255,255,.16)',
      boxShadow: '0 8px 30px rgba(0,0,0,.35)'
    }}>
      <span>{reason === 'chunk' ? 'Не удалось загрузить часть сайта. Возможно, вышло обновление.' : 'Доступна новая версия сайта.'}</span>
      <button type="button" className="primary-button" onClick={reload}>Перезапустить</button>
      {blocked && <small>Не удалось сохранить локальное восстановление. Примените или сохраните правки и повторите перезапуск.</small>}
    </div>
  );
}
