// @vitest-environment jsdom
import {afterEach, beforeEach,expect,it,vi} from 'vitest';
import {buildRequestHeaders,request,setScopedRequestServer} from './client';

beforeEach(()=>{localStorage.setItem('active_server_id','hitech');setScopedRequestServer(false);});
afterEach(()=>{setScopedRequestServer(false);localStorage.clear();vi.unstubAllGlobals();});
it('pins scoped requests to verified tab context despite another tab changing storage',()=>{
  setScopedRequestServer(true,'hitech');
  localStorage.setItem('active_server_id','hitech-mobile');
  expect(buildRequestHeaders()).toMatchObject({'X-Server-Id':'hitech'});
  expect(buildRequestHeaders({'x-server-id':'hitech'})).toEqual({'X-Server-Id':'hitech'});
  expect(()=>buildRequestHeaders({'X-Server-Id':'hitech-mobile'})).toThrow('Сервер запроса изменился');
});
it('fails closed when no scoped server is confirmed but permits rechecking account/server selection',async()=>{
  setScopedRequestServer(true,null);
  const fetchMock=vi.fn().mockImplementation(()=>Promise.resolve(new Response('{}',{headers:{'Content-Type':'application/json'}})));
  vi.stubGlobal('fetch',fetchMock);
  await expect(request('/api/personnel/change',{method:'POST',body:'{}'})).rejects.toThrow('Сервер не подтверждён');
  expect(fetchMock).not.toHaveBeenCalled();
  await request('/api/auth/me');await request('/api/servers');
  const protectedCalls=fetchMock.mock.calls.filter(([url])=>String(url)==='/api/auth/me'||String(url)==='/api/servers');
  expect(protectedCalls).toHaveLength(2);
  expect(protectedCalls[0][1].headers).not.toHaveProperty('X-Server-Id');
});

it('legacy helpers honor explicit server header rather than silently overwrite it',()=>{
  setScopedRequestServer(false);localStorage.setItem('active_server_id','hitech-mobile');
  expect(buildRequestHeaders({'X-Server-Id':'hitech'})).toEqual({'X-Server-Id':'hitech'});
});
