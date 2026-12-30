import { apiPath, buildBackendUnavailableMessage } from '../../config/runtime';
import { logFrontendEvent } from '../debugLog';

export { apiPath };

export class ApiConflictError extends Error {}
export class ApiAuthenticationError extends Error {}
export const AUTH_RECHECK_EVENT = 'cubixrecipes:recheck-auth';

function sensitivePayloadLabel(path: string): string | null {
  if (/\/admin\/nei3d(?:\/|\?|$)/i.test(path)) return '[private 3D NEI preview payload redacted]';
  if (/\/admin\/(?:users|account-access)(?:\/|\?|$)/i.test(path)) return '[account access payload redacted]';
  if (/\/auth\/(?:me|identity)(?:\?|$)/i.test(path)) return '[account session payload redacted]';
  if (/\/nicks(?:\/|\?|$)/i.test(path)) return '[nicks payload redacted]';
  if (/\/machines(?:\/|\?|$)/i.test(path)) return '[machines payload redacted]';
  if (/\/item-prices(?:\/|\?|$)/i.test(path)) return '[item-prices payload redacted]';
  return null;
}

export async function readErrorMessage(response: Response): Promise<string> {
  if (response.status === 401) return 'Сервер не подтвердил сессию. Проверяется состояние входа.';
  let message = `HTTP ${response.status}`;
  try {
    const payload = await response.json();
    if ((payload as { detail?: string })?.detail) {
      message = (payload as { detail: string }).detail;
    }
  } catch {
    // ignore invalid JSON bodies
  }
  return message;
}

let scopedRequestContext: { server: string | null } | null = null;
/** Tab-local confirmed scope, separate from cross-tab shared localStorage. */
export function setScopedRequestServer(enabled:boolean,server:string|null=null) {
  scopedRequestContext=enabled?{server}:null;
}
export function buildRequestHeaders(customHeaders?: HeadersInit, allowUnselected=false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (customHeaders) {
    if (customHeaders instanceof Headers) {
      customHeaders.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(customHeaders)) {
      customHeaders.forEach(([key, value]) => {
        headers[key] = value;
      });
    } else {
      Object.assign(headers, customHeaders);
    }
  }
  if(scopedRequestContext){
    const pinned=scopedRequestContext.server;
    const explicitKeys=Object.keys(headers).filter(k=>k.toLowerCase()==='x-server-id');
    if(!pinned&&!allowUnselected)throw new Error('Сервер не подтверждён. Выберите сервер заново.');
    if(explicitKeys.some(k=>headers[k]!==pinned))throw new Error('Сервер запроса изменился. Откройте раздел заново.');
    for(const k of explicitKeys)delete headers[k];
    if(pinned)headers['X-Server-Id']=pinned;
  }else{
    const activeServerId = window.localStorage.getItem('active_server_id');
    const explicit=Object.keys(headers).some(k=>k.toLowerCase()==='x-server-id');
    if (activeServerId&&!explicit) headers['X-Server-Id'] = activeServerId;
  }
  return headers;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const startedAt = performance.now();
  const allowUnselected=/\/auth\//.test(path)||(/\/servers(?:\?|$)/.test(path)&&(init?.method??'GET')==='GET');
  const headers = buildRequestHeaders(init?.headers,allowUnselected);
  const redaction = sensitivePayloadLabel(path);
  const accountRoute=/\/admin\/(?:users|account-access)(?:\/|\?|$)/i.test(path);
  const logPath = accountRoute
    ? path.replace(/(\/admin\/(?:users|account-access))(?:\/[^?]*)?(?:\?.*)?$/i,'$1/[redacted]')
    : /\/(?:nicks|auth\/me)(?:\/|\?|$)/i.test(path) ? path.split('?')[0] : path;
  const payloadPreview = redaction ?? (typeof init?.body === 'string' ? init.body.slice(0, 600) : undefined);
  logFrontendEvent({
    level: 'INFO',
    category: 'API',
    message: `${init?.method ?? 'GET'} ${logPath} request`,
    details: { payload: payloadPreview },
    verbose_only: true
  });

  let response: Response;
  try {
    response = await fetch(path, { credentials: 'include', ...init, headers });
  } catch (error) {
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const message = buildBackendUnavailableMessage(accountRoute?logPath:path);
    logFrontendEvent({
      level: 'ERROR',
      category: 'API',
      message: `${init?.method ?? 'GET'} ${logPath} network failure`,
      details: { durationMs, payload: payloadPreview, error: accountRoute ? redaction : error instanceof Error ? error.message : String(error) }
    });
    throw new Error(message);
  }
  const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;

  if (!response.ok) {
    const message = await readErrorMessage(response);
    logFrontendEvent({
      level: 'ERROR',
      category: 'API',
      message: `${init?.method ?? 'GET'} ${logPath} failed`,
      details: { status: response.status, durationMs, payload: payloadPreview }
    });
    if (response.status === 401) {
      if (!/\/auth\/me(?:\?|$)/.test(path)) window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
      throw new ApiAuthenticationError(message);
    }
    if(response.status===403&&(message==='Account is not whitelisted'||message==='Forbidden'))window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    if (response.status === 409) {
      throw new ApiConflictError(message);
    }
    throw new Error(message);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    const preview = redaction ?? (await response.text()).slice(0, 120);
    const message = `API returned non-JSON response for ${logPath}. Check VITE_API_BASE and backend /api routing. Preview: ${preview}`;
    logFrontendEvent({
      level: 'ERROR',
      category: 'API',
      message,
      details: { status: response.status, durationMs, payload: payloadPreview, contentType }
    });
    throw new Error(message);
  }

  const data = await response.json() as T;
  const responseDetails = redaction
    ? { durationMs, status: response.status, response: redaction }
    : { durationMs, status: response.status, response: data };
  logFrontendEvent({
    level: 'INFO',
    category: 'API',
    message: `${init?.method ?? 'GET'} ${logPath} succeeded`,
    details: responseDetails,
    verbose_only: true
  });
  const method=init?.method?.toUpperCase() ?? 'GET';
  if(method!=='GET' && /(?:\/recipes\/(?:save-as|[^/?]+)$|\/admin\/zs-cloud\/files(?:\/[^?]*)?$|\/admin\/mod-replacement\/replace$|\/admin\/(?:oredict|itempanel)\/|\/admin\/cubixcraft-variants)/.test(path)
      && !/\/recipes\/(?:search|search-batch|uses|create|browse)$/.test(path)) {
    window.dispatchEvent(new Event('cubixrecipes:recipe-price-invalidate'));
  }
  return data;
}

export async function requestBlob(path: string, init?: RequestInit): Promise<{ blob: Blob; filename: string }> {
  const headers = buildRequestHeaders(init?.headers);
  const response = await fetch(path, { credentials: 'include', ...init, headers });
  if (!response.ok) {
    const message=await readErrorMessage(response);
    if(response.status===401){window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));throw new ApiAuthenticationError(message);}
    if(response.status===403&&(message==='Account is not whitelisted'||message==='Forbidden'))window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    throw new Error(message);
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  const filename = encodedMatch
    ? decodeURIComponent(encodedMatch[1])
    : plainMatch?.[1] ?? 'download.zs';
  return { blob: await response.blob(), filename };
}
