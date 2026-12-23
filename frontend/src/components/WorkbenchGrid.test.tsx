import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { WorkbenchGrid } from './WorkbenchGrid';
import { splitCellQuantity, withCellQuantity } from './CubeGrid';

afterEach(cleanup);

test('quantities preserve NBT and limit an input stack to 64', () => {
  const item = '<mod:test:*>.withTag({name:"x * 3"})';
  expect(withCellQuantity(item, 65)).toBe(item + ' * 64');
  expect(withCellQuantity(item + ' * 8', 1)).toBe(item);
  expect(splitCellQuantity(item + ' * 64').itemRaw).toBe(item);
});

test('each cube cell sends a unique row and column to the workbench', () => {
  const onCellClick = vi.fn();
  const onCellDrop = vi.fn();
  const matrix = Array.from({length:18}, () => Array.from({length:3}, () => ({raw:null})));
  const {container} = render(<WorkbenchGrid matrix={matrix} displayMode="icons" animationsEnabled={false}
    editorMode="edit" onCellClick={onCellClick} onCellDrop={onCellDrop} onCellChange={vi.fn()}
    onCellContextMenu={vi.fn()} resolveCellTitle={raw => raw} />);
  const cells = container.querySelectorAll('.grid-cell');
  expect(cells).toHaveLength(54);
  cells.forEach((cell, index) => {
    fireEvent.click(cell);
    expect(onCellClick).toHaveBeenLastCalledWith(Math.floor(index / 3), index % 3);
    fireEvent.drop(cell, {dataTransfer:{getData: () => '<minecraft:sand>'}});
    expect(onCellDrop).toHaveBeenLastCalledWith(Math.floor(index / 3), index % 3, '<minecraft:sand>');
  });
});

test('hides mobile quantity editors without hiding non-unit stack badges', () => {
  const matrix = [[{raw: '<minecraft:stone> * 4'}]];
  const {container} = render(<WorkbenchGrid matrix={matrix} displayMode="icons" animationsEnabled={false}
    editorMode="edit" quantityEditor showQuantityEditors={false} onCellClick={vi.fn()} onCellChange={vi.fn()}
    onCellContextMenu={vi.fn()} resolveCellTitle={raw => raw} />);
  const badge = container.querySelector('.cell-quantity-badge');
  expect(badge?.textContent).toBe('×4');
  expect(badge?.tagName).toBe('SPAN');
  expect(container.querySelector('.cell-quantity-popover')).toBeNull();
});
