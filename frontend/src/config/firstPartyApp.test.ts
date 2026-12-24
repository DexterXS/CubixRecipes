import { afterEach, describe, expect, test, vi } from 'vitest';
import { appEntryPath, firstPartyAppLink, getApiBase, isFirstPartyApp } from './runtime';
import { getGoogleLoginUrl } from '../services/api/auth';
import { bestiaryPath, removeBestiaryRoute, rememberBestiaryRouteForLogin, restoreBestiaryRouteAfterLogin } from '../features/bestiary/routes';

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState({}, '', '/');
  window.sessionStorage.clear();
});

describe('optional first-party shell', () => {
  test('keeps existing frontend API and OAuth flow unchanged; provides only configured HTTPS link', () => {
    vi.stubEnv('VITE_API_BASE', 'https://backend.example.test/api');
    expect(getApiBase()).toBe('https://backend.example.test/api');
    expect(firstPartyAppLink()).toBe('https://backend.example.test/app/');
    expect(getGoogleLoginUrl()).toBe('https://backend.example.test/api/auth/google/start');
    expect(getGoogleLoginUrl(true)).toBe('https://backend.example.test/api/auth/google/start?choose_account=true');
    expect(appEntryPath()).toBe('/');
    for (const bad of ['/api', 'http://backend.example.test/api', 'https://user@backend.example.test/api',
      'https://backend.example.test/api/v2', 'https://backend.example.test/api?next=abc']) {
      vi.stubEnv('VITE_API_BASE', bad);
      expect(firstPartyAppLink()).toBeNull();
    }
  });

  test('production frontend uses first-party proxy and fixed handoff login', () => {
    vi.stubEnv('VITE_API_BASE', 'https://backend.example.test/api');
    vi.stubEnv('PROD', true);
    expect(getApiBase()).toBe('/api');
    expect(getGoogleLoginUrl()).toBe('/api/auth/google/start?return_front=true&recover_session=true');
    expect(getGoogleLoginUrl(true)).toBe('/api/auth/google/start?choose_account=true&return_front=true');
    expect(firstPartyAppLink()).toBe('https://backend.example.test/app/');
  });

  test('trial always uses current origin API and explicitly opts into fixed callback target', () => {
    vi.stubEnv('VITE_API_BASE', 'https://backend.example.test/api');
    window.history.replaceState({}, '', '/app/?workspace=bestiary&server=hitech');
    expect(isFirstPartyApp()).toBe(true);
    expect(appEntryPath()).toBe('/app/');
    expect(firstPartyAppLink()).toBeNull();
    expect(getApiBase()).toBe('/api');
    expect(getGoogleLoginUrl()).toBe('/api/auth/google/start?return_app=true');
    expect(getGoogleLoginUrl(true)).toBe('/api/auth/google/start?choose_account=true&return_app=true');
  });

  test('trial Bestiary edit links restore OAuth target without exiting shell or restoring unsafe query', () => {
    window.history.replaceState({}, '', '/app/');
    const id = 'a'.repeat(32);
    const safePath = '/app/?workspace=bestiary&server=hitech&draft=' + id + '&mode=edit';
    expect(bestiaryPath('hitech', id, true)).toBe(safePath);
    window.history.replaceState({}, '', safePath + '&token=ignore');
    rememberBestiaryRouteForLogin();
    window.history.replaceState({}, '', '/app/');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.pathname + window.location.search).toBe(safePath);
    removeBestiaryRoute();
    expect(window.location.pathname + window.location.search).toBe('/app/');
    window.sessionStorage.setItem('cubixrecipes:bestiary-route-after-auth:v1', '/?workspace=bestiary&server=hitech');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.pathname + window.location.search).toBe('/app/');
  });
});
