import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { afterEach,beforeEach,expect,test,vi } from 'vitest';
import type { ResourceProfile } from '../../services/api/resourceCatalog';
import { ResourceAnnotationDialog } from './ResourceAnnotationDialog';
import { updateResourceAnnotation } from '../../services/api/resourceCatalog';
vi.mock('../../services/api/resourceCatalog',()=>({updateResourceAnnotation:vi.fn()}));
const profile:ResourceProfile={
  item:{raw:'<Avaritia:Dire_Crafting>',name:'Невероятный верстак',display_ru:'Невероятный верстак',display_en:'Dire Crafting Table',mod:'Avaritia',meta:0,registry:'Avaritia:Dire_Crafting',ore_groups:[],has_icon:true,icon_url:null,mod_profile:{id:'Avaritia',domain:'crafting',family:'avaritia',relation:'base',parent_mods:[],related_mods:[],source:'curated'}},
  global:{category:'machine',material:'wood',form:'workbench',colors:['cyan'],roles:['crafting_machine','recipe_ingredient'],purpose:'Устройство для создания рецептов',rarity:null,tags:['category:machine','display_shade:dark_cyan','role:crafting_machine','my_tag'],provenance:{},appearance:{source:'nei_icon_fallback',palette:[{color:'cyan',shade:'dark_cyan',hex:'#223f44',share:.7}]}},
  local:{price:{status:'installed',price:500},recipe_counts:{produced:0,used:4},produced_by:[],used_in:[],notes:'Старая заметка'},
  annotation:{revision:7,tags:['my_tag'],purpose:null,local_notes:'Старая заметка',rarity:null,color:null,form:null,category:null,material:null,roles:null}
};
const onSaved=vi.fn(),onClose=vi.fn(),onReload=vi.fn();
const props={serverId:'hitech',profile,onSaved,onClose,onReload};
beforeEach(()=>{vi.clearAllMocks();vi.mocked(updateResourceAnnotation).mockResolvedValue(profile);});afterEach(cleanup);
const field=(label:string)=>screen.getByLabelText(label) as HTMLInputElement|HTMLTextAreaElement;

test('loads effective metadata, read-only visual context, and distinguishes manual tags and unknown rarity',()=>{
  render(<ResourceAnnotationDialog {...props}/>);
  expect(field('Назначение').value).toBe('Устройство для создания рецептов');expect(field('Категория').value).toBe('machine');
  expect(field('Материал').value).toBe('wood');expect(field('Форма').value).toBe('workbench');expect(field('Цвет').value).toBe('cyan');
  expect(field('Роли (через запятую)').value).toBe('crafting_machine, recipe_ingredient');expect(field('Редкость').value).toBe('');
  expect(field('Ярлыки (через запятую)').value).toBe('my_tag');expect(screen.getByText('Автоматические ярлыки · 3')).toBeTruthy();
  expect(screen.getByText('70%')).toBeTruthy();expect(screen.getByText('Мин. цена: 500 куб / шт.')).toBeTruthy();
});
test('only changed fields are patched, and automatic values never turn into manual annotations',async()=>{
  render(<ResourceAnnotationDialog {...props}/>);
  fireEvent.change(field('Заметка для текущего сервера'),{target:{value:'Новая заметка'}});
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(onSaved).toHaveBeenCalled());
  expect(vi.mocked(updateResourceAnnotation).mock.calls[0][1]).toEqual({raw:profile.item.raw,expected_revision:7,tags:['my_tag'],local_notes:'Новая заметка'});
});
test('explicit reset clears overridden field and keeps unchanged roles + tags; revision is pinned on reopening',async()=>{
  const custom={...profile,annotation:{...profile.annotation,category:'custom',roles:['manual_role']},global:{...profile.global,category:'custom',roles:['manual_role','recipe_ingredient']}};
  const view=render(<ResourceAnnotationDialog {...props} profile={custom}/>);
  expect(field('Категория').value).toBe('custom');expect(field('Роли (через запятую)').value).toBe('manual_role');
  fireEvent.click(screen.getByRole('button',{name:'Вернуть авто: category'}));
  expect(field('Категория').value).toBe('');
  view.rerender(<ResourceAnnotationDialog {...props} profile={{...custom,annotation:{...custom.annotation,revision:8}}}/>);
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(onSaved).toHaveBeenCalled());
  expect(vi.mocked(updateResourceAnnotation).mock.calls[0][1]).toEqual({raw:profile.item.raw,expected_revision:7,tags:['my_tag'],category:null});
});
test('save without changes closes without touching backend; explicit pin creates only one override',async()=>{
  const view=render(<ResourceAnnotationDialog {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));expect(onClose).toHaveBeenCalled();expect(updateResourceAnnotation).not.toHaveBeenCalled();
  view.unmount();render(<ResourceAnnotationDialog {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'Закрепить значение: material'}));fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(updateResourceAnnotation).toHaveBeenCalled());
  expect(vi.mocked(updateResourceAnnotation).mock.calls[0][1]).toEqual({raw:profile.item.raw,expected_revision:7,tags:['my_tag'],material:'wood'});
});


test('shows progression as read-only and never includes it in an annotation patch',async()=>{
  const withStage:ResourceProfile={...profile,global:{...profile.global,progression:{stage:6,stage_id:'endgame',label:'Эндгейм',confidence:'medium',confidence_score:.75,reasons:['Технологическая цепочка'],limitations:['Часть рецептов недоступна']}}};
  render(<ResourceAnnotationDialog {...props} profile={withStage}/>);
  expect(screen.getByText('Этап 6 · Эндгейм')).toBeTruthy();
  expect(screen.getByText('Уверенность: Средняя · 75%')).toBeTruthy();
  fireEvent.click(screen.getByText(/Почему такой этап/));
  expect(screen.getByText('Технологическая цепочка')).toBeTruthy();
  expect(screen.getByText('Часть рецептов недоступна')).toBeTruthy();
  fireEvent.change(field('Назначение'),{target:{value:'Изменено'}});
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(updateResourceAnnotation).toHaveBeenCalled());
  expect(vi.mocked(updateResourceAnnotation).mock.calls[0][1]).not.toHaveProperty('progression');
});
