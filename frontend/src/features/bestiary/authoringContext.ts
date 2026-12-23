import type { AtlasResolvedIcon } from '../../services/atlas/types';
export type BestiaryLiteralItem={raw:string;key:string;meta:number};
/** Conservative display-only lookup: no guessing OreDict, wildcard or NBT variants. */
export function literalBestiaryItem(source:string):BestiaryLiteralItem|null {
 const match=/^<([A-Za-z0-9_|.-]+:[A-Za-z0-9_./-]+)(?::(\d+))?>(?:\s*\*\s*\d+)?$/.exec(source.trim());
 if(!match||/^ore:/i.test(match[1]))return null;
 const meta=Number(match[2]??0);
 if(!Number.isSafeInteger(meta)||meta<0)return null;
 return {raw:'<'+match[1]+(match[2]!==undefined?':'+meta:'')+'>',key:match[1].toLowerCase(),meta};
}
export function exactBestiaryAtlasIcon(item:BestiaryLiteralItem,found:AtlasResolvedIcon|null):AtlasResolvedIcon|null{
 if(!found?.style||found.candidate.source==='fallback'||found.candidate.quality!=='good')return null;
 const candidate=found.candidate;
 if(candidate.key.toLowerCase()!==item.key)return null;
 const represented=literalBestiaryItem(candidate.raw);
 // Same registry+metadata, and never an opaque/wildcard/NBT atlas variant.
 if(!represented||represented.key!==item.key||represented.meta!==item.meta||(candidate.meta!==null&&candidate.meta!==item.meta))return null;
 return found;
}
export function exactBestiaryItemName(item:BestiaryLiteralItem,entry:{raw:string;displayRu:string;displayEn:string;nbtRaw?:string|null}|null,lang:'ru'|'en'):string|null {
 if(!entry||entry.nbtRaw)return null;
 const represented=literalBestiaryItem(entry.raw);
 if(!represented||represented.key!==item.key||represented.meta!==item.meta)return null;
 const label=lang==='ru'?(entry.displayRu||entry.displayEn):(entry.displayEn||entry.displayRu);
 return label.trim()||null;
}
