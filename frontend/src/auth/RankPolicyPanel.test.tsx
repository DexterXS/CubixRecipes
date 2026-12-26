import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {describe,it,expect,vi} from 'vitest';
import {RankPolicyPanel} from './RankPolicyPanel';
import {can} from './permissions';
import {buildWorkspaceNavigation} from '../app/workspaceNavigation';
const call=vi.hoisted(()=>vi.fn());
vi.mock('../services/api/client',()=>({request:call,apiPath:(x:string)=>x}));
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
