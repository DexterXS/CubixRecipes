import { expect,test } from 'vitest';
import type { RecipeDraftTemplate } from '../../types';
import type { DraftCloudSelection } from './useDraftsWorkspaceState';
import { buildDraftBatchSource,resolveDraftBatch } from './draftBatch';
const a='<mod:block:0>', b='<mod:block:1>';
const template=(id:string,outputRaw:string,sourceText=id):RecipeDraftTemplate=>({id,outputRaw,sourceText} as RecipeDraftTemplate);
const input=[template('A',a),template('A2',a),template('B',b),template('other','<minecraft:stone>'),template('empty',a,'  ')];
const selection=(mode:DraftCloudSelection['mode']):DraftCloudSelection=>({itemRaws:[a,a,b],primaryTemplateIds:{[a]:'A2',[b]:'other'},selectedTemplateIds:['A2','other','B'],mode});
test('all only includes exact selected item outputs, deduplicates items and skips empty scripts',()=>expect(resolveDraftBatch(input,selection('all')).map(x=>x.id)).toEqual(['A','A2','B']));
test('primary mode chooses the configured favorite for the exact result, never for a different meta',()=>expect(resolveDraftBatch(input,selection('primary-or-single')).map(x=>x.id)).toEqual(['A2','B']));
test('template mode intersects item selection, source scope, and explicit IDs',()=>{
 expect(resolveDraftBatch(input,selection('selected')).map(x=>x.id)).toEqual(['A2','B']);
 expect(resolveDraftBatch([input[0],input[2]],selection('selected')).map(x=>x.id)).toEqual(['B']);
 expect(buildDraftBatchSource(resolveDraftBatch(input,selection('selected')))).toBe('A2\n\nB');
});
