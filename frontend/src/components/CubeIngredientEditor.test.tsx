// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CubeIngredientEditor, serializeCubeBranches, splitCubeAlternatives, summarizeCubeResources } from './CubeIngredientEditor';
afterEach(cleanup);
describe('Cube ingredient editing', () => {
  it('keeps NBT pipes and different branch quantities', () => {
    const raw = '<minecraft:book>.withTag({Name:"A|B"}).reuse() * 2 | <minecraft:iron_ingot> * 64';
    expect(splitCubeAlternatives(raw)).toHaveLength(2);
    expect(serializeCubeBranches([{item:'<minecraft:book>.withTag({Name:"A|B"}).reuse()',count:'2'},{item:'<minecraft:iron_ingot>',count:'64'}])).toBe(raw);
  });
  it('rejects invalid counts, unknown modifiers, unbalanced tags and injected statements', () => {
    for (const raw of ['<minecraft:stone>.bad()', '<minecraft:stone>.withTag({foo:1);evil()}', '<minecraft:stone>;evil()']) expect(() => serializeCubeBranches([{item:raw,count:'1'}])).toThrow();
    expect(() => serializeCubeBranches([{item:'<minecraft:stone>',count:'65'}])).toThrow();
  });
  it('changes each alternative independently and applies valid expression', () => {
    const apply = vi.fn();
    render(<CubeIngredientEditor raw="<minecraft:stone> * 2" onApply={apply} onClose={vi.fn()} />);
    fireEvent.click(screen.getByText('＋ Добавить вариант'));
    fireEvent.change(screen.getByLabelText('Предмет 2'), {target:{value:'<minecraft:dirt>'}});
    fireEvent.change(screen.getByLabelText('Количество варианта 2'), {target:{value:'3'}});
    fireEvent.click(screen.getByText('Применить'));
    expect(apply).toHaveBeenCalledWith('<minecraft:stone> * 2 | <minecraft:dirt> * 3');
  });
  it('counts exact items and alternatives separately', () => {
    const result = summarizeCubeResources([[{raw:'<minecraft:stone> * 2'},{raw:'<minecraft:stone> * 3'},{raw:'<minecraft:dirt> * 2 | <minecraft:sand> * 4'}]]);
    expect(result.filled).toBe(3);
    expect(result.required).toEqual([['<minecraft:stone>',5]]);
    expect(result.choices).toEqual([['<minecraft:dirt> ×2 или <minecraft:sand> ×4',1]]);
  });
});
