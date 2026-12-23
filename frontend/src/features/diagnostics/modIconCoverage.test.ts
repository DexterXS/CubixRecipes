import { expect,test } from 'vitest';
import type { ModIconAdminStatus, ModIconAtlasManifest } from '../../types';
import { missingModIcons } from './modIconCoverage';
const entries=[{key:'ic2:machine',meta:0,raw:'<IC2:machine>'},{key:'solar:panel',meta:1},{key:'solar:panel',meta:1},{key:'solar:panel',meta:2},{key:'minecraft:stone',meta:0},{key:'ore:ingotCopper',meta:0}];
const atlas={entries:{x32:{a:{modid:'Ic2',quality:'good'},b:{modid:'solar',quality:'question'}},x256:{}},archives:[{name:'solar_x32.zip'}]} as unknown as ModIconAtlasManifest;
test('missing mod IDs compare case-insensitively and NBT variants do not inflate counts',()=>{
  const coverage=missingModIcons(entries,atlas,null)!;
  expect(coverage.totalMods).toBe(3);expect(coverage.coveredMods).toBe(1);
  expect(coverage.missing).toEqual([{id:'solar',variants:2,archivePresent:true},{id:'minecraft',variants:1,archivePresent:false}]);
});
test('unknown atlas state is not shown as total absence, explicit empty atlas is',()=>{
  expect(missingModIcons(entries,null,null)).toBeNull();
  expect(missingModIcons([],atlas,null)).toBeNull();
  expect(missingModIcons(entries,null,{archives:[],manifest:null} as unknown as ModIconAdminStatus)?.missing).toHaveLength(3);
});
