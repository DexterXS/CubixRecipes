import {describe,it,expect} from 'vitest';
import {createNei3DIconLookup,type Nei3DIconIndex} from './nei3dLookup';
import {createAtlasLookup} from './atlasLookup';
const index:Nei3DIconIndex={version:'a'.repeat(24),pages:[['icons/test.png',96,48]],rows:[['<test:machine>',1,0,0,0,48,0],['<test:machine:1>.withTag({value:1b})',2,0,48,0,48,1]]};
describe('global private 3D atlas',()=>{
 it('uses exact 3D sprites on each surface with selected server and dimensions',()=>{
  const source=createNei3DIconLookup(index,'hitech');
  const lookup=createAtlasLookup({nei3d:source});
  for(const surface of ['nei','recipeGrid','cubixCraftGrid','craftOutput','preview','diagnostics'] as const){
   const icon=lookup.resolve('<test:machine:0>',{surface});
   expect(icon?.candidate.source).toBe('nei3d');expect(icon?.style?.backgroundImage).toContain('server=hitech');expect(icon?.style?.backgroundSize).toBe('64px 32px');
  }
  expect(lookup.resolve('<test:machine:1>.withTag({value:1b})')?.style?.backgroundPosition).toBe('-32px 0px');
  expect(source.modelKey('<test:machine:1>.withTag({value:1b})')).toBe(2);
  expect(source.modelKey('<test:machine:1>.withTag({value:1b}) * 64')).toBe(2);
  expect(source.modelKey('<test:machine:1>.withTag({value:2b})')).toBeNull();
  expect(source.modelKey('<test:machine:1>')).toBeNull();
  expect(source.modelKey('<test:machine:*>')).toBeNull();
 });
 it('leaves legacy fallback for missing or ambiguous variants and rejects invalid geometry',()=>{
  const bad=createNei3DIconLookup({...index,rows:[...index.rows,['<test:machine>',3,0,48,0,48,2],['<test:bad>',4,0,80,0,48,3]]},'hitech');
  expect(bad.modelKey('<test:machine>')).toBeNull();expect(bad.modelKey('<test:bad>')).toBeNull();
  const fallback=new Map([['<test:machine>','/legacy.png']]);
  expect(createAtlasLookup({nei3d:bad,fallbackIconsByRaw:fallback}).resolve('<test:machine>')?.candidate.source).toBe('fallback');
  expect(createAtlasLookup({fallbackIconsByRaw:fallback}).resolve('<test:machine>')?.candidate.source).toBe('fallback');
 });
});

it('published icons use only the active endpoint, never the private preview route',()=>{
 const source=createNei3DIconLookup(index,'hitech','active');
 expect(source.resolve('<test:machine>')?.style?.backgroundImage).toContain('/api/nei3d/files/');
 expect(source.resolve('<test:machine>')?.style?.backgroundImage).not.toContain('/api/admin/nei3d');
});
