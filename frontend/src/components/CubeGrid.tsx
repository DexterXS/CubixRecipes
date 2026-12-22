import { type MouseEvent, type ReactNode, useMemo, useState } from 'react';
import { RecipeGrid, type RecipeGridProps } from './RecipeGrid';
import './CubeGrid.css';

export type CubeFaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

export interface CubeFaceDefinition {
  id: CubeFaceId;
  label: string;
  color: string;
  offset: number;
}

export const CUBE_FACES: readonly CubeFaceDefinition[] = [
  { id: 'front', label: 'Перед', color: 'yellow', offset: 0 },
  { id: 'back', label: 'Зад', color: 'pink', offset: 3 },
  { id: 'left', label: 'Лево', color: 'cyan', offset: 6 },
  { id: 'right', label: 'Право', color: 'red', offset: 9 },
  { id: 'top', label: 'Верх', color: 'white', offset: 12 },
  { id: 'bottom', label: 'Низ', color: 'green', offset: 15 }
];

export interface CubeGridProps extends RecipeGridProps {
  mobile: boolean;
  cubeParameter: number;
  onParameter: (n: number) => void;
}

export interface CellQuantity {
  itemRaw: string;
  quantity: number;
  explicit: boolean;
}

const QUANTITY_SUFFIX = /\s*\*\s*([1-9]|[1-5]\d|6[0-4])\s*$/;

export function splitCellQuantity(raw: string | null | undefined): CellQuantity {
  const value = raw?.trim() ?? '';
  if (!value || value === 'null') return { itemRaw: '', quantity: 1, explicit: false };
  const match = value.match(QUANTITY_SUFFIX);
  if (!match || match.index === undefined) return { itemRaw: value, quantity: 1, explicit: false };
  return { itemRaw: value.slice(0, match.index).trim(), quantity: Number(match[1]), explicit: true };
}

export function withCellQuantity(raw: string | null | undefined, quantity: number): string {
  const itemRaw = splitCellQuantity(raw).itemRaw;
  if (!itemRaw) return '';
  const safeQuantity = Math.max(1, Math.min(64, Math.round(quantity) || 1));
  return safeQuantity === 1 ? itemRaw : `${itemRaw} * ${safeQuantity}`;
}

type EditingCell = { face: number; row: number; col: number; quantity: number };

function isFilled(raw: string | null | undefined): boolean {
  const value = raw?.trim() ?? '';
  return Boolean(value && value !== 'null');
}

function makeFaceMatrix(matrix: RecipeGridProps['matrix'], faceIndex: number): RecipeGridProps['matrix'] {
  const { offset } = CUBE_FACES[faceIndex];
  return Array.from({ length: 3 }, (_, localRow) => Array.from({ length: 3 }, (_, col) => {
    const source = matrix[offset + localRow]?.[col];
    const quantity = splitCellQuantity(source?.raw);
    return source ? { ...source, raw: quantity.itemRaw || null } : { raw: null };
  }));
}

function faceFilledCount(matrix: RecipeGridProps['matrix'], faceIndex: number): number {
  const { offset } = CUBE_FACES[faceIndex];
  let count = 0;
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      if (isFilled(matrix[offset + row]?.[col]?.raw)) count += 1;
    }
  }
  return count;
}

function faceCellKey(face: number, row: number, col: number): string {
  return `${face}:${row}:${col}`;
}

