import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Nei3DSourceProvider,useNei3DSource} from './Nei3DSourceProvider';
import {request} from '../api/client';
vi.mock('../api/client',()=>({apiPath:(p:string)=>'/api'+p,request:vi.fn()}));
vi.mock('../../config/runtime',()=>({apiPath:(p:string)=>'/api'+p,appEntryPath:()=>'/'}));
const version='a'.repeat(24);
function Surface({name}:{name:string}){const source=useNei3DSource();return <span>{name}:{source.lookup?.modelKey('<test:item>')??'legacy'}</span>}
function Controls(){const source=useNei3DSource();return <><button onClick={()=>source.activate(version)}>3D</button><button onClick={source.disable}>legacy</button><button onClick={()=>source.openModel('<test:item>')}>view</button></>}
function App({server='hitech',enabled=true}:{server?:string;enabled?:boolean}){return <Nei3DSourceProvider key={server+enabled} serverId={server} enabled={enabled}><Controls/><Surface name="NEI"/><Surface name="craft"/><Surface name="catalog"/></Nei3DSourceProvider>}
describe('session-wide source',()=>{
 beforeEach(()=>{vi.clearAllMocks();vi.mocked(request).mockImplementation(async p=>p.endsWith('/active')?{version:null,mode:'legacy'}:p.includes('icon-index')?{version,pages:[['icons/test.png',48,48]],rows:[['<test:item>',1,0,0,0,48,0]]}:{name:'Item',model:{kind:'runtime_mesh'}})});
 afterEach(cleanup);
 it('switches all surfaces together, opens model on demand and returns to legacy',async()=>{
  render(<App/>);expect(screen.getByText('NEI:legacy')).toBeTruthy();expect(vi.mocked(request).mock.calls.every(([p])=>p.endsWith('/active'))).toBe(true);fireEvent.click(screen.getByText('3D'));
  expect(await screen.findByText('NEI:1')).toBeTruthy();expect(screen.getByText('craft:1')).toBeTruthy();expect(screen.getByText('catalog:1')).toBeTruthy();expect(vi.mocked(request).mock.calls.filter(([p])=>p.includes('icon-index')).length).toBe(1);
  fireEvent.click(screen.getByText('view'));expect(await screen.findByRole('dialog')).toBeTruthy();await waitFor(()=>expect(vi.mocked(request).mock.calls.some(([p])=>p.includes('/items/1'))).toBe(true));
  fireEvent.click(screen.getByText('legacy'));expect(screen.getByText('NEI:legacy')).toBeTruthy();expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('scope and revocation clear private data and deny requests',async()=>{
  const r=render(<App/>);fireEvent.click(screen.getByText('3D'));await screen.findByText('NEI:1');r.rerender(<App server="mobile"/>);expect(screen.getByText('NEI:legacy')).toBeTruthy();r.rerender(<App server="mobile" enabled={false}/>);vi.clearAllMocks();fireEvent.click(screen.getByText('3D'));expect(vi.mocked(request).mock.calls.every(([p])=>!p.includes('/admin/'))).toBe(true);expect(screen.getByText('craft:legacy')).toBeTruthy();
 });
});

it('loads only the published source automatically for ordinary users and uses public model URLs',async()=>{
 vi.clearAllMocks();vi.mocked(request).mockImplementation(async p=>p.endsWith('/active')?{version,mode:'3d'}:p.includes('/icon-index')?{version,pages:[['icons/test.png',48,48]],rows:[['<test:item>',1,0,0,0,48,0]]}:{name:'Item',model:{kind:'runtime_mesh'}});
 render(<App enabled={false}/>);await screen.findByText('NEI:1');expect(screen.getByText('craft:1')).toBeTruthy();fireEvent.click(screen.getByText('view'));await screen.findByRole('dialog');await waitFor(()=>expect(vi.mocked(request).mock.calls.some(([p])=>p.includes('/nei3d/items/1'))).toBe(true));
 expect(vi.mocked(request).mock.calls.every(([p])=>!p.includes('/admin/'))).toBe(true);
 cleanup();
});
