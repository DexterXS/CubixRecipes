import { AUTH_RECHECK_EVENT } from '../../services/api/client';
import { apiPath } from '../../config/runtime';
export type Meta = {
  id: string;
  filename: string;
  revision: number;
  size_bytes: number;
  updated_at: string;
  created_at: string;
};
export type Draft = Meta & { source: string };
export class CloudError extends Error {
  constructor(
    public status: number,
    public capacity = false
  ) {
    super(String(status));
  }
}
async function req<T>(
  server: string,
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetch(apiPath('/bestiary-drafts' + path), {
    credentials: 'include',
    signal,
    method,
    headers: {
      'X-Server-Id': server,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    if(res.status===401||(res.status===403&&detail?.detail==='Account is not whitelisted'))window.dispatchEvent(new Event(AUTH_RECHECK_EVENT));
    throw new CloudError(
      res.status,
      res.status === 409 && String(detail?.detail).includes('limit of 30')
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}
export const listDrafts = (server: string, signal?: AbortSignal) =>
  req<{ drafts: Meta[] }>(server, '', 'GET', undefined, signal);
export const openDraft = (server: string, id: string, signal?:AbortSignal) =>
  req<Draft>(server, '/' + encodeURIComponent(id), 'GET', undefined, signal);
export const deleteDraft = (server: string, id: string, revision: number) =>
  req<void>(
    server,
    '/' + encodeURIComponent(id) + '?revision=' + encodeURIComponent(revision),
    'DELETE'
  );
export const saveDraft = (
  server: string,
  filename: string,
  source: string,
  id: string | null,
  revision: number
) =>
  id
    ? req<Draft>(server, '/' + encodeURIComponent(id), 'PUT', {
        filename,
        source,
        revision
      })
    : req<Draft>(server, '', 'POST', { filename, source });
export function errorMessage(err: unknown, ru: boolean): string {
  const status = err instanceof CloudError ? err.status : 0;
  if (err instanceof CloudError && err.capacity)
    return ru
      ? 'Полка заполнена: 30 черновиков. Скачайте книгу или освободите место в разделе «Мои книги».'
      : 'Shelf full: 30 drafts. Download your file or make space in My books.';
  if (status === 409)
    return ru
      ? 'Черновик изменён в другой вкладке. Ваша копия сохранена в этой вкладке. Скачайте её или сохраните под новым именем.'
      : 'Another tab changed this draft. Your local copy is intact. Download or save a copy under another name.';
  if(status===404)return ru?'Черновик не найден или недоступен. Текущий файл не изменён.':'Draft not found or unavailable. Current file is unchanged.';
  if (status === 401 || status === 403)
    return ru
      ? 'Не удалось подтвердить доступ. Проверьте вход и права создания черновиков.'
      : 'Sign in with draft-editing permission.';
  if (status === 413 || status === 422)
    return ru
      ? 'Проверьте имя и размер .zs (не более 2 МиБ).'
      : 'Check the .zs name and size (2 MiB maximum).';
  return ru
    ? 'Облако недоступно. Локальные изменения на месте; можно скачать .zs.'
    : 'Cloud unavailable. Your changes are still here and can be downloaded.';
}
