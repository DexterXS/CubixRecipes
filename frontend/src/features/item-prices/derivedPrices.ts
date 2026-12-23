import { apiPath, request } from '../../services/api/client';
import { canonicalManualNbt } from '../../services/api/manualItemPrices';

export type DerivedPrice = {raw:string;price:number;incomplete:boolean;unpriced_options:boolean;recipe_id:string|null;recipe_count:number};
export type DerivedPricesResponse = {prices:DerivedPrice[];server_id:string;revision:number;manual_revision:number;recipe_revision:string;limited:boolean};
export type DerivedPriceIndex = Map<string,DerivedPrice>;
export const EMPTY_DERIVED_PRICE_INDEX:DerivedPriceIndex=new Map();

export function derivedKey(raw:string):string|null{
  const value=raw.trim().replace(/\s*\*\s*\d+\s*$/,'');
  const match=value.match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9]+))?>(?:\.withTag\(([\s\S]*)\))?$/);
  if(!match||match[1].startsWith('ore:')||match[2]==='32767')return null;
  const meta=Number(match[2]||0);
  const nbt=canonicalManualNbt(match[3]);
  return '<'+match[1]+(meta?':'+meta:'')+'>'+(nbt?'.withTag('+nbt+')':'');
}
export function buildDerivedPriceIndex(rows:readonly DerivedPrice[]):DerivedPriceIndex{
  const map:DerivedPriceIndex=new Map();
  const aliases=new Map<string,DerivedPrice|null>();
  for(const row of rows){
    const key=derivedKey(row.raw);
    if(key&&Number.isFinite(row.price)&&row.price>=0){
      map.set(key,row);
      const folded=key.replace(/^<([^>]+)>/,(_,v)=>'<'+v.toLowerCase()+'>');
      aliases.set(folded,aliases.has(folded)&&aliases.get(folded)?.raw!==row.raw?null:row);
    }
  }
  for(const [folded,row] of aliases)if(row)map.set("fold:"+folded,row);
  return map;
}
export function lookupDerivedPrice(raw:string,index:DerivedPriceIndex):DerivedPrice|undefined{
  const key=derivedKey(raw);
  return key?(index.get(key)??index.get("fold:"+key.replace(/^<([^>]+)>/,(_,v)=>"<"+v.toLowerCase()+">"))):undefined;
}
export function fetchDerivedPrices():Promise<DerivedPricesResponse>{
  return request<DerivedPricesResponse>(apiPath('/item-prices/derived'));
}
