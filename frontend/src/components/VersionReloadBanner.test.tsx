import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { VersionReloadBanner } from './VersionReloadBanner';

const local = 'build-local-abc';
const remote = 'build-remote-xyz';
const manifest = (version: unknown, ok = true) => ({ ok, json: async () => ({ version }) }) as Response;
const fetchMock = vi.fn();
let visibility: DocumentVisibilityState;
const advance = async (ms: number) => await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const focus = async () => await act(async () => { window.dispatchEvent(new Event('focus')); await Promise.resolve(); });
const visible = async (state: DocumentVisibilityState) => await act(async () => {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
});

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(manifest(local));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe('static build update notice', () => {
  test('checks same-origin static manifest anonymously; same version and normal polls show no banner', async () => {
    render(<VersionReloadBanner buildId={local}/>);
    await advance(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/version.json');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({cache:'no-store',credentials:'omit'});
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('headers');
    expect(screen.queryByRole('status')).toBeNull();
    await advance(89_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('new manifest announces update and does not reload until explicit click; sync flush first', async () => {
    fetchMock.mockResolvedValue(manifest(remote));
    const onReload = vi.fn();
    const order: string[] = [];
    const flush = () => { order.push('flush'); };
    window.addEventListener('cubixrecipes:flush-recovery',flush);
    try {
      onReload.mockImplementation(() => { order.push('reload'); });
      render(<VersionReloadBanner buildId={local} onReload={onReload}/>);
      await advance(0);
      expect(screen.getByText('Доступна новая версия сайта.')).toBeTruthy();
      await advance(240_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(onReload).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button',{name:'Перезапустить'}));
      expect(onReload).toHaveBeenCalledTimes(1);
      expect(order).toEqual(['flush','reload']);
    } finally { window.removeEventListener('cubixrecipes:flush-recovery',flush); }
  });

  test('flush listener may prevent reload and keep the user informed', async () => {
    fetchMock.mockResolvedValue(manifest(remote));
    const onReload = vi.fn();
    const veto = (event: Event) => event.preventDefault();
    window.addEventListener('cubixrecipes:flush-recovery',veto);
    try {
      render(<VersionReloadBanner buildId={local} onReload={onReload}/>);
      await advance(0);
      fireEvent.click(screen.getByRole('button',{name:'Перезапустить'}));
      expect(onReload).not.toHaveBeenCalled();
      expect(screen.getByText(/Не удалось сохранить локальное восстановление/)).toBeTruthy();
    } finally { window.removeEventListener('cubixrecipes:flush-recovery',veto); }
  });

  test('hidden tab performs no checks; focus and visibility events coalesce and wait at least 60 seconds', async () => {
    visibility = 'hidden';
    render(<VersionReloadBanner buildId={local}/>);
    await advance(300_000);
    await focus();
    expect(fetchMock).not.toHaveBeenCalled();
    await visible('visible');
    await focus(); await focus();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(10_000);
    await visible('hidden');
    await advance(10_000);
    await visible('visible');
    await focus();
    await advance(39_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await visible('hidden');
    await advance(600_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await visible('visible');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test('network failures, invalid and dev manifests do not announce or aggressively poll', async () => {
    fetchMock.mockRejectedValueOnce(Error('network')).mockResolvedValueOnce(manifest('dev')).mockResolvedValueOnce(manifest(null)).mockResolvedValueOnce(manifest(remote,false)).mockResolvedValueOnce(manifest(remote));
    render(<VersionReloadBanner buildId={local}/>);
    await advance(0);
    for(let i=0;i<3;i++){await advance(90_000);expect(screen.queryByRole('status')).toBeNull();}
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await advance(90_000);
    expect(screen.getByText('Доступна новая версия сайта.')).toBeTruthy();
  });

  test('slow checks are aborted at timeout or when tab hides; stale response cannot announce', async () => {
    let finish!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => {finish=resolve;}));
    render(<VersionReloadBanner buildId={local}/>);
    await advance(0);
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
    await visible('hidden');
    expect(signal.aborted).toBe(true);
    await act(async()=>{finish(manifest(remote));});
    expect(screen.queryByRole('status')).toBeNull();
    await advance(300_000);
    fetchMock.mockImplementationOnce(()=>new Promise(()=>{}));
    await visible('visible');
    const pending = fetchMock.mock.calls[1][1].signal as AbortSignal;
    await advance(8_000);
    expect(pending.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await advance(90_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test('stale Vite preload error is visible even in dev and never triggers auto-reload', async () => {
    const onReload = vi.fn();
    render(<VersionReloadBanner buildId="dev" onReload={onReload}/>);
    await advance(90_000);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async()=>{window.dispatchEvent(new Event('vite:preloadError',{cancelable:true}));});
    expect(screen.getByText(/Не удалось загрузить часть сайта/)).toBeTruthy();
    expect(onReload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Перезапустить'}));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});
