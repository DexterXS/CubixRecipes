import { beforeEach, expect, test, vi } from 'vitest';
import type { RecipeDraftTemplate } from '../../types';
import { exportServerDrafts } from '../../services/api/draftAlternatives';
import { cloudDraftExportMode, planDraftExport, sameDraftExportPlan } from './draftExport';

vi.mock('../../services/api/draftAlternatives',()=>({exportServerDrafts:vi.fn()}));
const draft={id:'remote1',updatedAt:7,sourceText:'old cached text',outputRaw:'<minecraft:stone>'} as RecipeDraftTemplate;
const authoritative={filename:'CubixRecipes_drafts.zs',sourceText:'REMOVE;\n\nADD;\n',count:1,removal_count:1,published:false as const};
beforeEach(()=>vi.clearAllMocks());

test('remote export uses exact authoritative payload, forbids unsafe append and detects changed plans',async()=>{
  vi.mocked(exportServerDrafts).mockResolvedValue(authoritative);
  const plan=await planDraftExport([draft]);
  expect(plan).toBe(authoritative);
  expect(plan.sourceText).not.toContain(draft.sourceText);
  expect(cloudDraftExportMode(plan)).toBe('fail');
  expect(sameDraftExportPlan(plan,{...plan,sourceText:'NEW'})).toBe(false);
  expect(sameDraftExportPlan(plan,{...plan,removal_count:0})).toBe(false);
  expect(cloudDraftExportMode({...plan,removal_count:0,requires_new_file:true})).toBe('fail');
});

test('backend conflict or malformed response never falls back to cached remote text',async()=>{
  vi.mocked(exportServerDrafts).mockRejectedValueOnce(new Error('Список устарел')).mockResolvedValueOnce({...authoritative,count:0});
  await expect(planDraftExport([draft])).rejects.toThrow('Список устарел');
  await expect(planDraftExport([draft])).rejects.toThrow('Сервер не подтвердил');
});

test('all-local recovery keeps old source; mixed batches cannot bypass server validation',async()=>{
  const local={...draft,id:'local1',localOnly:true,sourceText:'LOCAL;'};
  const plan=await planDraftExport([local]);
  expect(plan.sourceText).toBe('LOCAL;\n');
  expect(cloudDraftExportMode(plan)).toBe('append');
  expect(cloudDraftExportMode(await planDraftExport([{...local,sourceText:'recipes.remove(<minecraft:stone>);'}]))).toBe('fail');
  await expect(planDraftExport([local,draft])).rejects.toThrow('Локальные и облачные');
  expect(exportServerDrafts).not.toHaveBeenCalled();
});
