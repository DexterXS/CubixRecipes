import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecipeDraftTemplate } from '../../types';
import { getDraftAlternatives, updateDraftAlternatives, type DraftAlternativesReport } from '../../services/api/draftAlternatives';
import { DraftAlternativesPanel } from './DraftAlternativesPanel';

vi.mock('../../services/api/draftAlternatives', () => ({
  getDraftAlternatives: vi.fn(),
  updateDraftAlternatives: vi.fn()
}));
const draft = { id:'d1', updatedAt:7, outputRaw:'<minecraft:stone>', sourceText:'new recipe' } as RecipeDraftTemplate;
const report: DraftAlternativesReport = {
  draft_id:'d1',updated_at:7,output_raw:draft.outputRaw,excluded_ids:[],stale_ids:[],
  coverage:'partial',notes:[],complete:false,sources:[],legacy_removal:false,can_edit:true,
  rows:[
    {id:'exact',station:'crafting',recipe_type:'ct_shaped',scope:'exact_matrix',removable:true,reason:null,
      statement:'recipes.removeShaped(<minecraft:stone>, [[<minecraft:dirt>]]);',matrix:[['<minecraft:dirt>']],
      sources:[{kind:'indexed',id:'s1',label:'old.zs:10',details_available:true}]},
    {id:'opaque',station:'unknown',recipe_type:'unsupported',scope:'unavailable',removable:false,reason:'Нет матрицы',
      statement:null,matrix:null,sources:[{kind:'native',id:'s2',label:'legacy handler',details_available:false}]}
  ]
};
beforeEach(()=>{ vi.clearAllMocks();vi.mocked(getDraftAlternatives).mockResolvedValue(report); });
afterEach(cleanup);

test('collapsed by default, keeps all recipes by default, disables opaque rows and saves exact IDs using CAS',async()=>{
  const onUpdated=vi.fn();
  const onPending=vi.fn();
  const next={...report,updated_at:8,excluded_ids:['exact']};
  vi.mocked(updateDraftAlternatives).mockResolvedValue({template:{...draft,updatedAt:8,alternativeExclusions:['exact']},alternatives:next});
  vi.mocked(getDraftAlternatives).mockResolvedValueOnce(report).mockResolvedValue(next);
  function Fixture(){
    const [current,setCurrent]=useState(draft);
    return <DraftAlternativesPanel draft={current} scope="u:pc" onPending={onPending} onUpdated={(d,s)=>{onUpdated(d,s);setCurrent(d)}}/>;
  }
  render(<Fixture/>);
  const title=await screen.findByText('Альтернативные крафты');
  expect(title.closest('details')?.open).toBe(false);
  fireEvent.click(title.closest('summary')!);
  const exact=screen.getByLabelText('Сохранить старый крафт exact') as HTMLInputElement;
  const opaque=screen.getByLabelText('Сохранить старый крафт opaque') as HTMLInputElement;
  expect(exact.checked).toBe(true);
  expect(opaque.checked).toBe(true);
  expect(opaque.disabled).toBe(true);
  expect(screen.getByText('Нет матрицы')).toBeTruthy();
  expect(screen.getByText(report.rows[0].statement!)).toBeTruthy();
  fireEvent.click(exact);
  await waitFor(()=>expect(onUpdated).toHaveBeenCalledWith(expect.objectContaining({updatedAt:8,alternativeExclusions:['exact']}),'u:pc'));
  expect(vi.mocked(updateDraftAlternatives)).toHaveBeenCalledWith('d1',7,['exact']);
  expect(onPending.mock.calls).toEqual([['d1','u:pc',true],['d1','u:pc',false]]);
  await waitFor(()=>expect((screen.getByLabelText('Сохранить старый крафт exact') as HTMLInputElement).checked).toBe(false));
});

test('missing alternatives empty state is honest about incomplete coverage; local recovery never requests backend',async()=>{
  vi.mocked(getDraftAlternatives).mockResolvedValue({...report,rows:[]});
  const first=render(<DraftAlternativesPanel draft={draft} scope="u:pc" onUpdated={vi.fn()}/>);
  expect(await screen.findByText('Нет альтернативных крафтов в доступных данных (покрытие неполное).')).toBeTruthy();
  first.unmount();vi.clearAllMocks();
  render(<DraftAlternativesPanel draft={{...draft,localOnly:true}} scope="u:pc" onUpdated={vi.fn()}/>);
  expect(screen.getByText(/локальный черновик не синхронизирован/)).toBeTruthy();
  expect(getDraftAlternatives).not.toHaveBeenCalled();
});

