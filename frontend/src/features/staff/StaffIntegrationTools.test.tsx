import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import StaffIntegrationTools from './StaffIntegrationTools';
import {DiagnosticsConsolePanel} from '../diagnostics/DiagnosticsConsolePanel';
const json=(value:unknown)=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(async(url:RequestInfo|URL)=>String(url).endsWith('/source/preview')?json({configured:true,direct_enabled:true,valid:true,member_count:3,log_count:14,servers:{HiTech:2,'HiTech-Mobile':1}}):String(url).endsWith('/archive/status')?json({archives:[],migration_enabled:false}):json({batches:[],migration_enabled:false}))));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('Owner-only post-migration tools',()=>{
 it('renders nothing for nonroot, then collapsed tools without automatic requests for root',()=>{
  const view=render(<StaffIntegrationTools isRoot={false}/>);expect(screen.queryByLabelText('Интеграции персонала')).toBeNull();view.rerender(<StaffIntegrationTools isRoot/>);expect(screen.getByLabelText('Интеграции персонала')).toBeTruthy();for(const b of screen.getAllByRole('button'))expect(b.getAttribute('aria-expanded')).toBe('false');expect(screen.queryByRole('button',{name:'Загрузить архивы'})).toBeNull();expect(fetch).not.toHaveBeenCalled();
 });
 it('loads one tool only on explicit action, keeps migration disabled and read-only accepted archive visible',async()=>{
  render(<StaffIntegrationTools isRoot/>);fireEvent.click(screen.getByRole('button',{name:/Прямое чтение таблицы Проверка/}));expect(fetch).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Проверить прямое чтение таблицы'}));await screen.findByText('Прямое чтение проверено');
  fireEvent.click(screen.getByRole('button',{name:/Старые привязки Telegram Исторические/}));expect(screen.queryByText('Прямое чтение проверено')).toBeNull();expect(screen.getByRole('button',{name:'Загрузить пакеты'})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Загрузить пакеты'}));await screen.findByText('Разрешение миграции выключено');
  fireEvent.click(screen.getByRole('button',{name:/Полный архив Telegram Контрольные/}));fireEvent.click(screen.getByRole('button',{name:'Загрузить архивы'}));await screen.findByText('Приём архива отключён');expect(vi.mocked(fetch).mock.calls).toHaveLength(3);expect(vi.mocked(fetch).mock.calls.map(([url])=>String(url).split('/telegram/')[1])).toEqual(['source/preview','migration/staged','archive/status']);
 });
 it('search deep-link opens correct tool without any read, manual revisit collapses, root revocation removes it',async()=>{
  const staff=(request?:{view?:string;revision:number})=><StaffIntegrationTools isRoot navRequest={request}/>;
  const view=render(<DiagnosticsConsolePanel status={<div>Health</div>} logs={<div>Logs</div>} staff={staff} navRequest={{view:'staff-archive',revision:1}}/>);
  expect(await screen.findByRole('button',{name:'Загрузить архивы'})).toBeTruthy();expect(fetch).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Состояние'}));expect(screen.queryByRole('button',{name:'Загрузить архивы'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Персонал'}));expect(screen.queryByRole('button',{name:'Загрузить архивы'})).toBeNull();
  view.rerender(<DiagnosticsConsolePanel status={<div>Health</div>} logs={<div>Logs</div>} staff={staff} navRequest={{view:'staff-source',revision:2}}/>);await waitFor(()=>expect(screen.getByRole('button',{name:'Проверить прямое чтение таблицы'})).toBeTruthy());expect(fetch).not.toHaveBeenCalled();
  view.rerender(<DiagnosticsConsolePanel status={<div>Health</div>} logs={<div>Logs</div>} navRequest={{view:'staff-source',revision:2}}/>);expect(screen.queryByRole('button',{name:'Персонал'})).toBeNull();expect(screen.queryByRole('button',{name:'Проверить прямое чтение таблицы'})).toBeNull();expect(screen.getByText('Health')).toBeTruthy();
 });
});
