import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { calculateRecipeCost, formatCost, priceNumber } from './recipeCost';
import type { DerivedPriceIndex } from './derivedPrices';
import type { ItemPriceIndex } from './itemPrices';
import './RecipeCostStrip.css';

interface Props{
  matrix: readonly (readonly (string|null|undefined)[])[];
  recipeType:string;
  priceIndex:ItemPriceIndex;
  derivedIndex?:DerivedPriceIndex;
  outputRaw:string|null;
  outputCount:number;
  available:boolean;
  loading:boolean;
  resolveTitle:(raw:string)=>string;
}
export function RecipeCostStrip({matrix,recipeType,priceIndex,derivedIndex,outputRaw,outputCount,available,loading,resolveTitle}:Props){
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const close=useRef<HTMLButtonElement>(null);
  const cost=useMemo(()=>calculateRecipeCost(matrix,recipeType,priceIndex,outputRaw,outputCount,derivedIndex),[matrix,recipeType,priceIndex,outputRaw,outputCount,derivedIndex]);
  const summary=cost.filled ? formatCost(cost.knownMin,cost.knownMax,cost.unknown) : '—';
  useEffect(()=>{
    if(!open)return;
    close.current?.focus();
    const handler=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setOpen(false);}else if(event.key==='Tab'){event.preventDefault();close.current?.focus();}};
    window.addEventListener('keydown',handler);
    return ()=>{window.removeEventListener('keydown',handler);trigger.current?.focus();};
  },[open]);
  return <>
    <button ref={trigger} className="recipe-cost-strip" type="button" aria-label="Стоимость крафта по минимальным ценам" aria-expanded={open} onClick={()=>setOpen(true)}>
      <span className="recipe-cost-label">💰 Стоимость крафта</span>
      <strong aria-live="polite">{loading?'Загрузка…':summary}</strong>
      {!loading&&cost.unknown>0&&<small className="recipe-cost-unknown">{cost.unknown} без цены</small>}
      <span aria-hidden="true">›</span>
    </button>
    {open&&createPortal(<div className="recipe-cost-backdrop" onClick={()=>setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label="Расчёт стоимости рецепта" className="recipe-cost-dialog" onClick={e=>e.stopPropagation()}>
        <header><h2>💰 Стоимость крафта</h2><button ref={close} type="button" className="ghost-button" aria-label="Закрыть калькулятор" onClick={()=>setOpen(false)}>✕</button></header>
        <div className="recipe-cost-metrics">
          <div><small>За весь крафт</small><strong>{loading?'Загрузка…':summary}</strong></div>
          {outputRaw&&<div><small>За 1 шт. результата</small><strong>{cost.filled?formatCost(cost.knownMin/cost.resultCount,cost.knownMax/cost.resultCount,cost.unknown):'—'}</strong></div>}
          {outputRaw&&<div><small>Мин. цена результата ×{cost.resultCount}</small><strong>{cost.resultMin===null?'X куб':priceNumber(cost.resultMin)+' куб'}</strong></div>}
        </div>
        <p>Оценка прямых ингредиентов по минималкам, а не рыночная цена. {cost.unknown? 'X — неизвестная часть стоимости ('+cost.unknown+' ячеек). ':''}{!available?'Минимальные цены для выбранного сервера пока не загружены.':''}</p>
        <div className="recipe-cost-lines">
          {cost.parts.map(part=><div key={part.raw} className="recipe-cost-line">
             <div><strong>{resolveTitle(part.raw)||part.raw}</strong><code>{part.raw}</code>{part.reason&&<small>{part.reason}</small>}</div>
             <span>×{part.slots} яч.</span><b>{part.min===null||part.max===null?'X куб':formatCost(part.min*part.slots,part.max*part.slots,part.incomplete?1:0)}</b>
          </div>)}
          {!cost.filled&&<p>Добавьте ингредиенты в рецепт.</p>}
        </div>
      </section>
    </div>,document.body)}
  </>;
}
