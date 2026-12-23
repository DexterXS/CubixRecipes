import { describe, expect, test } from 'vitest';
import { findWorldResources, resourceStatus, trustedSourceLink } from './worldResources';
import { scanBestiary } from './script';
import rows from './worldResources.json';

describe('world resource guide integrity',()=>{
  test('dimension IDs and exact resource identities are not duplicated',()=>{
    expect(rows.map(row=>row.dimensionId)).toEqual([-236,-235,-234,-233,-232,-112,-100,-10,-1,0,1,6,2534]);
    expect(new Set(rows.map(row=>row.dimensionId)).size).toBe(rows.length);
    for(const world of rows){
      expect(Number.isInteger(world.dimensionId)).toBe(true);
      const identities=world.resources.map(resource=>resource.raw??resource.name);
      expect(new Set(identities).size).toBe(identities.length);
      expect(trustedSourceLink(world.source)).toBeTruthy();
      for(const resource of world.resources){
        expect(resource.name).toBeTruthy();
        expect(trustedSourceLink(resource.source)).toBeTruthy();
        expect(resource.raw===null || /^<[A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+(?::[0-9]+)?>$/.test(resource.raw)).toBe(true);
        expect(resourceStatus(resource.status,true)).not.toBe('Статус не подтверждён');
      }
    }
  });
  test('mining has no Nether ores, unverified backports keep unknown IDs and description-only worlds stay empty',()=>{
    const world=(id:number)=>rows.find(row=>row.dimensionId===id)!;
    expect(world(6).resources).toHaveLength(32);
    expect(world(6).resources.every(r=>!r.raw?.includes('NetherOres')&&!r.raw?.includes('quartz_ore')&&r.status==='user_confirmed_family_candidate')).toBe(true);
    expect(world(-1).resources.some(r=>r.raw?.includes('NetherOres'))).toBe(true);
    expect(world(1).resources.filter(r=>r.status==='upstream_only_unverified_backport').every(r=>r.raw===null)).toBe(true);
    expect(world(-100).resources).toEqual([]);
    expect(world(-112).resources).toEqual([]);
  });
  test('untrusted schemes and credentials are never clickable',()=>{
    for(const bad of ['javascript:alert(1)','http://example.org','https://user:secret@example.org','//example.org','file:///etc/passwd','invalid']) expect(trustedSourceLink(bad)).toBeUndefined();
  });
  test('no mobile fallback and no inference from world name, nonliteral or mixed declarations',()=>{
    const script=(arg:string)=>scanBestiary('Bestiary.addDimension("x", "Эмеральдовые пустоши", null, '+arg+');');
    expect(findWorldResources('hitech',script('-233'))?.dimensionId).toBe(-233);
    expect(findWorldResources('mobile',script('-233'))).toBeUndefined();
    expect(findWorldResources(undefined,script('-233'))).toBeUndefined();
    for(const arg of ['null','"-233"','-233.0','expr()','-2340']) expect(findWorldResources('hitech',script(arg))).toBeUndefined();
    expect(findWorldResources('hitech',[...script('-233'),...script('expr()')])).toBeUndefined();
  });
});
