import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';

export interface CubePreviewFace {
  id: string;
  label: string;
  color: string;
}

export interface Cube3DPreviewProps {
  faces: readonly CubePreviewFace[];
  matrices: readonly ({ raw: string | null }[][])[];
  activeFace: number;
  onSelectFace: (index: number) => void;
}

export const FACE_ROTATIONS = [
  { x: -18, y: -24 }, // front, with an isometric-like three-face view
  { x: -18, y: 180 }, // back
  { x: -18, y: 90 },  // left (compensates the face's -90° local transform)
  { x: -18, y: -90 }, // right (compensates the face's +90° local transform)
  { x: -90, y: 0 },   // top
  { x: 90, y: 0 },    // bottom
] as const;

function filledCount(matrix: { raw: string | null }[][]): number {
  return matrix.reduce((total, row) => total + row.filter(cell => {
    const raw = String(cell?.raw ?? '').trim();
    return raw !== '' && raw !== 'null';
  }).length, 0);
}

/** A visual-only cube. It never writes to the recipe matrix; selecting a face
 * only changes which existing 3×3 editor is shown below it. */
export function Cube3DPreview({ faces, matrices, activeFace, onSelectFace }: Cube3DPreviewProps) {
  const [rotation, setRotation] = useState({ x: -18, y: -28 });
  const pointer = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const target = FACE_ROTATIONS[activeFace] ?? FACE_ROTATIONS[0];
    setRotation(target);
  }, [activeFace]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    dragged.current = false;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) + Math.abs(dy) < 3) return;
    if (!start.moved) event.currentTarget.setPointerCapture?.(event.pointerId);
    start.moved = true;
    dragged.current = true;
    start.x = event.clientX;
    start.y = event.clientY;
    setRotation(current => ({
      x: Math.max(-90, Math.min(90, current.x - dy * 0.55)),
      y: current.y + dx * 0.55,
    }));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current?.id === event.pointerId) {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }
      pointer.current = null;
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      const step = event.shiftKey ? 30 : 15;
      setRotation(current => ({
        x: Math.max(-90, Math.min(90, current.x + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0))),
        y: current.y + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0),
      }));
      return;
    }
    if (event.key === 'Home') setRotation({ x: -18, y: -28 });
  }

  function selectFace(index: number) {
    const target = FACE_ROTATIONS[index] ?? FACE_ROTATIONS[0];
    setRotation(target);
    onSelectFace(index);
  }

  const cubeStyle = { '--cube-rotation-x': `${rotation.x}deg`, '--cube-rotation-y': `${rotation.y}deg` } as CSSProperties;
  return (
    <section className="cube-3d-preview" aria-label="3D-просмотр граней гиперкуба">
      <div className="cube-3d-hint">Потяните куб или выберите грань · стрелки меняют ракурс</div>
      <div className="cube-3d-current" aria-live="polite">Текущая грань: <strong>{faces[activeFace]?.label ?? 'Перед'}</strong></div>
      <div
        className="cube-3d-scene"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        role="group"
        aria-label="Поворот 3D-куба"
      >
        <div className="cube-3d-object" style={cubeStyle}>
          {faces.map((face, index) => {
            const count = filledCount(matrices[index] ?? []);
            return (
              <button
                key={face.id}
                type="button"
                className={`cube-3d-face cube-3d-face-${face.id} ${index === activeFace ? 'is-selected' : ''}`.trim()}
                data-face={face.id}
                data-face-color={face.color}
                aria-pressed={index === activeFace}
                aria-label={`Грань ${face.label}, ${count} из 9 заполнено`}
                onClick={() => {
                  if (!dragged.current) selectFace(index);
                  dragged.current = false;
                }}
              >
                <span className="cube-3d-face-label">{face.label}</span>
                <span className="cube-3d-face-count">{count}/9</span>
                <span className="cube-3d-mini-grid" aria-hidden="true">
                  {(matrices[index] ?? []).flatMap((row, rowIndex) => row.map((cell, colIndex) => (
                    <span key={`${rowIndex}-${colIndex}`} className={`cube-3d-mini-cell ${cell?.raw && cell.raw !== 'null' ? 'is-filled' : ''}`.trim()} />
                  )))}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
