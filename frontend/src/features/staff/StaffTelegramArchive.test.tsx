import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,cleanup,screen,fireEvent,within,waitFor} from '@testing-library/react';
import {StaffTelegramArchiveReview,StaffTelegramArchiveHistory} from './StaffTelegramArchive';
import {StaffPage} from './StaffPage';
import * as staff from './api';
import type {Data} from './api';
import {parseHistoryPage} from './staffTelegramArchiveModel';
vi.mock('./api',async load=>{const actual=await load<typeof import('./api')>();return {...actual,load:vi.fn()}});
const now=1766900000,hash='a'.repeat(64),sourceHash='b'.repeat(64);
const makeTable=(count:number)=>({count,received:count,sha256:'c'.repeat(64),columns:['id','nick']});
const archive={archive_id:'fixture-archive',state:'sealed',manifest_sha256:hash,source_sha256:sourceHash,created_at:now,sealed_at:now+5,accepted_at:null,attachment_refs_count:12,tables:{report:makeTable(25),audit:makeTable(0),member:makeTable(4),internal_secret:makeTable(5)}};
const accepted={...archive,state:'accepted',accepted_at:now+10};
const data:Data={revision:1,root:true,managed_servers:[],own:[],members:[],events:[],requests:[],items:[],settings:{mode:'sheet_to_site',write:Object.fromEntries(staff.writeFields.map(f=>[f,false])) as NonNullable<Data['settings']>['write']},sync:null,source_ready:true};
const own:Data={...data,root:false,managed_servers:['HiTech'],own:['HiTech:Alice'],members:[{id:'HiTech:Alice',nick:'Alice',role:'Модератор',source_role:'Модератор',server:'HiTech',started:'2026-01-01',warnings:0,oral:0,plus:0,minus:0,balance:0,active:true,promotion_date:null,review_removal:false}]};
let listing:unknown, reply:unknown, failAccept=false,historyCalls:unknown[]=[];
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
const requests=(path:string)=>vi.mocked(fetch).mock.calls.filter(([url])=>String(url).endsWith('/archive'+path));
const body=(path:string)=>{const calls=requests(path);return JSON.parse(String(calls[calls.length-1]?.[1]?.body));};
beforeEach(()=>{
  listing={archives:[archive],migration_enabled:true};reply=accepted;failAccept=false;historyCalls=[];vi.mocked(staff.load).mockResolvedValue(data);
  vi.stubGlobal('fetch',vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
    const p=String(url);if(p.endsWith('/archive/status'))return json(listing);
    if(p.endsWith('/archive/accept'))return failAccept?json({detail:'private debug value'},409):json(reply);
    if(p.endsWith('/archive/history')){const b=JSON.parse(String(init?.body));historyCalls.push(b);return json({archive_id:b.archive_id,table:b.table,tables:['report','audit','member','internal_secret'],next_after:b.after===null?4:null,rows:b.after===null?[{index:9,data:{nick:'Alice',kind:'proof',server:'HiTech',description:'Original report text',attachment_refs_count:3,files:['SECRET-TG-ID'],password:'SECRET-PASSWORD',user:889988,details:'{"reason":"Historical reason","secret":"SECRET-RAW"}'}}]:[{index:2,data:{nick:'Bob',kind:'weekly'}}]});}
    return json({},404);
  }));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
