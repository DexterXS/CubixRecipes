import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {listManualItemPrices,manualPriceIdentity,mergeEffectiveItemPrices,type ManualItemPricesResponse} from '../../services/api/manualItemPrices';
import type {ItemPricesResponse} from '../../services/api/itemPrices';
import {buildItemPriceIndex} from './itemPrices';
import {buildDerivedPriceIndex,EMPTY_DERIVED_PRICE_INDEX,fetchDerivedPrices,type DerivedPricesResponse} from './derivedPrices';

const EMPTY_MANUAL:ManualItemPricesResponse={revision:0,updated_at:null,prices:[],changes:[]};
export function useRecipePriceEstimates(serverId:string, imported:ItemPricesResponse, importedReady:boolean){
  const [manual,setManual]=useState<{server:string;data:ManualItemPricesResponse;ready:boolean}|null>(null);
  const [derived,setDerived]=useState<DerivedPricesResponse|null>(null);
  const [generation,setGeneration]=useState(0);
  const active=useRef(serverId);active.current=serverId;
  const manualRequest=useRef(0);
  const refreshManual=useCallback(async()=>{
    const serial=++manualRequest.current;
    try{
      const data=await listManualItemPrices(serverId);
      if(active.current===serverId&&manualRequest.current===serial){
        if(Array.isArray(data.prices)&&Array.isArray(data.changes))setManual({server:serverId,data,ready:true});
        else setManual(prev=>prev?.server===serverId?prev:{server:serverId,data:EMPTY_MANUAL,ready:false});
      }
    }catch{
      // Do not discard previously verified prices on a transient failure.
      if(active.current===serverId&&manualRequest.current===serial)
        setManual(prev=>prev?.server===serverId?prev:{server:serverId,data:EMPTY_MANUAL,ready:false});
    }
  },[serverId]);
  useEffect(()=>{
    void refreshManual();
    return ()=>{manualRequest.current++};
  },[refreshManual]);
  const manualSnapshot=manual?.server===serverId?manual.data:EMPTY_MANUAL;
  const manualReady=manual?.server===serverId&&manual.ready;
  const acceptManual=useCallback((data:ManualItemPricesResponse)=>{
    if(active.current!==serverId)return;
    manualRequest.current++;
    setManual({server:serverId,data,ready:true});
  },[serverId]);
  useEffect(()=>{
    const invalidate=()=>{setDerived(null);setGeneration(n=>n+1);};
    const onFocus=()=>{void refreshManual();invalidate();};
    window.addEventListener('focus',onFocus);
    window.addEventListener('cubixrecipes:recipe-price-invalidate',invalidate);
    return ()=>{window.removeEventListener('focus',onFocus);window.removeEventListener('cubixrecipes:recipe-price-invalidate',invalidate);};
  },[refreshManual]);
  useEffect(()=>{
    let cancelled=false;
    // Derived values must correspond to both price revisions. If local
    // proposals cannot be read, imported values still work independently.
    if(importedReady){
      void fetchDerivedPrices().then(value=>{
        if(!cancelled&&value.server_id===serverId&&value.revision===imported.revision&&value.manual_revision===manualSnapshot.revision&&Array.isArray(value.prices))setDerived(value);
      }).catch(()=>{});
    }
    return ()=>{cancelled=true;};
  },[serverId,importedReady,imported.revision,manualSnapshot.revision,generation]);
  const currentDerived=derived?.server_id===serverId&&importedReady&&derived.revision===imported.revision&&derived.manual_revision===manualSnapshot.revision?derived:null;
  const derivedIndex=useMemo(()=>currentDerived?buildDerivedPriceIndex(currentDerived.prices):EMPTY_DERIVED_PRICE_INDEX,[currentDerived]);
  const effectiveIndex=useMemo(()=>buildItemPriceIndex(mergeEffectiveItemPrices(importedReady?imported.prices:[],manualSnapshot.prices)),[importedReady,imported.prices,manualSnapshot.prices]);
  const manualIds=useMemo(()=>new Set(manualSnapshot.prices.map(manualPriceIdentity)),[manualSnapshot.prices]);
  return {manualSnapshot,manualReady,manualSettled:manual?.server===serverId,acceptManual,effectiveIndex,derivedIndex,manualIds,refreshManual};
}
