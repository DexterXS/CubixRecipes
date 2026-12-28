// @vitest-environment jsdom
import {act,cleanup,renderHook,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {useRecipePriceEstimates} from './useRecipePriceEstimates';
import {matchIndexedItemPrice} from './itemPrices';
import type {ManualItemPricesResponse} from '../../services/api/manualItemPrices';
const manual=vi.hoisted(()=>vi.fn());const derived=vi.hoisted(()=>vi.fn());
vi.mock('../../services/api/manualItemPrices',async load=>({...await load<typeof import('../../services/api/manualItemPrices')>(),listManualItemPrices:manual}));
vi.mock('./derivedPrices',async load=>({...await load<typeof import('./derivedPrices')>(),fetchDerivedPrices:derived}));
const rule=(price:number)=>({registryName:'minecraft:iron_ingot',meta:0,flags:['META' as const],price});
const snapshot=(price:number):ManualItemPricesResponse=>({revision:2,updated_at:null,prices:[rule(price)],changes:[]});
const imported={revision:1,updated_at:null,prices:[rule(2)]};
beforeEach(()=>{manual.mockReset();derived.mockReset().mockRejectedValue(new Error('no derived fixture'));});afterEach(cleanup);
test('manual price settles only for the selected server; delayed previous scope never appears',async()=>{let resolveOld!:(v:ManualItemPricesResponse)=>void,resolveNew!:(v:ManualItemPricesResponse)=>void;manual.mockImplementation((server:string)=>new Promise(resolve=>{if(server==='hitech')resolveOld=resolve;else resolveNew=resolve;}));const {result,rerender}=renderHook(({server,ready}:{server:string;ready:boolean})=>useRecipePriceEstimates(server,imported,ready),{initialProps:{server:'hitech',ready:true}});expect(result.current.manualSettled).toBe(false);rerender({server:'hitech-mobile',ready:false});expect(result.current.manualSettled).toBe(false);await act(()=>resolveOld(snapshot(99)));expect(result.current.manualSettled).toBe(false);expect(result.current.effectiveIndex.rules).toHaveLength(0);await act(()=>resolveNew(snapshot(7)));await waitFor(()=>expect(result.current.manualSettled).toBe(true));expect(matchIndexedItemPrice('<minecraft:iron_ingot>',result.current.effectiveIndex)).toMatchObject({status:'exact',price:7});rerender({server:'hitech-mobile',ready:true});expect(matchIndexedItemPrice('<minecraft:iron_ingot>',result.current.effectiveIndex)).toMatchObject({status:'exact',price:7});});
test('failed or malformed manual source is settled but does not fabricate overrides',async()=>{manual.mockResolvedValue({prices:[]});const {result}=renderHook(()=>useRecipePriceEstimates('hitech',imported,true));await waitFor(()=>expect(result.current.manualSettled).toBe(true));expect(result.current.manualReady).toBe(false);expect(matchIndexedItemPrice('<minecraft:iron_ingot>',result.current.effectiveIndex)).toMatchObject({status:'exact',price:2});});
