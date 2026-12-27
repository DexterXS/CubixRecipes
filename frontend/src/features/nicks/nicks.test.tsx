import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import NickDirectory from './NickDirectory';
import NickSettings from './NickSettings';
import {buildParams,DEFAULT_FILTERS,validationError,type NickRecord} from './model';
const record=(nickname:string):NickRecord=>({nickname,nickname_key:nickname.toLowerCase(),servers:'HiTech',first_seen_at:null,last_seen_at:null,last_online_at:'2026-12-27T09:00:00Z',created_at:null,updated_at:null,has_real_activity_data:true});
const called=()=>vi.mocked(fetch).mock.calls.filter(([path])=>/\/api\/nicks(?:[/?]|$)/.test(String(path)));
const urls=()=>called().map(([path])=>new URL(String(path),'https://site.test'));
const body=(data:unknown)=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
beforeEach(()=>{
 vi.stubGlobal('fetch',vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const u=new URL(String(input),'https://site.test');
  if(u.pathname.endsWith('/settings')){
   return body({enabled:init?.method==='PUT',base_url:'https://nick.dexterxi.de',token_configured:true});
  }
  if(u.pathname.endsWith('/export.txt'))return new Response('Alpha\nBeta\n',{status:200,headers:{'Content-Disposition':'attachment; filename=nicks.txt'}});
  if(u.searchParams.has('after'))return body({items:[record('Gamma')],count:1,has_more:false,next_cursor:null});
  return body({items:[record('Alpha')],count:1,has_more:true,next_cursor:'a+/=😀',total_matching:2});
 }));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('NickSync directory',()=>{
 it('passes all filters with Moscow wipe date, validates and drops pagination from TXT',()=>{
  const f={...DEFAULT_FILTERS,search:'A B',wipe_date:'2026-12-25',wipe_time:'08:15',server:'HiTech, HiTech Mobile',last_online_to:'2026-12-27',limit:200,min_nick_length:'3',max_nick_length:'16',migrated_from:'2026-10-01',activity_data:'real' as const,online:'online' as const};
  const page=new URLSearchParams(buildParams(f,'+/=😀'));
  expect(page.get('wipe_date')).toBe('2026-12-25T08:15:00+03:00');
  expect(page.get('after')).toBe('+/=😀');
  expect(page.get('last_online_to')).toBe('2026-12-27');
  expect(page.get('migrated_from')).toBe('2026-10-01');
  expect(page.get('server')).toBe('HiTech, HiTech Mobile');
  const exp=new URLSearchParams(buildParams(f,'ignored',true));
  expect(exp.has('after')).toBe(false);expect(exp.has('limit')).toBe(false);
  expect(validationError({...f,min_nick_length:'30'})).toContain('Минимальная');
 });
 it('uses opaque cursor and preserves filtered count; apply resets pagination',async()=>{
  render(<NickDirectory canExport/>);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button',{name:'Показать ещё'}));
  await screen.findByText('Gamma');
  expect(urls()[1].searchParams.get('after')).toBe('a+/=😀');
  expect(screen.getByText('показано',{exact:false}).textContent).toContain('из 2');
  fireEvent.change(screen.getByLabelText('Дата вайпа (МСК)'),{target:{value:'2026-12-25'}});
  expect((screen.getByRole('button',{name:'↓ Выгрузить TXT'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Применить фильтры'}));
  await waitFor(()=>expect(urls().some(u=>u.searchParams.get('wipe_date')==='2026-12-25'&&!u.searchParams.has('after'))).toBe(true));
  await waitFor(()=>expect(screen.queryByText('Gamma')).toBeNull());
 });
 it('non-export user never gets export button',async()=>{
  render(<NickDirectory/>);await screen.findByText('Alpha');
  expect(screen.queryByRole('button',{name:'↓ Выгрузить TXT'})).toBeNull();
 });
 it('requests server TXT for the full filtered result, not page',async()=>{
  const mk=vi.fn(()=> 'blob:test');const revoke=vi.fn();
  const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;
  URL.createObjectURL=mk;URL.revokeObjectURL=revoke;
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  try {
   render(<NickDirectory canExport/>);await screen.findByText('Alpha');
   fireEvent.change(screen.getByLabelText('Поиск ника'),{target:{value:'Al'}});
   fireEvent.click(screen.getByRole('button',{name:'Применить фильтры'}));
   await waitFor(()=>expect((screen.getByRole('button',{name:'↓ Выгрузить TXT'}) as HTMLButtonElement).disabled).toBe(false));
   fireEvent.click(screen.getByRole('button',{name:'↓ Выгрузить TXT'}));
   await waitFor(()=>expect(mk).toHaveBeenCalled());
   const exportUrl=urls().find(u=>u.pathname.endsWith('/export.txt'))!;
   expect(exportUrl.searchParams.get('search')).toBe('Al');expect(exportUrl.searchParams.has('limit')).toBe(false);
   expect(exportUrl.searchParams.has('after')).toBe(false);
  } finally {URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;}
 });
 it('settings submits optional token exactly once, clears secret, and leaves old token on blank save',async()=>{
  render(<NickSettings/>);
  const input=await screen.findByPlaceholderText('Пустое поле оставляет прежний токен') as HTMLInputElement;
  fireEvent.change(input,{target:{value:'secret-for-test'}});
  fireEvent.click(screen.getByRole('button',{name:'Сохранить настройки'}));
  await screen.findByText('Настройки подключения сохранены.');
  expect(input.value).toBe('');
  expect(called()[1][1]?.body).toContain('"token":"secret-for-test"');
  fireEvent.click(screen.getByRole('button',{name:'Сохранить настройки'}));
  await waitFor(()=>expect(called().length).toBe(3));
  expect(called()[2][1]?.body).not.toContain('"token"');
 });
});
