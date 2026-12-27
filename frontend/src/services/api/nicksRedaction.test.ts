import {afterEach,expect,it,vi} from 'vitest';
const {logFrontendEvent}=vi.hoisted(()=>({logFrontendEvent:vi.fn()}));
vi.mock('../debugLog',()=>({logFrontendEvent}));
import {request} from './client';
afterEach(()=>{vi.unstubAllGlobals();logFrontendEvent.mockClear();});
it('keeps bearer, directory results and search out of the website debug log',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({items:[{nickname:'SensitiveResult'}]}),{headers:{'Content-Type':'application/json'}})));
  await request('/api/nicks/settings',{method:'PUT',body:JSON.stringify({token:'private-fixture-token'})});
  await request('/api/nicks?search=SensitiveFilter');
  const log=JSON.stringify(logFrontendEvent.mock.calls);
  expect(log).toContain('[nicks payload redacted]');
  for(const secret of ['SensitiveResult','private-fixture-token','SensitiveFilter'])expect(log).not.toContain(secret);
});
