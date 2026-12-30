import { parseAtlasRaw } from './candidateSelector';
import { normalizeSpriteSourceRect, spriteStyle } from './spriteGeometry';
import type { AtlasResolvedIcon } from './types';
import { apiPath } from '../../config/runtime';

export type Nei3DIconIndex = {version:string; pages:[string,number,number][]; rows:[string,number,number,number,number,number,number][]};
export type Nei3DAccess='preview'|'active';
export const nei3dEndpoint=(access:Nei3DAccess)=>apiPath(access==='active'?'/nei3d':'/admin/nei3d');
export type Nei3DIconLookup = {version:string;serverId:string;access:Nei3DAccess;count:number;resolve:(raw:string,scope?:string|null)=>AtlasResolvedIcon|null;modelKey:(raw:string)=>number|null};

// Exact registry, metadata and tag; never substitute a different NBT variant.
function identity(raw:string):string|null {
  const stack=raw.trim().replace(/\s*\*\s*[1-9]\d*\s*$/,'');
  const parsed=parseAtlasRaw(stack);
  if(!parsed||parsed.wildcardMeta||parsed.key.startsWith('ore:'))return null;
  const tag=/\.withTag\(([\s\S]*)\)$/.exec(stack)?.[1].trim()??'';
  return JSON.stringify([parsed.key,parsed.meta??0,tag]);
}
export function createNei3DIconLookup(index:Nei3DIconIndex,serverId:string,access:Nei3DAccess='preview'):Nei3DIconLookup{
  const table=new Map<string,Nei3DIconIndex['rows'][number]|null>();
  for(const row of index.rows){
    const key=identity(row[0]);const page=index.pages[row[2]];
    if(!key||!page||!Number.isInteger(row[1])||row[1]<1||!Number.isInteger(row[6])||!page[0].startsWith('icons/'))continue;
    const [, , ,x,y,n]=row;
    if(![x,y,n,page[1],page[2]].every(Number.isFinite)||x<0||y<0||n<=0||x+n>page[1]||y+n>page[2])continue;
    if(table.has(key)){
      const previous=table.get(key);
      if(!previous||previous.slice(2).some((value,i)=>value!==row[i+2]))table.set(key,null);
    }else table.set(key,row);
  }
  const find=(raw:string)=>{const key=identity(raw);return key?table.get(key)??null:null};
  return {version:index.version,serverId,access,count:[...table.values()].filter(Boolean).length,
    modelKey:raw=>find(raw)?.[1]??null,
    resolve(raw,scope){
      const row=find(raw);if(!row)return null;
      const [represented,,pageId,x,y,n]=row;const [path,width,height]=index.pages[pageId];
      const url=nei3dEndpoint(access)+'/files/'+path.split('/').map(encodeURIComponent).join('/')+'?version='+encodeURIComponent(index.version)+'&server='+encodeURIComponent(serverId);
      const rect=normalizeSpriteSourceRect({imageUrl:url,x,y,w:n,h:n,atlasWidth:width,atlasHeight:height,coordinateSpace:'pixel'});
      const parsed=parseAtlasRaw(represented);if(!rect||!parsed)return null;
      const style=spriteStyle(rect);if(!style)return null;
      return {candidate:{raw:represented,key:parsed.key,meta:parsed.meta,quality:'good',source:'nei3d',scope,size:32,revision:index.version,x,y,w:n,h:n,imageUrl:url,atlasWidth:width,atlasHeight:height,coordinateSpace:'pixel'},style};
    }};
}
