import {itemFromRaw} from './model';
import type {AtlasResolvedIcon} from '../../services/atlas/types';

/** A machine is one exact inventory item, never an approximate/wildcard variant. */
export function exactMachineStack(raw:string){
  const value=itemFromRaw(raw);
  if(!value||value.count!==1)return null;
  const match=/^([^:]+:[^:]+)(?::(\d+))?$/.exec(value.code);
  if(!match||/^ore:/i.test(match[1]))return null;
  const meta=Number(match[2]??0);
  if(!Number.isSafeInteger(meta)||meta<0||meta>=32767)return null;
  return {registry:match[1],key:match[1].toLowerCase(),meta,nbt:value.nbt??''};
}

export type MachineIdentityEvidenceEntry={raw:string;displayRu:string;displayEn:string};
export type MachineIdentityEvidence=ReadonlyMap<string,readonly MachineIdentityEvidenceEntry[]>;
export function buildMachineIdentityEvidence(entries:readonly MachineIdentityEvidenceEntry[]):MachineIdentityEvidence {
  const result=new Map<string,MachineIdentityEvidenceEntry[]>();
  for(const entry of entries){
    const stack=exactMachineStack(entry.raw);
    if(!stack)continue;
    const k=stack.key+':'+stack.meta;
    const group=result.get(k)??[];
    group.push(entry);result.set(k,group);
  }
  return result;
}

export function exactMachineIdentityAtlasIcon(raw:string,found:AtlasResolvedIcon|null,evidence?:MachineIdentityEvidence):AtlasResolvedIcon|null{
  const target=exactMachineStack(raw);
  if(!target||!found?.style||found.candidate.source==='fallback'||found.candidate.quality!=='good')return null;
  const represented=exactMachineStack(found.candidate.raw);
  if(!represented||represented.key!==target.key||represented.meta!==target.meta||
    found.candidate.key.toLowerCase()!==target.key||
    (found.candidate.meta!==null&&found.candidate.meta!==target.meta))return null;
  if(represented.registry===target.registry&&represented.nbt===target.nbt)return found;
  // Primary itempanel atlas is intentionally indexed by lowercase registry+meta
  // and its texture is selected by the display name. Recover an omitted case
  // or NBT only when a fresh selected-server catalog proves one exact variant.
  if(found.candidate.source!=='primary'||represented.registry!==target.registry&&represented.registry!==target.key||
    represented.nbt!==''&&represented.nbt!==target.nbt)return null;
  const entries=evidence?.get(target.key+':'+target.meta)??[];
  if(entries.length!==1)return null;
  const entry=entries[0],entryStack=exactMachineStack(entry.raw);
  if(!entryStack||entryStack.registry!==target.registry||entryStack.meta!==target.meta||entryStack.nbt!==target.nbt)return null;
  const name=found.candidate.displayName?.trim();
  return name&&[entry.displayRu.trim(),entry.displayEn.trim()].includes(name)?found:null;
}
