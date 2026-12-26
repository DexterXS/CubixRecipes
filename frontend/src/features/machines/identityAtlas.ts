import {itemFromRaw} from './model';
import type {AtlasCandidate,AtlasResolvedIcon} from '../../services/atlas/types';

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
  const seen=new Set<string>();
  for(const entry of entries){
    const stack=exactMachineStack(entry.raw);
    if(!stack)continue;
    const k=stack.key+':'+stack.meta;
    const signature=JSON.stringify([stack.registry,stack.meta,stack.nbt,entry.displayRu.trim(),entry.displayEn.trim()]);
    if(seen.has(signature))continue;
    seen.add(signature);
    const group=result.get(k)??[];
    group.push(entry);result.set(k,group);
  }
  return result;
}

function normalizedName(value:string):string{
  return value.normalize('NFKC').toLocaleLowerCase().replace(/ё/g,'е').replace(/[_-]+/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

/** Use the same atlas registry as NEI, but reject cross-item and ambiguous matches before ranking. */
export function exactMachineIdentityAtlasCandidate(raw:string,candidate:AtlasCandidate,evidence?:MachineIdentityEvidence):boolean{
  const target=exactMachineStack(raw);
  if(!target||candidate.source==='fallback'||candidate.quality!=='good')return false;
  const represented=exactMachineStack(candidate.raw);
  if(!represented||represented.key!==target.key||represented.meta!==target.meta||
    candidate.key.toLowerCase()!==target.key||
    (candidate.meta!==null&&candidate.meta!==target.meta))return false;
  if(represented.registry===target.registry&&represented.nbt===target.nbt)return true;
  // Both primary and backend/legacy ZIP registries can lowercase registry IDs.
  // Case-only normalization is harmless only when the selected catalog proves
  // a unique variant. Omitted NBT needs additional matching display evidence.
  if((candidate.source!=='primary'&&candidate.source!=='zip')||
    (represented.registry!==target.registry&&represented.registry!==target.key)||
    (represented.nbt!==''&&represented.nbt!==target.nbt))return false;
  const entries=evidence?.get(target.key+':'+target.meta)??[];
  if(entries.length!==1)return false;
  const entry=entries[0],entryStack=exactMachineStack(entry.raw);
  if(!entryStack||entryStack.registry!==target.registry||entryStack.meta!==target.meta||entryStack.nbt!==target.nbt)return false;
  if(represented.nbt===target.nbt)return true;
  if(candidate.source!=='primary')return false;
  const name=normalizedName(candidate.displayName??'');
  return Boolean(name&&[normalizedName(entry.displayRu),normalizedName(entry.displayEn)].includes(name));
}

export function exactMachineIdentityAtlasIcon(raw:string,found:AtlasResolvedIcon|null,evidence?:MachineIdentityEvidence):AtlasResolvedIcon|null{
  return found?.style&&exactMachineIdentityAtlasCandidate(raw,found.candidate,evidence)?found:null;
}
