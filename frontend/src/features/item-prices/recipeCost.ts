import { matchIndexedItemPrice, type ItemPriceIndex } from './itemPrices';
import { findBalancedCallEnd, normalizeRecipeIngredientRaw, splitTopLevelAlternatives } from '../recipe-editor/recipeIngredientRaw';

export type CostPart = {
  raw: string;
  slots: number;
  min: number | null;
  max: number | null;
  reason?: string;
};
export type RecipeCost = {
  filled: number;
  unknown: number;
  knownMin: number;
  knownMax: number;
  parts: CostPart[];
  resultCount: number;
  resultMin: number | null;
};

function priceBranch(raw: string, countedSlots: boolean, index: ItemPriceIndex): { value: number | null; reason?: string } {
  const match=raw.match(/^(<[^<>]+>)/);
  if (!match) return { value:null,reason:'Некорректный предмет' };
  let end=match[0].length;
  if (raw.startsWith('.withTag(',end)) {
    const close=findBalancedCallEnd(raw,end+'.withTag('.length-1);
    if(close<0) return {value:null,reason:'Некорректный NBT'};
    end=close+1;
  }
  const exactRaw=raw.slice(0,end);
  if(exactRaw.startsWith('<ore:')) return {value:null,reason:'OreDict: цена зависит от выбранного предмета'};
  const suffix=raw.slice(end).trim();
  const amount=suffix.match(/\s*\*\s*(\d+)\s*$/);
  const modifier=amount ? suffix.slice(0,amount.index).trim() : suffix;
  if(modifier && modifier!=='.noReturn()'){
    return {value:null,reason:'Возвращаемый или изменяемый предмет: расход неизвестен'};
  }
  const quantity=countedSlots && amount ? Number(amount[1]) : 1;
  if(!Number.isSafeInteger(quantity)||quantity<1)return {value:null,reason:'Некорректное количество'};
  const found=matchIndexedItemPrice(exactRaw,index);
  if(found.status!=='exact') return {value:null,reason:found.status==='ambiguous'?'Несколько различных минимальных цен':found.status==='uncertain'?found.reason:'Минимальная цена отсутствует'};
  const value=found.price*quantity;
  return Number.isFinite(value)?{value}:{value:null,reason:'Не удалось определить сумму'};
}

/** Estimate value from the actual serialized ingredient semantics, not market
 * price or recursive production cost. Unknown alternatives remain unknown;
 * never silently choose the priced branch or treat missing price as zero. */
export function calculateRecipeCost(
  matrix: readonly (readonly (string | null | undefined)[])[],
  recipeType: string,
  index: ItemPriceIndex,
  outputRaw: string | null,
  outputCount: number
): RecipeCost {
  const countedSlots=recipeType==='hypercube'||recipeType==='cubixcraft_shaped';
  const grouped=new Map<string,CostPart>();
  let filled=0,unknown=0,knownMin=0,knownMax=0;
  for(const row of matrix){
    for(const entry of row){
      if(!entry?.trim()||entry.trim()==='null')continue;
      filled++;
      const raw=normalizeRecipeIngredientRaw(entry,recipeType==='hypercube');
      let part=grouped.get(raw);
      if(!part){
        const choices=splitTopLevelAlternatives(raw).map(v=>priceBranch(v,countedSlots,index));
        const none=choices.find(v=>v.value===null);
        const exact=choices.map(v=>v.value as number);
        const reason=!choices.length?'Некорректный ингредиент':none?.reason;
        part={raw,slots:0,min:reason?null:Math.min(...exact),max:reason?null:Math.max(...exact),reason};
        grouped.set(raw,part);
      }
      part.slots++;
      if(part.min===null||part.max===null)unknown++;
      else {knownMin+=part.min;knownMax+=part.max;}
    }
  }
  const resultCount=Math.max(1,Math.trunc(Number(outputCount)||1));
  const result=outputRaw ? priceBranch(normalizeRecipeIngredientRaw(outputRaw),false,index).value : null;
  return {filled,unknown,knownMin,knownMax,parts:[...grouped.values()],resultCount,resultMin:result===null?null:result*resultCount};
}

export const priceNumber=(value:number)=>new Intl.NumberFormat('ru-RU',{maximumSignificantDigits:12}).format(value);
export function formatCost(min:number,max:number,unknown:number):string {
  const same=Math.abs(max-min)<=Number.EPSILON*Math.max(1,Math.abs(max),Math.abs(min))*8;
  const amount=same?priceNumber(min):priceNumber(min)+'–'+priceNumber(max);
  if(unknown&&min===0&&max===0)return 'X куб';
  return amount+' куб'+(unknown?' + X':'');
}
