import {expect,test} from 'vitest';
import {buildItemPriceIndex} from './itemPrices';
import {calculateRecipeCost,formatCost} from './recipeCost';

const rules=buildItemPriceIndex([
  {registryName:'minecraft:iron_ingot',meta:0,flags:['META'],price:2},
  {registryName:'minecraft:gold_ingot',meta:0,flags:['META'],price:3},
  {registryName:'minecraft:stone',meta:0,flags:['META'],price:0.25},
  {registryName:'mod|child:part',meta:0,flags:['META','NBT'],nbt:'{label:"a|b"}',price:4},
  {registryName:'ambiguous:item',meta:0,flags:['META'],price:1},
  {registryName:'ambiguous:item',meta:0,flags:['META'],price:2},
]);

test('ordinary crafting sums every occupied cell and leaves absent or ambiguous prices as X',()=>{
  const cost=calculateRecipeCost([['<minecraft:iron_ingot>','<minecraft:iron_ingot>',null],['<minecraft:gold_ingot>','<missing:part>','<ambiguous:item>']], 'ct_shaped',rules,'<minecraft:stone>',4);
  expect(cost).toMatchObject({filled:5,unknown:2,knownMin:7,knownMax:7,resultCount:4,resultMin:1});
  expect(formatCost(cost.knownMin,cost.knownMax,cost.unknown)).toBe('7 куб + X');
  expect(cost.parts[0]).toMatchObject({slots:2,min:2,max:2});
});
test('hypercube counts quantities on all six faces and gives a range for priced alternatives',()=>{
  const matrix=Array.from({length:18},()=>[null,null,null] as (string|null)[]);
  matrix[0][0]='<minecraft:iron_ingot> * 3 | <minecraft:gold_ingot> * 4';
  matrix[17][2]='<minecraft:stone> * 64';
  matrix[7][1]='<mod|child:part>.withTag({label:"a|b"}) * 2';
  const cost=calculateRecipeCost(matrix,'hypercube',rules,'<minecraft:gold_ingot>',2);
  expect(cost).toMatchObject({filled:3,unknown:0,knownMin:30,knownMax:36,resultMin:6});
  expect(formatCost(30,36,0)).toBe('30–36 куб');
});
test('an alternative with unpriced input, wildcard, or reusable ingredient cannot silently count as free',()=>{
  const cost=calculateRecipeCost([['<minecraft:iron_ingot> | <missing:part>','<minecraft:gold_ingot:*>','<minecraft:iron_ingot>.reuse()'],['<minecraft:iron_ingot>.noReturn() * 2',null,null]],'hypercube',rules,null,1);
  expect(cost).toMatchObject({filled:4,unknown:3,knownMin:4,knownMax:4});
  expect(formatCost(0,0,1)).toBe('X куб');
});
test('CubixCraft large stacks are counted and ordinary crafting ignores unsupported stack quantity',()=>{
  expect(calculateRecipeCost([['<minecraft:iron_ingot> * 1000']],'cubixcraft_shaped',rules,null,1).knownMin).toBe(2000);
  expect(calculateRecipeCost([['<minecraft:iron_ingot> * 64']],'ct_shaped',rules,null,1).knownMin).toBe(2);
});
test('empty matrices have no cost and missing output price is null',()=>{
  expect(calculateRecipeCost([[null,'null','']],'hypercube',rules,'<missing:part>',1)).toMatchObject({filled:0,unknown:0,knownMin:0,resultMin:null});
});

test('derived partial price contributes known subtotal and X, installed rule remains authoritative',()=>{
  const derived=new Map([
    ['<missing:part>',{raw:'<missing:part>',price:5,incomplete:true,unpriced_options:false,recipe_id:'a',recipe_count:1}],
    ['<minecraft:iron_ingot>',{raw:'<minecraft:iron_ingot>',price:1,incomplete:false,unpriced_options:false,recipe_id:'b',recipe_count:1}]
  ]);
  const calc=calculateRecipeCost([['<missing:part> * 2','<minecraft:iron_ingot>']],'hypercube',rules,null,1,derived);
  expect(calc).toMatchObject({knownMin:12,knownMax:12,unknown:1});
  expect(formatCost(calc.knownMin,calc.knownMax,calc.unknown)).toBe('12 куб + X');
});
