// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { UnifiedCubixVariants } from './UnifiedCubixVariants';
const api = vi.hoisted(() => ({ request:vi.fn() }));
vi.mock('../../services/api/client', () => ({ apiPath:(path:string)=>path, request:api.request }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); });
test('loads an active variant and saves a separate draft without patching activity', async () => {
 const active={id:'a',filePath:'crafts.zs',output:'<minecraft:stone>',source:'original',active:true};
 api.request.mockResolvedValueOnce({variants:[active]}).mockResolvedValueOnce({ok:true,variant:{...active,id:'draft',source:'new',active:false}});
 const open=vi.fn().mockResolvedValue(undefined);vi.spyOn(window,'confirm').mockReturnValue(true);
 render(<UnifiedCubixVariants onLoad={open} getDraft={()=>({output:active.output,source:'new'})} />);
 const details=screen.getByText('Сохранённые варианты CubixCraft').parentElement as HTMLDetailsElement;
 details.open=true;fireEvent(details,new Event('toggle',{bubbles:true}));
 await waitFor(()=>expect(screen.getByText('<minecraft:stone>')).toBeTruthy());
 fireEvent.click(screen.getByText('<minecraft:stone>'));await waitFor(()=>expect(open).toHaveBeenCalledWith(active));
 fireEvent.click(screen.getByText('Сохранить как новый черновик'));
 await waitFor(()=>expect(api.request).toHaveBeenLastCalledWith('/admin/cubixcraft-variants/draft',expect.objectContaining({method:'POST'})));
 await waitFor(()=>expect(screen.getByText('Копия сохранена как неактивный вариант. Исходный рецепт не изменён.')).toBeTruthy());
 expect(api.request).toHaveBeenCalledTimes(2);
});
