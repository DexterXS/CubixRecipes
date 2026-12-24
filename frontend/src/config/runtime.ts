const DEFAULT_API_BASE = '/api';
const DEFAULT_BACKEND_TARGET = 'http://127.0.0.1:8000';
const DEFAULT_ITEMPANEL_FALLBACK_TO_FIRST_META = false;

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function isAbsoluteHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

/** A separately opted-in app shell served by the API host. */
export function isFirstPartyApp(): boolean {
  return typeof window !== 'undefined' && /^\/app\/?$/.test(window.location.pathname);
}

export function appEntryPath(): string {
  return isFirstPartyApp() ? '/app/' : '/';
}

/** The trial host comes only from the compiled HTTPS API base, never a URL parameter. */
export function usesFrontendProxy(): boolean {
  // Railpack production frontend serves /api on the same origin through Caddy.
  // Local development and the existing backend-hosted trial keep their routes.
  return import.meta.env.PROD && !isFirstPartyApp() && /^https:\/\//i.test(import.meta.env.VITE_API_BASE?.trim() || '');
}

export function firstPartyAppLink(): string | null {
  if (typeof window === 'undefined' || isFirstPartyApp()) return null;
  try {
    const base = new URL(import.meta.env.VITE_API_BASE?.trim() || DEFAULT_API_BASE);
    if (base.protocol !== 'https:' || base.username || base.password || base.port
        || base.search || base.hash || base.pathname !== '/api' || base.origin === window.location.origin) return null;
    return base.origin + '/app/';
  } catch {
    return null;
  }
}

export function getApiBase(): string {
  if (isFirstPartyApp() || usesFrontendProxy()) return DEFAULT_API_BASE;
  const configured = import.meta.env.VITE_API_BASE?.trim();
  if (!configured) {
    return DEFAULT_API_BASE;
  }
  if (isAbsoluteHttpUrl(configured)) {
    return trimTrailingSlash(configured);
  }
  return configured.startsWith('/') ? trimTrailingSlash(configured) : `/${trimTrailingSlash(configured)}`;
}

export function apiPath(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBase()}${normalized}`;
}

export function getBackendTargetHint(): string {
  return trimTrailingSlash(import.meta.env.VITE_BACKEND_TARGET?.trim() || DEFAULT_BACKEND_TARGET);
}

export function getFrontendOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:5173';
}

export function buildBackendUnavailableMessage(path: string): string {
  return [
    `Backend unavailable for ${path}.`,
    `Frontend: ${getFrontendOrigin()}.`,
    `API: ${apiPath('')}.`,
    `Dev proxy target: ${getBackendTargetHint()}.`,
    'Start backend and try again.',
  ].join(' ');
}

export function getItemPanelFallbackToFirstMetaEnabled(): boolean {
  const raw = String(import.meta.env.VITE_ITEMPANEL_FALLBACK_TO_FIRST_META ?? '').trim().toLowerCase();
  if (!raw) {
    return DEFAULT_ITEMPANEL_FALLBACK_TO_FIRST_META;
  }
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}
