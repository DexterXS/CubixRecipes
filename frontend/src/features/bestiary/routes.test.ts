import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import {
  bestiaryPath, readBestiaryRoute, rememberBestiaryRouteForLogin,
  restoreBestiaryRouteAfterLogin, removeBestiaryRoute
} from './routes';

const id = 'a'.repeat(32);
const storageKey = 'cubixrecipes:bestiary-route-after-auth:v1';
const setUrl = (url: string) => window.history.replaceState({}, '', url);
beforeEach(() => { setUrl('/'); sessionStorage.clear(); });
afterEach(() => { setUrl('/'); sessionStorage.clear(); });

describe('canonical Bestiary links', () => {
  test('roundtrips valid preview, edit and server-only routes without credentials', () => {
    expect(bestiaryPath('hitech-mobile', id)).toBe('/?workspace=bestiary&server=hitech-mobile&draft=' + id);
    expect(readBestiaryRoute(bestiaryPath('hitech-mobile', id, true).slice(1)))
      .toEqual({kind:'valid', server:'hitech-mobile', draftId:id, edit:true});
    expect(readBestiaryRoute('?workspace=bestiary&server=HiTech_4')).toEqual({kind:'valid',server:'HiTech_4',draftId:null,edit:false});
    expect(readBestiaryRoute('?workspace=items')).toBeNull();
    expect(bestiaryPath('hitech', id, true)).not.toMatch(/token|auth|secret|key|email/i);
  });

  test('rejects duplicate, invalid or ambiguous routing parameters and path injection', () => {
    const bad = [
      '?workspace=bestiary', '?workspace=bestiary&server=',
      '?workspace=bestiary&server=hitech&server=mobile',
      '?workspace=bestiary&workspace=items&server=hitech',
      '?workspace=bestiary&server=../mobile',
      '?workspace=bestiary&server=hitech%26token%3Dsecret',
      '?workspace=bestiary&server=hitech&draft=../secret',
      '?workspace=bestiary&server=hitech&draft='+id+'&draft='+id,
      '?workspace=bestiary&server=hitech&draft='+id.toUpperCase(),
      '?workspace=bestiary&server=hitech&mode=edit',
      '?workspace=bestiary&server=hitech&draft='+id+'&mode=../../evil',
      '?workspace=bestiary&server=hitech&draft='+id+'&mode=edit&mode=edit',
    ];
    for (const search of bad) expect(readBestiaryRoute(search), search).toEqual({kind:'invalid'});
    for (const server of ['','../hitech','hitech?token=secret','hitech&server=mobile','a'.repeat(97)]) {
      expect(() => bestiaryPath(server,id)).toThrow('Invalid Bestiary target');
    }
    expect(() => bestiaryPath('hitech','not-a-draft')).toThrow();
    expect(() => bestiaryPath('hitech',null,true)).toThrow();
  });

  test('remembers only canonical target during OAuth, restores once after query-free callback', () => {
    setUrl(bestiaryPath('hitech',id,true)+'&token=secret&email=owner%40example.test#fragment');
    rememberBestiaryRouteForLogin();
    expect(sessionStorage.getItem(storageKey)).toBe(bestiaryPath('hitech',id,true));
    setUrl('/');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.pathname+window.location.search).toBe(bestiaryPath('hitech',id,true));
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    expect(window.location.href).not.toContain('secret');
    expect(window.location.href).not.toContain('email');
    setUrl('/');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.search).toBe('');
  });

  test('rejects malicious persisted paths and reserializes valid persisted query rather than restoring arbitrary arguments', () => {
    for (const path of ['//evil.example/?workspace=bestiary&server=hitech', 'https://evil.example/', '/\u005c\u005cevil.test/?workspace=bestiary&server=hitech', '/admin?workspace=bestiary&server=hitech', '/?workspace=bestiary&server=%2F%2Fevil.test']) {
      sessionStorage.setItem(storageKey,path);
      restoreBestiaryRouteAfterLogin();
      expect(window.location.pathname+window.location.search).toBe('/');
      expect(sessionStorage.getItem(storageKey)).toBeNull();
    }
    sessionStorage.setItem(storageKey,bestiaryPath('hitech',id)+'&token=evil&next=https%3A%2F%2Fevil.test');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.pathname+window.location.search).toBe(bestiaryPath('hitech',id));
  });

  test('does not overwrite an existing callback query, clears stale pending invalid route, removes only Bestiary route keys', () => {
    sessionStorage.setItem(storageKey,bestiaryPath('hitech',id));
    setUrl('/?workspace=itemdb&x=1');
    restoreBestiaryRouteAfterLogin();
    expect(window.location.search).toBe('?workspace=itemdb&x=1');
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    sessionStorage.setItem(storageKey,bestiaryPath('hitech',id));
    setUrl('/?workspace=bestiary&server=bad%2Fpath');
    rememberBestiaryRouteForLogin();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    setUrl(bestiaryPath('hitech',id,true)+'&x=1#section');
    removeBestiaryRoute();
    expect(window.location.pathname+window.location.search+window.location.hash).toBe('/?x=1#section');
  });
});
