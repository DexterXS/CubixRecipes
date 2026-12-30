import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {CatalogMaintenancePanel} from './CatalogMaintenancePanel';
import {request} from '../../services/api/client';
import {Nei3DSourceProvider,useNei3DSource} from '../../services/atlas/Nei3DSourceProvider';

vi.mock('../../services/api/client',()=>({apiPath:(p:string)=>'/api'+p,request:vi.fn()}));
vi.mock('../../config/runtime',()=>({appEntryPath:()=>'/',apiPath:(p:string)=>'/api'+p}));
const version={version:'a'.repeat(24),pack:'HiTech',created_at:'2026-12-30',size:10,items:1,with_model:1,structures:0,visibility:'admin_preview'};
const props={atlases:()=> <div>Legacy atlas</div>,aliases:()=> <div>Aliases</div>,ore:()=> <div>Ore</div>,onImport:()=>{}};
describe('parallel 3D NEI technical preview',()=>{
 afterEach(cleanup);
 beforeEach(()=>{vi.clearAllMocks();vi.mocked(request).mockImplementation(async(path:string)=>{
    if(path.endsWith('/active'))return {version:null,mode:'legacy'};
    if(path.endsWith('/versions'))return {versions:[version],active_version:null};
    if(path.includes('/icon-index?'))return {version:version.version,pages:[['icons/test.png',48,48]],rows:[['<mod:machine>',1,0,0,0,48,0]]};
    if(path.includes('/items?'))return {total:1,items:[{key:1,id:'mod:machine',name:'Machine',meta:0,numeric:3,asset:0,icon:null,model_kind:'runtime_mesh'}]};
    if(path.includes('/items/1'))return {key:1,id:'mod:machine',name:'Machine',meta:0,numeric:3,asset:0,icon:null,model_kind:'runtime_mesh',snbt:'{id:3s}',model:{kind:'runtime_mesh',model:'models/m.json'}};
    throw Error('unexpected '+path);
 })});
 it('leaves legacy active and does not request the preview for a lower rank',()=>{
   render(<CatalogMaintenancePanel {...props} serverId="hitech" canPreview3D={false}/>);
   expect(screen.getByText('Атласы и Модели')).toBeTruthy();expect(screen.getByText('Legacy atlas')).toBeTruthy();
   expect(screen.queryByRole('button',{name:'3D NEI · тест'})).toBeNull();expect(request).not.toHaveBeenCalled();
 });
 it('switches locally to protected experimental source and opens a model only on selection',async()=>{
   const r=render(<CatalogMaintenancePanel {...props} serverId="hitech" canPreview3D/>);
   expect(screen.getByText('Legacy atlas')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'3D NEI · тест'}));
   expect(screen.queryByText('Legacy atlas')).toBeNull();expect(await screen.findByText('3D NEI · эксперимент')).toBeTruthy();
   const item=await screen.findByRole('button',{name:'Machine mod:machine 0'});
   expect(vi.mocked(request).mock.calls.some(([p])=>p.includes('/items/1'))).toBe(false);
   fireEvent.click(item);await waitFor(()=>expect(vi.mocked(request).mock.calls.some(([p])=>p.includes('/items/1'))).toBe(true));
   expect(await screen.findByTitle('Просмотр 3D-модели')).toBeTruthy();
   r.rerender(<CatalogMaintenancePanel {...props} serverId="mobile" canPreview3D/>);
   await waitFor(()=>expect(screen.getByText('Legacy atlas')).toBeTruthy());
   expect(screen.queryByText('3D NEI · эксперимент')).toBeNull();
 });
});

function OtherSurface(){const source=useNei3DSource();return <span>{source.lookup?.modelKey('<mod:machine>')===1?'Craft: 3D':'Craft: legacy'}</span>}
it('technical toggle changes the shared source while navigating to another section',async()=>{
 render(<Nei3DSourceProvider serverId="hitech" enabled><CatalogMaintenancePanel {...props} serverId="hitech" canPreview3D/><OtherSurface/></Nei3DSourceProvider>);
 expect(screen.getByText('Craft: legacy')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'3D NEI · тест'}));
 expect(await screen.findByText('Craft: 3D')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Регистр ID'}));expect(screen.getByText('Aliases')).toBeTruthy();expect(screen.getByText('Craft: 3D')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Атласы и Модели'}));fireEvent.click(screen.getByRole('button',{name:'Текущая логика'}));expect(screen.getByText('Craft: legacy')).toBeTruthy();
 cleanup();
});


