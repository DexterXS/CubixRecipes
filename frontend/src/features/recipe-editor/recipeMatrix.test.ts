import { expect, test } from 'vitest';

import { matrixForRecipeSource, normalizeGridSize, ordinaryDisplaySize, padOrdinaryDisplay, writeDisplayedCell, recipeTypeFromCraftMode, resizeMatrix } from './recipeMatrix';

test('soft shaped recipe source trims empty matrix edges', () => {
  const source = matrixForRecipeSource([
    [null, null, null],
    [null, '<minecraft:stick>', null],
    [null, null, null],
  ], 'ct_shaped', 'soft');

  expect(source).toEqual([['<minecraft:stick>']]);
});

test('strict and shapeless recipe sources preserve empty matrix positions', () => {
  const matrix = [
    [null, '<minecraft:stick>'],
    [null, null],
  ];

  expect(matrixForRecipeSource(matrix, 'ct_shaped', 'strict')).toEqual(matrix);
  expect(matrixForRecipeSource(matrix, 'ct_shapeless', 'soft')).toEqual(matrix);
});

test('recipe type and matrix sizing helpers keep supported grid sizes', () => {
  expect(normalizeGridSize(1)).toBe(2);
  expect(normalizeGridSize(3)).toBe(3);
  expect(normalizeGridSize(9)).toBe(9);
  expect(recipeTypeFromCraftMode('shapeless', 3)).toBe('ct_shapeless');
  expect(recipeTypeFromCraftMode('shaped', 9)).toBe('avaritia_extreme_shaped');
  expect(recipeTypeFromCraftMode('cubixcraft', 9)).toBe('cubixcraft_shaped');
  expect(matrixForRecipeSource([[null, '<minecraft:stone>*4']], 'cubixcraft_shaped', 'strict')).toEqual([[null, '<minecraft:stone>*4']]);
  expect(resizeMatrix([['<minecraft:stick>']], 2)).toEqual([
    ['<minecraft:stick>', null],
    [null, null],
  ]);
});

test('ordinary display uses bounding dimensions, pads without rewriting and grows only on real outside placement',()=>{
  const source = [[{raw:'a',resolution:'A'},{raw:'b',resolution:'B'},{raw:'c',resolution:'C'}]];
  const empty=()=>({raw:'',resolution:''});
  expect(ordinaryDisplaySize(source,'ct_shaped')).toBe(3);
  expect(padOrdinaryDisplay(source,'ct_shaped',empty)).toHaveLength(3);
  expect(source).toHaveLength(1);
  expect(writeDisplayedCell(source,'ct_shaped',1,1,false,empty,empty)).toBe(source);
  const interior=writeDisplayedCell(source,'ct_shaped',0,1,true,empty,()=>({raw:'x',resolution:''}));
  expect(interior).toHaveLength(1);
  const grown=writeDisplayedCell(interior,'ct_shaped',2,2,true,empty,()=>({raw:'y',resolution:''}));
  expect(grown).toHaveLength(3);expect(grown[0][0]).toBe(source[0][0]);expect(grown[2][2].raw).toBe('y');
  expect(ordinaryDisplaySize([[1],[2]],'ct_shapeless')).toBe(2);
  for(const type of ['hypercube','avaritia_extreme_shaped','cubixcraft_shaped'])expect(padOrdinaryDisplay(source,type,empty)).toBe(source);
});
