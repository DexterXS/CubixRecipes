import {describe,expect,it} from 'vitest';
import {createMachineIdentityResolver,resolveMachineIdentity} from './machineIdentity';
import {blankTemplate,type MachineCatalogItem,type MachineTemplateDraft} from './model';
const entry=(raw:string,title:string):MachineCatalogItem=>({raw,title,searchText:title});
const draft=(kind:'legacy'|'verified'|'custom',modId:string,template:string,operationId?:string):MachineTemplateDraft=>({...blankTemplate(),name:'Компрессор',modId,adapter:{kind,template,operationId}});
const compressor=draft('legacy','Avaritia','mods.avaritia.Compressor.remove({out}); mods.avaritia.Compressor.add({out}, {count}, {input});');
const items=[entry('<Avaritia:Neutronium_Compressor>','Компрессор нейтрония'),entry('<IC2:blockMachine:5>','Компрессор'),entry('<IC2:blockMachine2:4>','Металлоформовочный механизм')];
describe('machine identity',()=>{
  it('uses the exact item and mod-specific metadata; does not confuse similarly named compressors',()=>{
    const resolve=createMachineIdentityResolver(items);
    expect(resolve(compressor)).toMatchObject({raw:'<Avaritia:Neutronium_Compressor>',title:'Компрессор нейтрония',source:'mapped'});
    expect(resolve(draft('verified','IC2','','ic2.compressor'))).toMatchObject({raw:'<IC2:blockMachine:5>',title:'Компрессор',source:'mapped'});
  });
  it('never takes an item from another server nor guesses by similar name',()=>{
    expect(resolveMachineIdentity(compressor,items.slice(1))).toMatchObject({raw:null,title:'Компрессор нейтрония (Avaritia)',source:'missing'});
    expect(resolveMachineIdentity(draft('custom','Avaritia',compressor.adapter.template),items)).toMatchObject({raw:null,title:'Компрессор',source:'unbound'});
  });
  it('preserves canonical metadata and separate operation mode',()=>{
    const resolve=createMachineIdentityResolver(items);
    expect(resolve(draft('verified','IC2','','ic2.metal_cutting'))).toMatchObject({raw:'<IC2:blockMachine2:4>',title:'Металлоформовочный механизм',mode:'Резка'});
    expect(resolve(draft('verified','IC2','','ic2.metal_extruding')).mode).toBe('Выдавливание');
  });
  it('supports explicit override, exact NBT & meta zero; null disables automatic inference',()=>{
    const catalog=[...items,entry('<test:machine:0>.withTag({tier:2})','Machine two'),entry('<test:machine>.withTag({tier:1})','Machine one')];
    const resolve=createMachineIdentityResolver(catalog);
    expect(resolve({...compressor,machineItem:{type:'item',code:'test:machine',count:1,nbt:'{tier:2}'}})).toMatchObject({raw:'<test:machine:0>.withTag({tier:2})',title:'Machine two',source:'explicit'});
    expect(resolve({...compressor,machineItem:{type:'item',code:'test:machine',count:1}}).source).toBe('missing');
    expect(resolve({...compressor,machineItem:null})).toMatchObject({raw:null,source:'unbound'});
    expect(resolve({...compressor,machineItem:{type:'item',code:'IC2:blockMachine:*',count:1}}).source).toBe('missing');
  });
  it('does not use a wrong NBT variant for the Pure Daisy',()=>{
    const t=draft('legacy','Botania','mods.botania.PureDaisy.addRecipe({input}, {output});');
    const wrong=entry('<Botania:specialFlower>.withTag({type:"nightshade"})','Паслён');
    const expected=entry('<Botania:specialFlower>.withTag({type:"puredaisy"})','Чистая маргаритка');
    expect(resolveMachineIdentity(t,[wrong]).raw).toBeNull();
    expect(resolveMachineIdentity(t,[entry('<Botania:specialFlower>','Чистая маргаритка')]).raw).toBeNull();
    expect(resolveMachineIdentity(t,[wrong,expected]).raw).toBe(expected.raw);
  });
  it('does not choose an arbitrary Thermal tier when multiple variants exist',()=>{
    const t=draft('verified','ThermalExpansion','','thermal.transposer_fill');
    const basic=entry('<ThermalExpansion:Machine:5>.withTag({tier:0})','Основной распределитель жидкостей');
    const advanced=entry('<ThermalExpansion:Machine:5>.withTag({tier:3})','Резонирующий распределитель жидкостей');
    const unexpected=entry('<ThermalExpansion:Machine:5>.withTag({tier:4})','Необычный распределитель жидкостей');
    expect(resolveMachineIdentity(t,[basic,advanced])).toMatchObject({raw:advanced.raw,mode:'Заполнение'});
    expect(resolveMachineIdentity(t,[basic,unexpected]).raw).toBeNull();
  });
  it('does not represent a multiblock with a random component',()=>{
    expect(resolveMachineIdentity(draft('verified','ImmersiveEngineering','','immersive.blast_furnace'),[entry('<ImmersiveEngineering:stoneDecoration:2>','Кирпич доменной печи')])).toMatchObject({raw:null,source:'unbound'});
  });
});
