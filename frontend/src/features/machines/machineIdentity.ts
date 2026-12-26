import {itemFromRaw, type MachineCatalogItem, type MachineItemValue, type MachineTemplateDraft} from './model';

/**
 * Presentation only. Never infer a registry identity from similar display names
 * and never attach an icon from another server. IDs and metadata below were
 * checked against the bundled itempanel and/or the original generator's
 * itempanel. Multiblocks without an exact machine item deliberately stay unbound.
 */
type Hint = {code?:string;name:string;mode?:string;exactTitle?:string;requiresNbt?:boolean};
const hint = (code:string,name:string,mode?:string,exactTitle?:string,requiresNbt=false):Hint=>({code,name,mode,exactTitle,requiresNbt});
const metal = (mode:string)=>hint('IC2:blockMachine2:4','Металлоформовочный механизм',mode);
const thermal = (meta:number,name:string,mode?:string)=>hint('ThermalExpansion:Machine:'+meta,name,mode,'Резонирующ'+(meta===0||meta===2||meta===3?'ая':'ий')+' '+name.toLocaleLowerCase());
const HINTS:Readonly<Record<string,Hint>>={
  'vanilla.furnace':hint('minecraft:furnace','Печь'),
  'enderio.alloy_smelter_xml':hint('EnderIO:blockAlloySmelter','Завод сплавов','XML'),
  'ic2.compressor':hint('IC2:blockMachine:5','Компрессор'),
  'ic2.extractor':hint('IC2:blockMachine:4','Экстрактор'),
  'ic2.macerator':hint('IC2:blockMachine:3','Дробитель'),
  'ic2.metal_rolling':metal('Прокат'),
  'ic2.metal_cutting':metal('Резка'),
  'ic2.metal_extruding':metal('Выдавливание'),
  'ic2.ore_washer':hint('IC2:blockMachine2:5','Рудопромывочный механизм'),
  'ic2.thermal_centrifuge':hint('IC2:blockMachine2:3','Термальная центрифуга'),
  'thermal.furnace':thermal(0,'Красная печь'),
  'thermal.pulverizer':thermal(1,'Измельчитель'),
  'thermal.sawmill':thermal(2,'Лесопилка'),
  'thermal.smelter':thermal(3,'Индукционная плавильня'),
  'thermal.insolator':thermal(11,'Фитогенный светильник'),
  'thermal.crucible':thermal(4,'Магмовый тигель'),
  'thermal.transposer_fill':thermal(5,'Распределитель жидкостей','Заполнение'),
  'thermal.transposer_extract':thermal(5,'Распределитель жидкостей','Извлечение'),
  'immersive.blast_furnace':{name:'Доменная печь'},
  'immersive.arc_furnace':{name:'Дуговая печь'},
  'immersive.crusher':{name:'Дробитель'},
  'immersive.bottling':{name:'Разливочная машина'},
  'immersive.fermenter':hint('ImmersiveEngineering:metalMultiblock:3','Бродильный аппарат'),
  'immersive.squeezer':hint('ImmersiveEngineering:metalMultiblock:2','Промышленная Маслобойня'),
  'immersive.metal_press':{name:'Пресс'},
  'immersive.refinery':{name:'Нефтеперерабатывающий завод'},
  'tconstruct.drying':hint('TConstruct:Armor.DryingRack','Доска для вяления'),
  'tconstruct.melting':hint('TConstruct:Smeltery','Контроллер плавильни','Плавление'),
  'tconstruct.alloy':hint('TConstruct:Smeltery','Контроллер плавильни','Сплав'),
};
type LegacyHint = {mod:string;signature:string;hint:Hint};
const legacy=(mod:string,signature:string,identity:Hint):LegacyHint=>({mod,signature,hint:identity});
const LEGACY:readonly LegacyHint[]=[
  legacy('Vanilla (Minecraft)','furnace.addRecipe(',HINTS['vanilla.furnace']),
  legacy('IC2','mods.ic2.MetalFormer.',metal('Режим обработки')),
  legacy('IC2','mods.ic2.OreWasher.addRecipe(',HINTS['ic2.ore_washer']),
  legacy('IC2','mods.ic2.ThermalCentrifuge.addRecipe(',HINTS['ic2.thermal_centrifuge']),
  legacy('IC2','mods.ic2.Compressor.addRecipe(',HINTS['ic2.compressor']),
  legacy('IC2','mods.ic2.Extractor.addRecipe(',HINTS['ic2.extractor']),
  legacy('IC2','mods.ic2.Macerator.addRecipe(',HINTS['ic2.macerator']),
  legacy('IC2','mods.ic2.Canner.addEnrichRecipe(',hint('IC2:blockMachine:6','Жидкостный/Твердотельный наполняющий механизм','Обогащение')),
  // The two molecular transformers have identical display names; no proof that
  // this unqualified legacy method targets one particular registry item.
  legacy('IC2','MolecularTransformer.addRecipe(',{name:'Молекулярный преобразователь'}),
  ...[
    ['Pulverizer.addRecipe','pulverizer'],['Crucible.addRecipe','crucible'],
    ['Furnace.addRecipe','furnace'],['Insolator.addRecipe','insolator'],
    ['Sawmill.addRecipe','sawmill'],['Smelter.addRecipe','smelter'],
    ['Transposer.addFillRecipe','transposer_fill'],['Transposer.addExtractRecipe','transposer_extract'],
  ].map(([call,id])=>legacy('ThermalExpansion','mods.thermalexpansion.'+call+'(',HINTS['thermal.'+id])),
  legacy('Botania','mods.botania.RuneAltar.addRecipe(',hint('Botania:runeAltar','Рунический алтарь')),
  legacy('Botania','mods.botania.ManaInfusion.',hint('Botania:pool','Бассейн маны')),
  legacy('Botania','mods.botania.ElvenTrade.addRecipe(',hint('Botania:alfheimPortal','Ядро эльфийских врат','Обмен с эльфами')),
  // The original CSV confirms title and meta but not NBT. Require a real
  // uniquely named NBT-bearing entry for this specific specialFlower variant.
  legacy('Botania','mods.botania.PureDaisy.addRecipe(',hint('Botania:specialFlower','Чистая маргаритка',undefined,'Чистая маргаритка',true)),
  legacy('Botania','mods.botania.Apothecary.addRecipe(',hint('Botania:altar','Лепестковый аптекарь')),
  legacy('Thaumcraft 4','mods.thaumcraft.Infusion.addRecipe(',hint('Thaumcraft:blockStoneDevice:2','Руническая матрица')),
  legacy('Thaumcraft 4','mods.thaumcraft.Crucible.addRecipe(',hint('Thaumcraft:blockMetalDevice','Тигель')),
  legacy('Avaritia','mods.avaritia.Compressor.add(',hint('Avaritia:Neutronium_Compressor','Компрессор нейтрония')),
  legacy('Cubix Industries','mods.cubixindustries.EngineerMT.addRecipe(',hint('cubixindustries:blockengineer','Инженер','Ресурс')),
  legacy('Cubix Industries','mods.cubixindustries.EngineerMT.addPickaxeRecipeModule(',hint('cubixindustries:blockengineer','Инженер','Кодировка в кирку')),
  legacy('Cubix Industries','mods.cubixindustries.EngineerMT.addRecipeModule(',hint('cubixindustries:blockengineer','Инженер','Модули с починкой')),
  legacy('Cubix Industries','mods.cubixindustries.RepairManMT.addRecipe(',hint('cubixindustries:blockrepairman','Ремонтник','Настройка')),
  legacy('BloodMagic','mods.bloodmagic.Altar.addRecipe(',hint('AWWayofTime:Altar','Кровавый алтарь')),
  legacy('BloodMagic','mods.bloodmagic.Alchemy.addRecipe(',hint('AWWayofTime:blockWritingTable','Алхимическая и химическая установка')),
];
export interface MachineIdentity {
  raw:string|null;title:string;source:'explicit'|'mapped'|'missing'|'unbound';mode?:string;itemCode?:string;
}
type Entry={item:MachineCatalogItem;value:MachineItemValue};
function key(code:string):string {
  const match=code.match(/^([^:]+:[^:]+)(?::(\d+))?$/);
  if(!match)return '';
  const meta=Number(match[2]??0);
  return Number.isSafeInteger(meta)&&meta>=0&&meta<32767?match[1]+':'+meta:'';
}
function getHint(template:MachineTemplateDraft):Hint|undefined {
  if(template.adapter.kind==='verified')return HINTS[template.adapter.operationId??''];
  if(template.adapter.kind!=='legacy')return;
  const matches=LEGACY.filter(l=>l.mod===template.modId&&template.adapter.template.includes(l.signature));
  return matches.length===1?matches[0].hint:undefined;
}
type BoundDraft = MachineTemplateDraft & {machineItem?:MachineItemValue|null};
function equalTitle(a:string,b:string):boolean{return a.trim().toLocaleLowerCase()===b.trim().toLocaleLowerCase();}
export function createMachineIdentityResolver(catalog:readonly MachineCatalogItem[]) {
  const entries = new Map<string,Entry[]>();
  const seen=new Set<string>();
  for(const item of catalog){
    if(seen.has(item.raw))continue;
    seen.add(item.raw);
    const value=itemFromRaw(item.raw),id=value&&key(value.code);
    if(!value||!id||value.count!==1)continue;
    const list=entries.get(id)??[];
    list.push({item,value});entries.set(id,list);
  }
  return (template:BoundDraft):MachineIdentity=>{
    const found=getHint(template);
    const mode=found?.mode;
    if(template.machineItem===null)return {raw:null,title:template.name,source:'unbound',mode};
    const explicit=template.machineItem;
    if(explicit!==undefined){
      const id=explicit.type==='item'&&explicit.count===1?key(explicit.code):'';
      const candidates=(entries.get(id)||[]).filter(e=>(e.value.nbt??'')===(explicit.nbt??''));
      const exact=candidates.length===1?candidates[0]:undefined;
      return exact?{raw:exact.item.raw,title:exact.item.title,source:'explicit',mode,itemCode:exact.value.code}
        :{raw:null,title:template.name,source:'missing',mode,itemCode:explicit.code};
    }
    if(!found)return {raw:null,title:template.name,source:'unbound'};
    if(!found.code)return {raw:null,title:found.name,source:'unbound',mode};
    let candidates=entries.get(key(found.code))??[];
    if(found.requiresNbt)candidates=candidates.filter(e=>!!e.value.nbt);
    if(found.exactTitle&&(candidates.length>1||found.requiresNbt)){
      candidates=candidates.filter(e=>equalTitle(e.item.title,found.exactTitle!));
    }
    // Multiple raw variants with distinct NBT are not interchangeable. Do not
    // pick one by arbitrary catalog order.
    if(candidates.length!==1){
      return {raw:null,title:found.code==='Avaritia:Neutronium_Compressor'?found.name+' (Avaritia)':found.name,source:'missing',mode,itemCode:found.code};
    }
    return {raw:candidates[0].item.raw,title:candidates[0].item.title,source:'mapped',mode,itemCode:candidates[0].value.code};
  };
}
export function resolveMachineIdentity(template:BoundDraft,catalog:readonly MachineCatalogItem[]):MachineIdentity {
  return createMachineIdentityResolver(catalog)(template);
}
