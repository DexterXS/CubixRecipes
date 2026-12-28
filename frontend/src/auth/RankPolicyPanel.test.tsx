import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {RankPolicyPanel} from './RankPolicyPanel';
import {can} from './permissions';
import {buildWorkspaceNavigation} from '../app/workspaceNavigation';
const call=vi.hoisted(()=>vi.fn());
vi.mock('../services/api/client',()=>({request:call,apiPath:(x:string)=>x}));
afterEach(cleanup);
describe('rank policy',()=>{
 it('changes one rank without implicitly changing another and saves a revision',async()=>{
   const p={revision:3,ranks:{default:'Игрок',helper:'Хелпер'},roles:{default:['tab:editor'],helper:['tab:commands']},tabs:{editor:'Крафты',commands:'Команды'},groups:{editor:{'templates:create':'Предлагать крафты'},commands:{'commands:edit':'Править команды'}}};
   call.mockReset().mockResolvedValueOnce(p).mockImplementationOnce(async(_path,init)=>({...p,revision:4,roles:JSON.parse(init.body).roles}));
   render(<RankPolicyPanel/>);await screen.findByText('Крафты');
   fireEvent.click(screen.getByLabelText('Предлагать крафты'));
   fireEvent.change(screen.getByLabelText('Звание'),{target:{value:'helper'}});
   expect((screen.getByLabelText('Предлагать крафты') as HTMLInputElement).checked).toBe(false);
   fireEvent.click(screen.getByLabelText('Править команды'));
   fireEvent.click(screen.getByText('Сохранить изменения'));
   await waitFor(()=>expect(call).toHaveBeenCalledTimes(2));
   const b=JSON.parse(call.mock.calls[1][1].body);
   expect(b.revision).toBe(3);expect(b.roles.default).toContain('templates:create');expect(b.roles.helper).toContain('commands:edit');
 });
 it('effective privileges override legacy rank and tab visibility',()=>{
   const user={id:1,email:'x@x.org',role:'admin' as const,is_root_admin:false,permissions:['tab:commands']};
   expect(can(user,'recipes:edit')).toBe(false);expect(can(user,'tab:commands')).toBe(true);
   const tabs=buildWorkspaceNavigation('ru',{canCreateTemplates:false,canEditRecipes:false,canManageCloudFiles:false,canManageTasks:false,canUseTechnicalPanel:false,allowedTabs:['commands']});
   expect(tabs.map(t=>t.id)).toEqual(['commands']);
 });
});

it('groups craft access without implicitly granting editor, create, or download permissions',async()=>{
  const p={revision:8,ranks:{default:'Игрок',helper:'Хелпер'},roles:{default:['tab:recipe','files:download'],helper:['tab:editor','templates:create']},tabs:{editor:'Крафты',recipe:'Черновики'},groups:{editor:{'templates:create':'Предлагать крафты'},recipe:{'templates:create':'Создавать / менять свои предложения','templates:edit':'Удалять чужие черновики','files:download':'Экспортировать .zs'}}};
  call.mockReset().mockResolvedValueOnce(p).mockImplementationOnce(async(_path,init)=>({...p,revision:9,roles:JSON.parse(init.body).roles}));
  render(<RankPolicyPanel/>);await screen.findByText('Крафты');
  expect((screen.getByLabelText('Редактор крафтов') as HTMLInputElement).checked).toBe(false);expect((screen.getByLabelText('Черновики') as HTMLInputElement).checked).toBe(true);
  expect(screen.getAllByLabelText('Создавать / менять свои предложения')).toHaveLength(1);
  fireEvent.click(screen.getByLabelText('Черновики'));fireEvent.click(screen.getByText('Сохранить изменения'));await waitFor(()=>expect(call).toHaveBeenCalledTimes(2));
  expect(JSON.parse(call.mock.calls[1][1].body).roles).toEqual({default:['files:download'],helper:['tab:editor','templates:create']});
});
