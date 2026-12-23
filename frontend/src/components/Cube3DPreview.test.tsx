import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CUBE_FACES } from './CubeGrid';
import { Cube3DPreview } from './Cube3DPreview';

afterEach(cleanup);

function matrices() {
  return CUBE_FACES.map((_, face) => Array.from({ length: 3 }, (_, row) => Array.from({ length: 3 }, (_, col) => ({
    raw: row === 0 && col === 0 && face !== 1 ? '<minecraft:stone>' : null,
  }))));
}

test('renders all six labelled faces and synchronizes a tapped face', () => {
  const onSelectFace = vi.fn();
  const { container, getByRole, getAllByRole } = render(
    <Cube3DPreview faces={CUBE_FACES} matrices={matrices()} activeFace={0} onSelectFace={onSelectFace} />,
  );

  expect(getAllByRole('button')).toHaveLength(6);
  expect(getByRole('button', { name: /Грань Право/ }).getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(getByRole('button', { name: /Грань Право/ }));
  expect(onSelectFace).toHaveBeenCalledWith(3);
  expect(container.querySelector('.cube-3d-object')?.getAttribute('style')).toContain('--cube-rotation-y: -90deg');
});

test('drag rotates the preview without selecting a face', () => {
  const onSelectFace = vi.fn();
  const { container, getByRole, getByText } = render(
    <Cube3DPreview faces={CUBE_FACES} matrices={matrices()} activeFace={0} onSelectFace={onSelectFace} />,
  );
  const scene = getByRole('group', { name: 'Поворот 3D-куба' });
  const object = container.querySelector('.cube-3d-object');
  const before = object?.getAttribute('style');
  const pointer = (kind: string, clientX: number, clientY: number) => {
    const event = new MouseEvent(kind, { bubbles: true, clientX, clientY });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    fireEvent(scene, event);
  };
  pointer('pointerdown', 10, 10);
  pointer('pointermove', 80, 30);
  pointer('pointerup', 80, 30);
  expect(onSelectFace).not.toHaveBeenCalled();
  expect(object?.getAttribute('style')).not.toBe(before);
  expect(object?.getAttribute('style')).not.toContain('NaN');
  expect(object?.getAttribute('style')).toContain('--cube-rotation-x: -29deg');
  expect(getByText(/Текущая грань:/).textContent).toContain('Перед');
});
