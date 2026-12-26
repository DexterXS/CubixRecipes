import {describe,expect,it} from 'vitest';
import type {AtlasResolvedIcon} from '../../services/atlas/types';
import {createAtlasLookup} from '../../services/atlas/atlasLookup';
import {buildMachineIdentityEvidence,exactMachineIdentityAtlasCandidate,exactMachineIdentityAtlasIcon,exactMachineStack} from './identityAtlas';
function icon(raw:string,key:string,meta:number,source:'primary'|'fallback'='primary'):AtlasResolvedIcon{
  return {candidate:{raw,key,meta,source,quality:'good',size:32,revision:'fixture'},style:{backgroundImage:'url(fixture.png)'}};
}
describe('exact machine identity atlas',()=>{
  it('distinguishes real IC2 compressor, Avaritia compressor and other metadata',()=>{
    const ic=icon('<IC2:blockMachine:5>','ic2:blockmachine',5);
    expect(exactMachineIdentityAtlasIcon('<IC2:blockMachine:5>',ic)).toBe(ic);
    expect(exactMachineIdentityAtlasIcon('<IC2:blockMachine:4>',ic)).toBeNull();
    expect(exactMachineIdentityAtlasIcon('<ic2:blockmachine:5>',ic)).toBeNull();
    expect(exactMachineIdentityAtlasIcon('<Avaritia:Neutronium_Compressor>',ic)).toBeNull();
    const av=icon('<Avaritia:Neutronium_Compressor>','avaritia:neutronium_compressor',0);
    expect(exactMachineIdentityAtlasIcon('<Avaritia:Neutronium_Compressor:0>',av)).toBe(av);
  });
  it('recovers only unique authoritative case/NBT omitted by the primary index',()=>{
    const raw='<ThermalExpansion:Machine:5>.withTag({Level:3})';
    const candidate=icon('<thermalexpansion:machine:5>','thermalexpansion:machine',5);
    candidate.candidate.displayName='Резонирующий распределитель жидкостей';
    const entry={raw,displayRu:candidate.candidate.displayName,displayEn:'Resonant Fluid Transposer'};
    const unique=buildMachineIdentityEvidence([entry]);
    expect(exactMachineIdentityAtlasIcon(raw,candidate,unique)).toBe(candidate);
    expect(exactMachineIdentityAtlasIcon(raw,candidate,buildMachineIdentityEvidence([entry,{...entry}]))).toBe(candidate);
    expect(exactMachineIdentityAtlasIcon(raw,candidate,buildMachineIdentityEvidence([entry,{...entry,raw:'<ThermalExpansion:Machine:5>.withTag({Level:1})'}]))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,candidate,buildMachineIdentityEvidence([entry,{...entry,raw:'<thermalexpansion:machine:5>'}]))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,displayName:'Другой механизм'}},unique)).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,source:'zip'}},unique)).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,raw:'<thermalexpansion:machine:5>.withTag({Level:1})'}},unique)).toBeNull();
  });
  it('allows unique normalized ZIP registry without exact spelling, but filters wrong scoped or metadata candidates before ranking',()=>{
    const raw='<IC2:blockMachine:5>';
    const catalog=buildMachineIdentityEvidence([{raw,displayRu:'Компрессор',displayEn:'Compressor'}]);
    const v2={schemaVersion:2,revision:'partial',pages:[],candidates:[
      {raw,key:'ic2:blockmachine',meta:5,quality:'good',source:'primary',size:32,revision:'old',imageUrl:'/old.png',x:0,y:0,w:32,h:32,columns:1,rows:1,tileSize:32}
    ]};
    const primary={image_url:'/new.png',tile_size:32,columns:2,rows:1,entries:{
      '<ic2:blockmachine:5>':{x:32,y:0,w:32,h:32,display_name:'Different spelling',item_key:'ic2:blockmachine',meta:5,source:'zip',quality:'good' as const},
      '<IC2:blockMachine:4>':{x:0,y:0,w:32,h:32,display_name:'Extractor',item_key:'ic2:blockmachine',meta:4,quality:'good' as const}
    }};
    const lookup=createAtlasLookup({primaryAtlas:primary,atlasV2Index:v2,scopes:{primary:'current',v2:'previous'}});
    expect(lookup.resolve(raw)?.candidate.scope).toBe('previous');
    const exact=lookup.resolve(raw,{preferredSize:32},c=>c.scope==='current'&&exactMachineIdentityAtlasCandidate(raw,c,catalog));
    expect(exact?.candidate.imageUrl).toBe('/new.png');
    expect(exact?.candidate.meta).toBe(5);
    expect(exactMachineIdentityAtlasCandidate(raw,exact!.candidate,buildMachineIdentityEvidence([{raw,displayRu:'Компрессор',displayEn:'Compressor'},{raw:'<ic2:blockmachine:5>',displayRu:'Other',displayEn:'Other'}]))).toBe(false);
  });
  it('never uses generic, wildcard, charge or incorrect NBT sprites',()=>{
    const raw='<Botania:specialFlower>.withTag({type:"puredaisy"})';
    const exact=icon(raw,'botania:specialflower',0);
    expect(exactMachineIdentityAtlasIcon(raw,exact)).toBe(exact);
    expect(exactMachineIdentityAtlasIcon(raw,icon('<Botania:specialFlower>','botania:specialflower',0))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,icon('<Botania:specialFlower>.withTag({type:"other"})','botania:specialflower',0))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,icon(raw,'botania:specialflower',0,'fallback'))).toBeNull();
    expect(exactMachineStack('<IC2:blockMachine:*>')).toBeNull();
    expect(exactMachineStack('<IC2:blockMachine:32767>')).toBeNull();
  });
});
