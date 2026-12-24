import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BestiaryPage } from './BestiaryPage';
import { bestiaryPath, readBestiaryRoute, removeBestiaryRoute } from './routes';
import type { Draft } from './cloud';

const linked = 'a'.repeat(32);
const other = 'b'.repeat(32);
const key = 'cubix:bestiary:v1:'+JSON.stringify(['hitech','viewer']);
const source = 'import mods.cubixbestiary.Bestiary;\nBestiary.addDimension("remote", "Remote World");\n';
const local = 'import mods.cubixbestiary.Bestiary;\r\nBestiary.addDimension("local", "Local World");\r\n';
const draft = (id = linked): Draft => ({id, source, filename:'remote.zs', revision:2, created_at:'2026-12-23T12:00:00Z', updated_at:'2026-12-23T12:00:00Z', size_bytes:source.length});
const workbook = () => JSON.parse(sessionStorage.getItem(key) ?? '{}');
const reply = (data: unknown, status=200) => ({ok:status>=200&&status<300,status,json:async()=>data}) as Response;
const fetchMock = vi.fn();
const onHandled = vi.fn();
function recover(dirty:boolean, id:string|null=other) {
  sessionStorage.setItem(key,JSON.stringify({id,source:local,filename:'local.zs',revision:id?7:0,dirty}));
}
function RouteHarness() {
  const [route,setRoute]=useState(()=>readBestiaryRoute(window.location.search));
  const target=route?.kind==='valid'&&route.draftId?{id:route.draftId,edit:route.edit}:undefined;
  return <BestiaryPage singleBook={false} lang="ru" server="hitech" userKey="viewer" linkedDraft={target} onLinkHandled={()=>{onHandled();removeBestiaryRoute();setRoute(null)}}/>;
}
function enter(edit=false) {
  window.history.replaceState({},'',bestiaryPath('hitech',linked,edit));
  return render(<RouteHarness/>);
}
beforeEach(()=>{
  fetchMock.mockReset();onHandled.mockReset();
  fetchMock.mockResolvedValue(reply(draft()));
  vi.stubGlobal('fetch',fetchMock);
  sessionStorage.clear();
  window.history.replaceState({},'','/');
  vi.spyOn(window,'confirm').mockReturnValue(true);
});
afterEach(()=>{
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();
  sessionStorage.clear();window.history.replaceState({},'','/');
});

describe('linked Bestiary drafts',()=>{
  test('preview opens authenticated owner-scoped draft and consumes only route target',async()=>{
    enter();
    await waitFor(()=>expect(workbook().id).toBe(linked));
    expect(screen.getByRole('region',{name:'Просмотр бестиария'})).toBeTruthy();
    expect(screen.getByRole('heading',{name:'Remote World'})).toBeTruthy();
    const [url,options]=fetchMock.mock.calls[0];
    expect(String(url)).toMatch(new RegExp('/bestiary-drafts/'+linked+'$'));
    expect(String(url)).not.toMatch(/token|secret|email|viewer/);
    expect(options).toMatchObject({method:'GET',credentials:'include',headers:{'X-Server-Id':'hitech'}});
    expect(options).not.toHaveProperty('body');
    expect(window.location.search).toBe('');
    expect(onHandled).toHaveBeenCalled();
    expect(workbook()).toMatchObject({source,filename:'remote.zs',revision:2,dirty:false,id:linked});
  });

  test('explicit edit link opens editor, not read-only preview',async()=>{
    enter(true);
    await waitFor(()=>expect(workbook().id).toBe(linked));
    expect(screen.getByRole('combobox',{name:'Действие'})).toBeTruthy();
    expect(screen.queryByRole('region',{name:'Просмотр бестиария'})).toBeNull();
  });

  test('dirty recovery blocks even same-ID linked fetch; cancel preserves source',async()=>{
    recover(true,linked);
    enter();
    expect(screen.getByRole('button',{name:'Открыть файл по ссылке'})).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button',{name:'Открыть файл по ссылке'}));
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(workbook()).toMatchObject({id:linked,source:local,revision:7,dirty:true});
    fireEvent.click(screen.getByRole('button',{name:'Оставить текущий файл'}));
    expect(onHandled).toHaveBeenCalled();
    expect(window.location.search).toBe('');
    expect(workbook()).toMatchObject({id:linked,source:local,revision:7,dirty:true});
  });

  test('explicit confirmation permits replacing dirty recovery',async()=>{
    recover(true);
    enter(true);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Открыть файл по ссылке'}));
    expect(window.confirm).toHaveBeenCalledTimes(1);
    await waitFor(()=>expect(workbook().id).toBe(linked));
    expect(workbook()).toMatchObject({source,revision:2,dirty:false});
    expect(screen.getByRole('combobox',{name:'Действие'})).toBeTruthy();
  });

  test.each([404,403,401])('denied or foreign linked draft status %s retains local clean recovery',async status=>{
    recover(false);
    fetchMock.mockResolvedValueOnce(reply({detail:'Unavailable'},status));
    enter();
    await waitFor(()=>expect(screen.getByRole('button',{name:'Оставить текущий файл'})).toBeTruthy());
    expect(workbook()).toMatchObject({id:other,source:local,revision:7,dirty:false});
    expect(onHandled).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test('mismatched response ID never replaces local workbook even after retry',async()=>{
    recover(false);
    fetchMock.mockResolvedValue(reply(draft(other)));
    enter();
    await waitFor(()=>expect(screen.getByRole('button',{name:'Открыть файл по ссылке'})).toBeTruthy());
    expect(workbook()).toMatchObject({id:other,source:local,revision:7,dirty:false});
    fireEvent.click(screen.getByRole('button',{name:'Открыть файл по ссылке'}));
    await waitFor(()=>expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(()=>expect(screen.getByRole('button',{name:'Открыть файл по ссылке'}).closest('fieldset')?.disabled).toBe(false));
    expect(workbook()).toMatchObject({id:other,source:local,revision:7,dirty:false});
  });
});
