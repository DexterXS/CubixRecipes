import { expect,test } from 'vitest';
import { defaultPresetFilename, emptySavePresets, modRecipeFilename, validateCloudRecipeFilename } from './savePresets';

test('default files follow output namespace, not item name or metadata',()=>{
  expect(modRecipeFilename('<minecraft:iron_door>')).toBe('minecraft.zs');
  expect(modRecipeFilename('<IC2:blockAlloy:1>')).toBe('IC2.zs');
  expect(modRecipeFilename('<ProjectRed|Core:part:2>')).toBe('ProjectRed_Core.zs');
  expect(defaultPresetFilename(emptySavePresets,'<Forestry:machine>')).toBe('Forestry.zs');
  expect(defaultPresetFilename({revision:1,defaultId:'id',presets:[{id:'id',name:'Winter',filename:'winter.zs',emoji:'❄️'}]},'<Forestry:machine>')).toBe('winter.zs');
  expect(validateCloudRecipeFilename('../x').filename).toBeNull();
});
