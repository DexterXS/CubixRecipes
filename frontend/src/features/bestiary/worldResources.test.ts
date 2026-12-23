import { describe, expect, test } from 'vitest';
import { appendResourceArticles, planResourceArticles, findWorldResources, resourceStatus, trustedSourceLink } from './worldResources';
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

test('article import preserves exact original, labels uncertainty, does not overwrite or duplicate',()=>{
  const original='\uFEFFimport mods.cubixbestiary.Bestiary;\r\nBestiary.addDimension("mine","Майнинг",null,6);\r\nBestiary.addDimension("end","Край",null,1);\r\nBestiary.addArticle("my_article","Моя статья");\r\n';
  const plan=planResourceArticles('hitech',original);
  expect(plan.articles).toHaveLength(2);
  expect(plan.resources).toBe(43);
  const updated=appendResourceArticles('hitech',original);
  expect(updated.startsWith(original)).toBe(true);
  expect(updated).toContain('Ресурсы: Майнинг');
  expect(updated).toContain('не являются гарантией');
  expect(updated.slice(original.length).replaceAll('\r\n','')).not.toContain('\n');
  const added=scanBestiary(updated).slice(scanBestiary(original).length);
  expect(added.filter(c=>c.name==='addArticle')).toHaveLength(2);
  expect(added.every(c=>c.editable)).toBe(true);
  expect(appendResourceArticles('hitech',updated)).toBe(updated);
  expect(appendResourceArticles('mobile',original)).toBe(original);
  const collision=original+'Bestiary.addArticle("cubix_world_resources_6","Моя версия");';
  expect(planResourceArticles('hitech',collision).articles.map(a=>a.world.dimensionId)).toEqual([1]);
});

test('full set of thirteen declared worlds exports all 158 source-backed resource rows',()=>{
  const source=rows.map((w,i)=>'Bestiary.addDimension("w'+i+'",'+JSON.stringify(w.name)+',null,'+w.dimensionId+');').join('\n');
  expect(planResourceArticles('hitech',source)).toMatchObject({matched:13,resources:158});
  const updated=appendResourceArticles('hitech',source);
  const added=scanBestiary(updated).slice(13);
  expect(added.filter(c=>c.name==='addArticle')).toHaveLength(13);
  for(const world of rows)for(const row of world.resources)expect(added.some(c=>c.name==='addArticleText'&&c.args[1]?.text?.startsWith(row.name+' — '))).toBe(true);
  expect(appendResourceArticles('hitech',updated)).toBe(updated);
});

test('existing generated articles acquire native CubixBestiary tab links without duplicate article commands',()=>{
  const original='Bestiary.addDimension("nether","Ад",null,-1);\nBestiary.addArticle("cubix_world_resources_minus_1","Ресурсы: Ад");\nBestiary.addArticleText("cubix_world_resources_minus_1","Моя правка");';
  const imported=appendResourceArticles('hitech',original);
  expect(imported.startsWith(original)).toBe(true);
  const added=scanBestiary(imported).slice(scanBestiary(original).length);
  expect(added.map(c=>c.name)).toEqual(['addTab','addToTab']);
  expect(added[1].args[1].text).toBe('article/cubix_world_resources_minus_1');
  expect(appendResourceArticles('hitech',imported)).toBe(imported);
});
