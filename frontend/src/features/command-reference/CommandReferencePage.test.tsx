import { fireEvent,render,screen,waitFor,within } from '@testing-library/react';
import { afterEach, beforeEach,describe,expect,it,vi } from 'vitest';
import { CommandReferencePage } from './CommandReferencePage';
import { blankEntry, type CommandCatalog } from './commandReferenceModel';
import * as api from './commandReferenceApi';
vi.mock('./commandReferenceApi');
const entry={...blankEntry(),id:'cmd-1',command:'/example create <registryName>',description:'Создать набор',category:'F4',examples:['/example create Food'],exampleWarnings:['/example create Food'],sources:['Старый справочник'],status:'documented' as const};
const catalog:CommandCatalog={schemaVersion:1,revision:0,updatedAt:null,entries:[entry,{...entry,id:'cmd-2',command:'/old',status:'archive'}],audit:{rawRows:2}};
beforeEach(()=>{localStorage.clear();vi.mocked(api.loadCommandCatalog).mockResolvedValue(catalog);vi.mocked(api.changeCommandCatalog).mockResolvedValue({...catalog,revision:1});});
afterEach(()=>vi.clearAllMocks());
describe('CommandReferencePage',()=>{
 it('opens the details and finds a historical example',async()=>{
   render(<CommandReferencePage canEdit={false} userKey="test"/>);
   await screen.findByText('/example create <registryName>');
   expect(screen.queryByText('/old')).toBeNull();
   fireEvent.change(screen.getByPlaceholderText('Команда, мод, действие, аргумент…'),{target:{value:'Food'}});
   fireEvent.click(screen.getByRole('button',{name:'Подробнее'}));
   expect(await screen.findByText('/example create Food')).toBeTruthy();
   expect(screen.queryByRole('button',{name:'Редактировать'})).toBeNull();
   expect(screen.getByText('Внутреннее имя объекта в реестре.')).toBeTruthy();
 });
 it('adds a card with multiline examples and cloud revision',async()=>{
   render(<CommandReferencePage canEdit userKey="test"/>);
   await screen.findByText('/example create <registryName>');
   fireEvent.click(screen.getByRole('button',{name:'+ Команда'}));
   fireEvent.change(screen.getByLabelText('Команда или шаблон'),{target:{value:'/new help'}});
   fireEvent.change(screen.getByLabelText('Что делает'),{target:{value:'Справка'}});
   fireEvent.change(screen.getByLabelText('Раздел',{selector:'input'}),{target:{value:'Новый'}});
   fireEvent.change(screen.getByLabelText('Примеры (один на строку)'),{target:{value:'/new help a\n/new help b'}});
   fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
   await waitFor(()=>expect(api.changeCommandCatalog).toHaveBeenCalledWith(0,'upsert',expect.objectContaining({command:'/new help',examples:['/new help a','/new help b']})));
   expect(await screen.findByText('Сохранено в облаке · ревизия 1')).toBeTruthy();
 });
});
