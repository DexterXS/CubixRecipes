// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { UnifiedCubixVariants } from './UnifiedCubixVariants';
const api = vi.hoisted(() => ({ request:vi.fn(), requestBlob:vi.fn() }));
vi.mock('../../services/api/client', () => ({ apiPath:(path:string)=>path, request:api.request, requestBlob:api.requestBlob }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });
test('loads an active variant and saves a separate draft without patching activity', async () => {
 const active={id:'a',filePath:'crafts.zs',output:'<minecraft:stone>',source:'original',active:true};
 api.request.mockResolvedValueOnce({variants:[active]}).mockResolvedValueOnce({files:[]}).mockResolvedValueOnce({ok:true,variant:{...active,id:'draft',source:'new',active:false}});
 const open=vi.fn().mockResolvedValue(undefined);vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<UnifiedCubixVariants onLoad={open} getDraft={()=>({output:active.output,source:'new'})} />);
 const details=screen.getByText('Сохранённые варианты CubixCraft').parentElement as HTMLDetailsElement;
 details.open=true;fireEvent(details,new Event('toggle',{bubbles:true}));
 await waitFor(()=>expect(screen.getByText('<minecraft:stone>')).toBeTruthy());
 fireEvent.click(screen.getByText('<minecraft:stone>'));await waitFor(()=>expect(open).toHaveBeenCalledWith(active));
 fireEvent.click(screen.getByText('Сохранить как новый черновик'));
 await waitFor(()=>expect(api.request).toHaveBeenLastCalledWith('/admin/cubixcraft-variants/draft',expect.objectContaining({method:'POST'})));
 await waitFor(()=>expect(screen.getByText('Копия сохранена как неактивный вариант. Исходный рецепт не изменён.')).toBeTruthy());
 expect(api.request).toHaveBeenCalledTimes(3);
});

test('activates and deletes a tracked variant through explicit controls', async () => {
 const active={id:'a',filePath:'crafts.zs',output:'<minecraft:stone>',source:'original',active:true};
 api.request.mockResolvedValueOnce({variants:[active]}).mockResolvedValueOnce({files:[]})
   .mockResolvedValueOnce({ok:true,variant:{...active,active:false}})
   .mockResolvedValueOnce({ok:true});
 vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<UnifiedCubixVariants onLoad={vi.fn()} getDraft={()=>null} />);
 const details=screen.getByText('Сохранённые варианты CubixCraft').parentElement as HTMLDetailsElement;
 details.open=true; fireEvent(details,new Event('toggle',{bubbles:true}));
 await waitFor(()=>expect(screen.getByText('<minecraft:stone>')).toBeTruthy());
 fireEvent.click(screen.getByText('Выкл.'));
 await waitFor(()=>expect(screen.getByText('Вариант деактивирован.')).toBeTruthy());
 fireEvent.click(screen.getByRole('button',{name:'Удалить <minecraft:stone>'}));
 await waitFor(()=>expect(screen.getByText('Вариант удалён из списка.')).toBeTruthy());
 expect(api.request).toHaveBeenCalledWith('/admin/cubixcraft-variants/a',expect.objectContaining({method:'DELETE'}));
});

test('publishes freshly loaded active variants, preserving unrelated recipes and preferred marker', async () => {
 const file = 'crafts.zs';
 const old = 'mods.cubixcraft.Astral.addRecipe("common", <demo:old>, [[<demo:in>]]);';
 const ordinary = 'recipes.addShaped(<demo:other>, [[<demo:in>]]);';
 const updated = 'mods.cubixcraft.Astral.addRecipe("common", <demo:new> * 4, [[<demo:in>]]);';
 const initial = {id:'old',filePath:file,output:'<demo:old>',source:old,active:true};
 const fresh = {...initial,id:'new',output:'<demo:new>',source:updated,preferred:true};
 api.request.mockResolvedValueOnce({variants:[initial]}).mockResolvedValueOnce({files:[{path:file,name:file}]})
  .mockResolvedValueOnce({variants:[fresh]}).mockResolvedValueOnce({ok:true,path:file});
 api.requestBlob.mockResolvedValueOnce({blob:{text:async()=>ordinary+'\n'+old+'\n'},filename:file});
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<UnifiedCubixVariants onLoad={vi.fn()} getDraft={()=>null} />);
 const details=screen.getByText('Сохранённые варианты CubixCraft').parentElement as HTMLDetailsElement;
 details.open=true;fireEvent(details,new Event('toggle',{bubbles:true}));
 await waitFor(()=>expect(screen.getByText('<demo:old>')).toBeTruthy());
 fireEvent.change(screen.getByLabelText('Файл вариантов CubixCraft'),{target:{value:file}});
 fireEvent.click(screen.getByText('Опубликовать активные'));
 await waitFor(()=>expect(screen.getByText(/Опубликовано: 1/)).toBeTruthy());
 expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Заменить 1 опубликованных рецептов на 1 активных'));
 const publish=api.request.mock.calls.find(([path])=>path==='/admin/zs-cloud/files/upload')!;
 const body=JSON.parse(publish[1].body);
 expect(body.text).toContain(ordinary);
 expect(body.text).toContain('// CubixRecipes:preferred\n'+updated);
 expect(body.text).not.toContain(old);
});

test('rejects publishing a cloud file with no registered variants', async () => {
 api.request.mockResolvedValueOnce({variants:[]}).mockResolvedValueOnce({files:[{path:'crafts.zs',name:'crafts.zs'}]})
  .mockResolvedValueOnce({variants:[]});
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<UnifiedCubixVariants onLoad={vi.fn()} getDraft={()=>null} />);
 const details=screen.getByText('Сохранённые варианты CubixCraft').parentElement as HTMLDetailsElement;
 details.open=true;fireEvent(details,new Event('toggle',{bubbles:true}));
 await waitFor(()=>expect(screen.getByRole('option',{name:'crafts.zs'})).toBeTruthy());
 fireEvent.change(screen.getByLabelText('Файл вариантов CubixCraft'),{target:{value:'crafts.zs'}});
 fireEvent.click(screen.getByText('Опубликовать активные'));
 await waitFor(()=>expect(screen.getByText(/Сначала импортируй этот/)).toBeTruthy());
 expect(confirm).not.toHaveBeenCalled();
 expect(api.requestBlob).not.toHaveBeenCalled();
 expect(api.request.mock.calls.some(([path])=>path==='/admin/zs-cloud/files/upload')).toBe(false);
});
