import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {DiagnosticsOverviewPanel} from './DiagnosticsOverviewPanel';
afterEach(cleanup);
describe('compact diagnostic report',()=>{
 it('exposes health and recipe counts without copying arbitrary API messages or raw user data',async()=>{
   const writeText=vi.fn().mockResolvedValue(undefined);
   Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true});
   render(<DiagnosticsOverviewPanel status="Some user-specific message" backendAvailable lastApiStatus="private path" lastParseResult="parsed"
      debugActive={false} textureLoadState="idle" iconsResolved={5} iconTotal={10} draftCount={3} recipeType="shaped"
      bindingMode="fixed" summary="3×3" filledCells={4} nullCells={5} unresolvedCells={1} outputIconFound/>);
   expect(screen.getByText('Доступен')).toBeTruthy();
   fireEvent.click(screen.getByRole('button',{name:'Копировать отчёт'}));
   await waitFor(()=>expect(writeText).toHaveBeenCalledOnce());
   const raw=writeText.mock.calls[0][0];const parsed=JSON.parse(raw);
   expect(parsed.recipe.unresolved).toBe(1);expect(parsed.catalog.icons).toBe(5);
   expect(raw).not.toContain('private path');expect(raw).not.toContain('Some user-specific message');
 });
 it('read-only tech access shows safe status without report controls or recipe details',()=>{
   render(<DiagnosticsOverviewPanel status="private message" backendAvailable lastApiStatus="private path" lastParseResult="parsed" debugActive={false}
      textureLoadState="idle" iconsResolved={5} iconTotal={10} draftCount={3} recipeType="shaped" bindingMode="fixed" summary="3×3" filledCells={4} nullCells={5} unresolvedCells={1} outputIconFound showDetails={false}/>);
   expect(screen.getAllByText('Доступен').length).toBeGreaterThan(0);
   expect(screen.queryByText('private path')).toBeNull();expect(screen.queryByRole('button',{name:'Копировать отчёт'})).toBeNull();
 });
});
