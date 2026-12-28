import {afterEach,expect,it,vi} from 'vitest';
const {logFrontendEvent}=vi.hoisted(()=>({logFrontendEvent:vi.fn()}));
vi.mock('../debugLog',()=>({logFrontendEvent}));
import {request} from './client';
afterEach(()=>{vi.unstubAllGlobals();logFrontendEvent.mockClear();});
it('redacts private account policy paths, payloads and server-scoped session snapshots',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({users:[{email:'private-result@example.org',server_access:{hitech:'private-scope'}}]}),{headers:{'Content-Type':'application/json'}})));
  await request('/api/admin/users?email=private-query@example.org');
  await request('/api/admin/account-access/private-url@example.org',{method:'PUT',body:JSON.stringify({email:'private-body@example.org'})});
  await request('/api/auth/me');
  const logs=JSON.stringify(logFrontendEvent.mock.calls);
  expect(logs).toContain('[account access payload redacted]');
  expect(logs).toContain('[account session payload redacted]');
  for(const s of ['private-result','private-query','private-url','private-body','private-scope'])expect(logs).not.toContain(s);
});