async function openHistory(){fireEvent.click(screen.getByRole('button',{name:'Открыть историю Telegram'}));fireEvent.click(screen.getByRole('button',{name:'Загрузить историю'}));await screen.findByLabelText('Раздел истории');}
async function loadArchive(){fireEvent.click(screen.getByRole('button',{name:'Загрузить архивы'}));await screen.findByLabelText('Архив');}
describe('Telegram full history archive',()=>{
  it('uses actual Staff settings root entry and keeps the existing binding workflow',async()=>{
    render(<StaffPage serverId='hitech'/>);fireEvent.click(await screen.findByRole('button',{name:'Настройки'}));
    expect(screen.getByRole('heading',{name:'Полный архив Telegram'})).toBeTruthy();expect(screen.getByRole('heading',{name:'Старые привязки Telegram'})).toBeTruthy();expect(requests('/status')).toHaveLength(0);
    cleanup();vi.mocked(staff.load).mockResolvedValue(own);render(<StaffPage serverId='hitech'/>);fireEvent.click(await screen.findByRole('button',{name:'Журнал'}));expect(screen.getByRole('heading',{name:'История Telegram'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Настройки'})).toBeNull();
  });
  it('shows complete counts/hash and requires explicit owner confirmation for exact receipt',async()=>{
    render(<StaffTelegramArchiveReview/>);await loadArchive();expect(screen.getByText('34 / 34')).toBeTruthy();expect(screen.getByText('12')).toBeTruthy();expect(screen.getByText(hash)).toBeTruthy();expect(screen.getByText(sourceHash)).toBeTruthy();
    const accept=screen.getByRole('button',{name:'Подтвердить приём архива'}) as HTMLButtonElement;expect(accept.disabled).toBe(true);fireEvent.click(accept);expect(requests('/accept')).toHaveLength(0);
    fireEvent.click(screen.getByRole('checkbox',{name:/Я сверил количество/}));fireEvent.click(accept);await screen.findByText('Архив успешно принят');expect(body('/accept')).toEqual({archive_id:archive.archive_id,manifest_sha256:hash,confirm:true});expect(requests('/accept')).toHaveLength(1);
    expect(screen.queryByRole('button',{name:'Подтвердить приём архива'})).toBeNull();expect(screen.getByText(/Перенос в действующие операции не выполнялся/)).toBeTruthy();
  });
  it('cannot accept receiving, disabled, malformed or changed archive',async()=>{
    listing={archives:[{...archive,state:'receiving',sealed_at:null,tables:{report:{...makeTable(25),received:2}}}],migration_enabled:true};render(<StaffTelegramArchiveReview/>);await loadArchive();expect(screen.queryByRole('button',{name:'Подтвердить приём архива'})).toBeNull();cleanup();
    listing={archives:[archive],migration_enabled:false};render(<StaffTelegramArchiveReview/>);await loadArchive();expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);expect((screen.getByRole('button',{name:'Подтвердить приём архива'}) as HTMLButtonElement).disabled).toBe(true);cleanup();
    listing={archives:[{...archive,manifest_sha256:'secret-invalid'}],migration_enabled:true};render(<StaffTelegramArchiveReview/>);fireEvent.click(screen.getByRole('button',{name:'Загрузить архивы'}));await screen.findByRole('alert');expect(screen.queryByText('secret-invalid')).toBeNull();cleanup();
    listing={archives:[archive],migration_enabled:true};reply={...accepted,manifest_sha256:'d'.repeat(64)};render(<StaffTelegramArchiveReview/>);await loadArchive();fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Подтвердить приём архива'}));await screen.findByRole('alert');expect(screen.queryByText('Архив успешно принят')).toBeNull();
  });
  it('stale receipt error clears confirmation without displaying raw error',async()=>{
    failAccept=true;render(<StaffTelegramArchiveReview/>);await loadArchive();fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Подтвердить приём архива'}));await screen.findByRole('alert');expect(screen.queryByText('private debug value')).toBeNull();expect(screen.queryByRole('checkbox')).toBeNull();
  });
  it('only reads accepted history, uses exact filters and cursor, hides raw attachment IDs and arbitrary fields',async()=>{
    listing={archives:[accepted],migration_enabled:false};render(<StaffTelegramArchiveHistory data={data} serverId='hitech'/>);expect(requests('/status')).toHaveLength(0);await openHistory();
    const options=within(screen.getByLabelText('Раздел истории')).getAllByRole('option');expect(options.map(o=>o.textContent)).not.toContain('internal_secret');expect(options.map(o=>o.textContent)).toContain('Старый состав');
    fireEvent.change(screen.getByLabelText('Раздел истории'),{target:{value:'report'}});fireEvent.change(screen.getByLabelText('Поиск'),{target:{value:'Alice'}});fireEvent.change(screen.getByLabelText('Сервер'),{target:{value:'unmapped'}});
    fireEvent.click(screen.getByRole('button',{name:'Дополнительные фильтры'}));fireEvent.change(screen.getByLabelText('С даты'),{target:{value:'2026-01-01'}});fireEvent.click(screen.getByRole('button',{name:'Найти записи'}));await screen.findAllByText('Alice',{exact:true});
    expect(body('/history')).toMatchObject({archive_id:archive.archive_id,table:'report',server:'unmapped',query:'Alice',first:'2026-01-01',after:null,order:'desc',limit:25});
    expect(screen.getByText('Original report text')).toBeTruthy();expect(screen.getByText('Historical reason')).toBeTruthy();expect(screen.queryByText(/SECRET-|889988/)).toBeNull();expect(screen.getByText('Ссылок на вложения')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Далее'}));await screen.findAllByText('Bob');expect(body('/history').after).toBe(4);fireEvent.click(screen.getByRole('button',{name:'Назад'}));await screen.findAllByText('Alice',{exact:true});expect(body('/history').after).toBeNull();expect(requests('/accept')).toHaveLength(0);
    expect(vi.mocked(fetch).mock.calls.every(([,init])=>init?.cache==='no-store'&&init?.credentials==='include')).toBe(true);
  });
  it('nonroot cannot select unmapped/internal archives or another server, and server switch clears visible results',async()=>{
    listing={archives:[{archive_id:'fixture-archive',state:'accepted',tables:['report','audit','member','internal_secret']}],migration_enabled:false};const r=render(<StaffTelegramArchiveHistory data={own} serverId='hitech'/>);await openHistory();expect(within(screen.getByLabelText('Раздел истории')).getAllByRole('option').map(o=>o.textContent)).toEqual(['Заявки и доказательства','Аудит действий']);expect(within(screen.getByLabelText('Сервер')).getAllByRole('option').map(o=>o.textContent)).toEqual(['Все доступные','HiTech']);fireEvent.click(screen.getByRole('button',{name:'Найти записи'}));await screen.findAllByText('Alice',{exact:true});r.rerender(<StaffTelegramArchiveHistory data={own} serverId='hitech-mobile'/>);await waitFor(()=>expect(screen.queryByText('Original report text')).toBeNull());expect(screen.queryByLabelText('Раздел истории')).toBeNull();
  });
  it('supports bounded scan continuation with zero matching rows and rejects backward/repeated cursors',()=>{
    expect(parseHistoryPage({archive_id:'a',table:'report',rows:[],next_after:10,tables:['report']},'a','report',20,'desc').next_after).toBe(10);
    expect(()=>parseHistoryPage({archive_id:'a',table:'report',rows:[],next_after:20,tables:['report']},'a','report',20,'desc')).toThrow();
  });
});
