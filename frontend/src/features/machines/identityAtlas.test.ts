import {describe,expect,it} from 'vitest';
import type {AtlasResolvedIcon} from '../../services/atlas/types';
import {buildMachineIdentityEvidence,exactMachineIdentityAtlasIcon,exactMachineStack} from './identityAtlas';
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
    expect(exactMachineIdentityAtlasIcon(raw,candidate,buildMachineIdentityEvidence([entry,{...entry,raw:'<ThermalExpansion:Machine:5>.withTag({Level:1})'}]))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,candidate,buildMachineIdentityEvidence([entry,{...entry,raw:'<thermalexpansion:machine:5>'}]))).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,displayName:'Другой механизм'}},unique)).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,source:'zip'}},unique)).toBeNull();
    expect(exactMachineIdentityAtlasIcon(raw,{...candidate,candidate:{...candidate.candidate,raw:'<thermalexpansion:machine:5>.withTag({Level:1})'}},unique)).toBeNull();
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
