import {useMemo} from 'react';
import type {RecipeDraftTemplate} from '../../types';
import type {ItemPriceIndex} from '../item-prices/itemPrices';
import type {DerivedPriceIndex} from '../item-prices/derivedPrices';
import {calculateRecipeCost,formatCost} from '../item-prices/recipeCost';
import {toCellMatrix} from '../recipe-editor/recipeMatrix';
import './DraftRecipeCost.css';

export type DraftPricing={priceIndex:ItemPriceIndex;derivedIndex:DerivedPriceIndex;state:'loading'|'ready'|'unavailable';partialSources?:boolean;};

/** A legacy parser may encode quantity only in the output expression. Use the
 * explicit saved output_amount first, as the ordinary recipe editor does. */
export function draftOutputCount(draft:RecipeDraftTemplate):number{
 const explicit=draft.recipe.output_amount;
 if(Number.isSafeInteger(explicit)&&Number(explicit)>0)return Number(explicit);
 const suffix=draft.recipe.output.raw.match(/\s*\*\s*(\d+)\s*$/s)??draft.outputRaw.match(/\s*\*\s*(\d+)\s*$/s);
 const count=suffix?Number(suffix[1]):1;
 return Number.isSafeInteger(count)&&count>0?count:1;
}

/** Renders the direct inputs of this saved variant, never the output's price.
 * Price data is supplied by the already scoped recipe editor, no requests. */
export function DraftRecipeCost({draft,pricing}:{draft:RecipeDraftTemplate;pricing:DraftPricing}){
 const resultCount=draftOutputCount(draft);
 const cost=useMemo(()=>pricing.state==='ready'?calculateRecipeCost(toCellMatrix(draft.recipe),draft.recipe.recipe_type,pricing.priceIndex,null,resultCount,pricing.derivedIndex):null,[draft.recipe.matrix,draft.recipe.recipe_type,pricing.state,pricing.priceIndex,pricing.derivedIndex,resultCount]);
 const full=cost?.filled?formatCost(cost.knownMin,cost.knownMax,cost.unknown):null;
 const per=cost&&full&&resultCount>1?formatCost(cost.knownMin/resultCount,cost.knownMax/resultCount,cost.unknown):null;
 const state=pricing.state!=='ready'?pricing.state:!cost?.filled?'empty':cost.unknown?'partial':'complete';
 const tooltip='Оценка прямых ингредиентов по минимальным и расчётным ценам выбранного сервера, не цена результата.'+(cost?.unknown?' X — неизвестная часть стоимости ('+cost.unknown+' яч.).':'')+(pricing.partialSources?' Часть источников цен недоступна.':'');
 return <div className="draft-template-cost" data-cost-state={state} title={tooltip} aria-label={`draft-cost-${draft.id}`}>
   <small>{resultCount>1?`Крафт ×${resultCount}`:'Стоимость крафта'}</small>
   <b>{state==='loading'?'Загрузка…':state==='unavailable'?'Цены недоступны':full??'Нет ингредиентов'}</b>
   {per&&<span>{per} / шт.</span>}
   {state==='partial'&&<small>Неполная · {cost?.unknown} яч.</small>}
   {state==='complete'&&pricing.partialSources&&<small>Часть источников недоступна</small>}
 </div>;
}
