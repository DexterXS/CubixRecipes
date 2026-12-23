import {describe,expect,test} from 'vitest';
import {literalBestiaryItem,exactBestiaryAtlasIcon,exactBestiaryItemName} from './authoringContext';
import type {AtlasResolvedIcon} from '../../services/atlas/types';
const item=literalBestiaryItem('<minecraft:wool:3>')!;
const icon=(patch:Partial<AtlasResolvedIcon['candidate']>={}):AtlasResolvedIcon=>({
 candidate:{raw:'<minecraft:wool:3>',key:'minecraft:wool',meta:3,quality:'good',source:'primary',size:32,revision:'qa',...patch},
 style:{width:24,height:24,backgroundPosition:'0px 0px'}
});
describe('Bestiary exact read-only authored item context',()=>{
 test('accepts a single literal registry and exact metadata, ignoring only stack count',()=>{
  expect(literalBestiaryItem('<ProjRed|Core:part:2> * 16')).toEqual({raw:'<ProjRed|Core:part:2>',key:'projred|core:part',meta:2});
  expect(literalBestiaryItem('<minecraft:stone>')).toEqual({raw:'<minecraft:stone>',key:'minecraft:stone',meta:0});
 });
 test.each(['<ore:ingotIron>','<minecraft:wool:*>','<minecraft:wool:3> | <minecraft:stone>','<minecraft:potion>.withTag({display:{Name:"A"}})','makeItem()','<minecraft:wool:-1>'])('does not guess %s',expr=>expect(literalBestiaryItem(expr)).toBeNull());
 test('shows only a good non-fallback atlas record for exact registry+meta',()=>{
  expect(exactBestiaryAtlasIcon(item,icon())).toEqual(icon());
  expect(exactBestiaryAtlasIcon(item,icon({meta:0,raw:'<minecraft:wool>'}))).toBeNull();
  expect(exactBestiaryAtlasIcon(item,icon({key:'minecraft:stone',raw:'<minecraft:stone:3>'}))).toBeNull();
  expect(exactBestiaryAtlasIcon(item,icon({quality:'question'}))).toBeNull();
  expect(exactBestiaryAtlasIcon(item,icon({source:'fallback'}))).toBeNull();
  expect(exactBestiaryAtlasIcon(item,icon({raw:'<minecraft:wool:3>.withTag({x:1})'}))).toBeNull();
 });
 test('exact known catalogue names are localized and never invented',()=>{
  const entry={raw:'<minecraft:wool:3>',displayRu:'Голубая шерсть',displayEn:'Light Blue Wool',nbtRaw:null};
  expect(exactBestiaryItemName(item,entry,'ru')).toBe('Голубая шерсть');expect(exactBestiaryItemName(item,entry,'en')).toBe('Light Blue Wool');
  expect(exactBestiaryItemName(item,{...entry,raw:'<minecraft:wool>'},'ru')).toBeNull();
  expect(exactBestiaryItemName(item,{...entry,nbtRaw:'{x:1}'},'ru')).toBeNull();
  expect(exactBestiaryItemName(item,null,'ru')).toBeNull();
 });
});
