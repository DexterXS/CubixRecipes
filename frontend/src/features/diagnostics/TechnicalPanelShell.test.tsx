import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {useState} from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {TechnicalPanelShell,type DiagnosticsSectionId} from './TechnicalPanelShell';
import {DiagnosticsAccessPanel} from './DiagnosticsAccessPanel';
vi.mock('../../auth/RankPolicyPanel',()=>({RankPolicyPanel:()=> <label>Черновик прав<input defaultValue="test"/></label>}));
afterEach(cleanup);
const sections=[
  {id:'overview' as const,label:'Обзор',description:'Состояние',visible:true},
  {id:'access' as const,label:'Доступ',description:'Роли',visible:true},
  {id:'logs' as const,label:'Логи',description:'События',visible:false},
];
function Shell({onWipe=()=>{}}:{onWipe?:()=>void}){
  const [active,setActive]=useState<DiagnosticsSectionId>('overview');
  return <TechnicalPanelShell title="Техническая панель" sections={sections} activeSection={active} wipeUpdateVisible wipeUpdateLabel="Обновление вайпа" wipeUpdateDescription="CSV" onSelectSection={setActive} onOpenWipeUpdate={onWipe}><input aria-label="Поле" defaultValue={active}/><div>{active}</div></TechnicalPanelShell>;
}
describe('compact technical navigation',()=>{
 it('starts closed, opens grouped navigation, switches panel and returns scroll to top',()=>{
   render(<Shell/>);
   const button=screen.getByLabelText('Разделы технической панели');
   const root=screen.getByLabelText('debug-workspace');
   expect(button.getAttribute('aria-expanded')).toBe('false');
   fireEvent.click(button);expect(root.className).toContain('debug-menu-open');
   expect(screen.queryByLabelText('debug-section-logs')).toBeNull();
   const scroll=within(root).getByRole('region',{name:'Обзор'});scroll.scrollTop=500;
   fireEvent.click(screen.getByLabelText('debug-section-access'));
   expect(button.getAttribute('aria-expanded')).toBe('false');
   expect(root.className).not.toContain('debug-menu-open');
   expect(screen.getByRole('region',{name:'Доступ'}).scrollTop).toBe(0);
   expect(screen.getByLabelText('debug-section-access').getAttribute('aria-current')).toBe('page');
 });
 it('closing the menu preserves typed content; wipe still opens the original action',()=>{
   const wipe=vi.fn();render(<Shell onWipe={wipe}/>);
   const input=screen.getByLabelText('Поле') as HTMLInputElement;
   fireEvent.change(input,{target:{value:'unsaved'}});
   const button=screen.getByLabelText('Разделы технической панели');fireEvent.click(button);
   fireEvent.keyDown(window,{key:'Escape'});
   expect(input.value).toBe('unsaved');expect(button.getAttribute('aria-expanded')).toBe('false');
   fireEvent.click(button);fireEvent.click(screen.getByLabelText('Обновление вайпа'));
   expect(wipe).toHaveBeenCalledOnce();expect(button.getAttribute('aria-expanded')).toBe('false');
 });
 it('access subnavigation keeps rank draft mounted and scrolls immediately',()=>{
   render(<div className="debug-content"><DiagnosticsAccessPanel usersContent={<input aria-label="Пользователь"/>} whitelistContent={<input aria-label="Список"/>}/></div>);
   const nav=screen.getByLabelText('Разделы управления доступом');
   const field=screen.getByLabelText('Черновик прав') as HTMLInputElement;
   expect(field.closest('section')?.getAttribute('data-tech-active')).toBe('false');
   const scroll=nav.closest<HTMLElement>('.debug-content')!;scroll.scrollTop=620;
   fireEvent.click(within(nav).getByText('Права ролей'));
   expect(field.closest('section')?.getAttribute('data-tech-active')).toBe('true');expect(scroll.scrollTop).toBe(0);
   fireEvent.change(field,{target:{value:'unsaved rank'}});
   fireEvent.click(within(nav).getByText('Whitelist'));fireEvent.click(within(nav).getByText('Права ролей'));
   expect(field.value).toBe('unsaved rank');
 });
});