it('owner confirms the exact selected archive before publication',async()=>{
 let active:string|null=null;
 vi.mocked(request).mockImplementation(async(path:string,options?:RequestInit)=>{
   if(path.endsWith('/active'))return {version:active,mode:active?'3d':'legacy'};
   if(path.endsWith('/versions'))return {versions:[{...version,visibility:active?'active':'admin_preview'}],active_version:active};
   if(path.includes('/icon-index?'))return {version:version.version,pages:[['icons/test.png',48,48]],rows:[['<mod:machine>',1,0,0,0,48,0]]};
   if(path.endsWith('/publish')){const payload=JSON.parse(String(options?.body));expect(payload).toEqual({version:version.version,expected_active:null,confirmed:true});active=version.version;return {active_version:active,mode:'3d'}};
   if(path.includes('/items?'))return {total:0,items:[]};throw Error('unexpected '+path);
 });
 render(<Nei3DSourceProvider serverId="hitech" enabled canPublish><CatalogMaintenancePanel {...props} serverId="hitech" canPreview3D/></Nei3DSourceProvider>);
 fireEvent.click(screen.getByRole('button',{name:'3D NEI · тест'}));fireEvent.click(await screen.findByRole('button',{name:'Сделать основной для всех'}));
 expect(vi.mocked(request).mock.calls.some(([p])=>p.endsWith('/publish'))).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Подтвердить переключение'}));await screen.findByRole('button',{name:'Основной 3D NEI'});expect(active).toBe(version.version);cleanup();
});

it('owner can permanently delete only the selected closed version after confirmation',async()=>{
 const active={...version,version:'b'.repeat(24),visibility:'active'};
 let versions=[active,version];
 vi.mocked(request).mockImplementation(async(path:string,options?:RequestInit)=>{
   if(path.endsWith('/active'))return {version:active.version,mode:'3d'};
   if(path.endsWith('/versions'))return {versions,active_version:active.version};
   if(path.includes('/icon-index?')){const v=new URL(path,'http://fixture').searchParams.get('version');return {version:v,pages:[['icons/test.png',48,48]],rows:[['<mod:machine>',1,0,0,0,48,0]]}}
   if(path.includes('/items?'))return {total:0,items:[]};
   if(path.endsWith('/versions/'+version.version+'/delete')){
     expect(JSON.parse(String(options?.body))).toEqual({expected_active:active.version,confirmed:true});
     versions=[active];return {deleted_version:version.version,archive_bytes:10,active_version:active.version};
   }
   throw Error('unexpected '+path);
 });
 render(<Nei3DSourceProvider serverId="hitech" enabled canPublish><CatalogMaintenancePanel {...props} serverId="hitech" canPreview3D/></Nei3DSourceProvider>);
 fireEvent.click(screen.getByRole('button',{name:'3D NEI · тест'}));
 const select=await screen.findByRole('combobox',{name:'Тестовая версия'});
 await waitFor(()=>expect((select as HTMLSelectElement).options.length).toBe(2));
 fireEvent.change(select,{target:{value:active.version}});
 expect(screen.queryByRole('button',{name:'Удалить версию'})).toBeNull();
 fireEvent.change(select,{target:{value:version.version}});
 fireEvent.click(await screen.findByRole('button',{name:'Удалить версию'}));
 expect(screen.getByRole('alertdialog',{name:'Подтверждение удаления версии'}).textContent).toContain('aaaaaaaa');
 expect(vi.mocked(request).mock.calls.some(([p])=>p.endsWith('/delete'))).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Отмена удаления'}));
 expect(screen.queryByRole('button',{name:'Удалить окончательно'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Удалить версию'}));
 fireEvent.click(screen.getByRole('button',{name:'Удалить окончательно'}));
 await waitFor(()=>expect((select as HTMLSelectElement).options.length).toBe(1));
 expect((select as HTMLSelectElement).value).toBe(active.version);
 expect(screen.queryByRole('button',{name:'Удалить версию'})).toBeNull();
 cleanup();
});