export function CubeGrid({
  matrix,
  mobile,
  cubeParameter,
  onParameter,
  onCellChange,
  onCellClick,
  onCellContextMenu,
  onCellDrop,
  renderCellOverlay: _renderCellOverlay,
  ...gridProps
}: CubeGridProps) {
  const [activeFace, setActiveFace] = useState(0);
  const [showAllFaces, setShowAllFaces] = useState(false);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const faceMatrices = useMemo(() => CUBE_FACES.map((_, index) => makeFaceMatrix(matrix, index)), [matrix]);
  const selectedFace = Math.max(0, Math.min(CUBE_FACES.length - 1, activeFace));
  const parameter = Number.isFinite(cubeParameter) ? cubeParameter : 20;

  function selectFace(faceIndex: number) {
    setShowAllFaces(false);
    setActiveFace((faceIndex + CUBE_FACES.length) % CUBE_FACES.length);
    setEditing(null);
  }

  function openQuantityEditor(face: number, row: number, col: number, event?: MouseEvent) {
    event?.stopPropagation();
    if (gridProps.editorMode === 'view') return;
    const globalRow = CUBE_FACES[face].offset + row;
    const current = splitCellQuantity(matrix[globalRow]?.[col]?.raw);
    if (current.itemRaw) setEditing({ face, row, col, quantity: current.quantity });
  }

  function commitQuantity(face: number, row: number, col: number, quantity: number) {
    const globalRow = CUBE_FACES[face].offset + row;
    onCellChange(globalRow, col, withCellQuantity(matrix[globalRow]?.[col]?.raw, quantity));
    setEditing((previous) => previous && previous.face === face && previous.row === row && previous.col === col
      ? { ...previous, quantity: Math.max(1, Math.min(64, Math.round(quantity) || 1)) }
      : previous);
  }

  function renderQuantityOverlay(face: number, row: number, col: number, raw: string, isEmpty: boolean): ReactNode {
    const globalRaw = matrix[CUBE_FACES[face].offset + row]?.[col]?.raw ?? raw;
    const current = splitCellQuantity(globalRaw);
    if (isEmpty || !current.itemRaw) return null;
    const key = faceCellKey(face, row, col);
    const isEditing = Boolean(editing && faceCellKey(editing.face, editing.row, editing.col) === key);
    const quantity = current.quantity;
    const stop = (event: MouseEvent) => event.stopPropagation();

    if (gridProps.editorMode === 'view') {
      return <span className="cube-quantity-badge" aria-label={`Количество: ${quantity}`}>×{quantity}</span>;
    }
    if (!isEditing) {
      return (
        <button type="button" className="cube-quantity-badge cube-quantity-trigger"
          aria-label={`Изменить количество, сейчас ${quantity}`} onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => openQuantityEditor(face, row, col, event)}>
          ×{quantity}
        </button>
      );
    }
    return (
      <div className="cube-quantity-editor" role="group" aria-label="Количество предмета" onClick={stop} onMouseDown={stop} onContextMenu={event => event.stopPropagation()}>
        <button type="button" aria-label="Уменьшить количество" disabled={quantity <= 1} onClick={() => commitQuantity(face, row, col, quantity - 1)}>−</button>
        <input type="number" min={1} max={64} step={1} aria-label="Количество" value={editing?.quantity || ''} inputMode="numeric"
          onFocus={event => event.target.select()}
          onBlur={() => setEditing(previous => previous?.quantity === 0 ? {...previous, quantity} : previous)}
          onChange={(event) => {
            if (event.target.value === '') setEditing(previous => previous && {...previous, quantity: 0});
            else commitQuantity(face, row, col, Number(event.target.value));
          }}
          onKeyDown={(event) => { if (event.key === 'Enter' || event.key === 'Escape') setEditing(null); }} />
        <button type="button" aria-label="Увеличить количество" disabled={quantity >= 64} onClick={() => commitQuantity(face, row, col, quantity + 1)}>+</button>
        <button type="button" className="cube-quantity-close" aria-label="Закрыть количество" onClick={() => setEditing(null)}>✓</button>
      </div>
    );
  }

  function renderFace(face: CubeFaceDefinition, faceIndex: number) {
    const faceMatrix = faceMatrices[faceIndex];
    return (
      <section key={face.id} className={`cube-face cube-face-${face.color} ${faceIndex === selectedFace ? 'is-active' : ''}`.trim()}
        data-face={face.id} aria-label={`Грань ${face.label}`}>
        <header className="cube-face-header">
          <strong>{face.label}</strong>
          <span className="cube-face-count">{faceFilledCount(matrix, faceIndex)}/9</span>
        </header>
        <RecipeGrid
          {...gridProps}
          matrix={faceMatrix}
          onCellChange={(row, col, value) => {
            const globalRow = face.offset + row;
            const previous = splitCellQuantity(matrix[globalRow]?.[col]?.raw);
            const next = splitCellQuantity(value);
            onCellChange(globalRow, col, next.itemRaw
              ? withCellQuantity(next.itemRaw, next.explicit ? next.quantity : previous.quantity)
              : '');
          }}
          onCellClick={(row, col) => {
            const globalRow = face.offset + row;
            onCellClick(globalRow, col);
          }}
          onCellContextMenu={(row, col, event) => onCellContextMenu(face.offset + row, col, event)}
          onCellDrop={onCellDrop ? (row, col, value) => onCellDrop(face.offset + row, col, value) : undefined}
          renderCellOverlay={(row, col, raw, isEmpty) => renderQuantityOverlay(faceIndex, row, col, raw, isEmpty)}
        />
      </section>
    );
  }

  const filledCounts = CUBE_FACES.map((_, index) => faceFilledCount(matrix, index));


  return (
    <div className={`cube-grid ${mobile ? 'is-mobile' : 'is-desktop'} ${mobile && showAllFaces ? 'show-all' : ''}`.trim()}
      data-mobile={mobile ? 'true' : 'false'} data-face-count={CUBE_FACES.length}>
      <div className="cube-toolbar" aria-label="Управление гиперкубом">
        <label className="cube-parameter-control">
          <span>Параметр</span>
          <input type="number" min={0} step={1} aria-label="Параметр куба" value={parameter}
            disabled={gridProps.editorMode === 'view'}
            onChange={(event) => { const next = Number(event.target.value); if (Number.isSafeInteger(next) && next >= 0) onParameter(next); }} />
        </label>
        {mobile ? (
          <div className="cube-face-switcher" aria-label="Переключатель граней">
            <button type="button" aria-label="Предыдущая грань" onClick={() => selectFace(selectedFace - 1)}>‹</button>
            <select aria-label="Грань куба" value={selectedFace} onChange={(event) => selectFace(Number(event.target.value))}>
              {CUBE_FACES.map((face, index) => <option key={face.id} value={index}>{face.label} ({filledCounts[index]}/9)</option>)}
            </select>
            <span className="cube-face-position">{selectedFace + 1}/{CUBE_FACES.length}</span>
            <button type="button" aria-label="Следующая грань" onClick={() => selectFace(selectedFace + 1)}>›</button>
            <button type="button" className="cube-show-all" onClick={() => { setShowAllFaces((value) => !value); setEditing(null); }}>
              {showAllFaces ? 'Одна грань' : 'Показать все'}
            </button>
          </div>
        ) : null}
      </div>
      <div className="cube-face-grid">
        {CUBE_FACES.map((face, index) => {
          if (mobile && !showAllFaces && index !== selectedFace) return null;
          return renderFace(face, index);
        })}
      </div>

    </div>
  );
}