test('a stale or rejected change does not invent an exclusion and requires a fresh list',async()=>{
  vi.mocked(updateDraftAlternatives).mockRejectedValue(new Error('Версия устарела'));
  const onUpdated=vi.fn();
  const onReload=vi.fn();
  render(<DraftAlternativesPanel draft={draft} scope="u:pc" onUpdated={onUpdated} onReload={onReload}/>);
  fireEvent.click(await screen.findByLabelText('Сохранить старый крафт exact'));
  expect(await screen.findByText(/Не удалось получить альтернативные крафты: Версия устарела/)).toBeTruthy();
  expect(onUpdated).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Обновить'}));
  expect(onReload).toHaveBeenCalledTimes(1);
  expect((await screen.findByLabelText('Сохранить старый крафт exact') as HTMLInputElement).checked).toBe(true);
});

test('each alternative opens its own read-only visual preview while the keep checkbox remains unchanged',async()=>{
  const exact=report.rows[0];
  const opaque=report.rows[1];
  vi.mocked(getDraftAlternatives).mockResolvedValue({...report,rows:[
    {...exact,members:[{source:exact.sources[0],matrix:[['<minecraft:dirt>',null],['<minecraft:stone>',null]],reason:null,recipe_type:'ct_shaped',output_raw:'<minecraft:stone>',output_amount:2}]},
    {...opaque,members:[{source:opaque.sources[0],matrix:null,reason:'Состав не выгружен'}]},
    {...exact,id:'group',scope:'station_group',recipe_type:'ct_shapeless',matrix:null,members:[
      {source:{...exact.sources[0],id:'first',label:'first.zs'},matrix:[['<minecraft:dirt>']],reason:null,recipe_type:'ct_shapeless'},
      {source:{...exact.sources[0],id:'second',label:'second.zs'},matrix:[['<minecraft:stone>']],reason:null,recipe_type:'ct_shapeless'}
    ]}
  ]});
  const onUpdated=vi.fn();
  render(<DraftAlternativesPanel draft={draft} scope="u:pc" onUpdated={onUpdated} renderIcon={raw=><span data-testid="old-icon">{raw}</span>}/>);
  const disclosure=await screen.findByText('Альтернативные крафты');
  fireEvent.click(disclosure.closest('summary')!);
  const known=screen.getByLabelText('Сохранить старый крафт exact') as HTMLInputElement;
  const knownRow=known.closest('li')!;
  const knownButton=knownRow.querySelector('button')!;
  expect(knownButton.textContent).toBe('Просмотреть');
  fireEvent.click(knownButton);
  expect(known.checked).toBe(true);
  expect(knownRow.querySelectorAll('.draft-alt-cell')).toHaveLength(4);
  expect(knownRow.querySelectorAll('[data-craft-cell]')).toHaveLength(0);
  expect(knownRow.querySelectorAll('[data-testid="old-icon"]').length).toBeGreaterThanOrEqual(2);
  expect(knownRow.textContent).toContain('×2');

  const groupRow=screen.getByLabelText('Сохранить старый крафт group').closest('li')!;
  fireEvent.click(groupRow.querySelector('button')!);
  const members=groupRow.querySelectorAll('.draft-alt-member');
  expect(members).toHaveLength(2);
  fireEvent.click(members[0].querySelector('button')!);
  fireEvent.click(members[1].querySelector('button')!);
  expect(members[0].querySelector('.draft-alt-cell')?.getAttribute('aria-label')).toContain('<minecraft:dirt>');
  expect(members[1].querySelector('.draft-alt-cell')?.getAttribute('aria-label')).toContain('<minecraft:stone>');

  const opaqueRow=screen.getByLabelText('Сохранить старый крафт opaque').closest('li')!;
  fireEvent.click(opaqueRow.querySelector('button')!);
  expect(opaqueRow.textContent).toContain('Состав не выгружен');
  expect(opaqueRow.querySelectorAll('.draft-alt-cell')).toHaveLength(0);
  expect(updateDraftAlternatives).not.toHaveBeenCalled();
  expect(onUpdated).not.toHaveBeenCalled();
});

test('non-owner cannot change otherwise supported alternatives',async()=>{
  vi.mocked(getDraftAlternatives).mockResolvedValue({...report,can_edit:false});
  render(<DraftAlternativesPanel draft={draft} scope="u:pc" onUpdated={vi.fn()}/>);
  const checkbox=await screen.findByLabelText('Сохранить старый крафт exact') as HTMLInputElement;
  expect(checkbox.disabled).toBe(true);
  expect(checkbox.checked).toBe(true);
  expect(updateDraftAlternatives).not.toHaveBeenCalled();
});
