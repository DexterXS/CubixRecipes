import { type MouseEvent, type ReactNode, useMemo, useState } from 'react';
import { RecipeGrid, type RecipeGridProps } from './RecipeGrid';
import './CubeGrid.css';
import { CubeIngredientEditor, CubeResourceSummary } from './CubeIngredientEditor';
import { Cube3DPreview } from './Cube3DPreview';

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
  compactPreview?: boolean;
  /** Main editor controls the view through its existing settings menu. */
  controlledViewMode?: CubeViewMode;
  cubeParameter: number;
  onParameter: (n: number) => void;
  cubeRotatable: boolean;
  onRotatable: (value: boolean) => void;
}

export interface CellQuantity {
  itemRaw: string;
  quantity: number;
  explicit: boolean;
}

const QUANTITY_SUFFIX = /\s*\*\s*([1-9]|[1-5]\d|6[0-4])\s*$/;

/** CraftTweaker alternatives use `|`, but a pipe inside quoted NBT is data. */
export function hasTopLevelAlternative(value: string): boolean {
  let depth = 0;
  let angle = 0;
  let quote: string | null = null;
  let escaped = false;
  for (const char of value) {
    if (escaped) { escaped = false; continue; }
    if (char === '\\') { escaped = true; continue; }
    if (quote) { if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{' || char === '[' || char === '(') { depth += 1; continue; }
    if (char === '}' || char === ']' || char === ')') { depth = Math.max(0, depth - 1); continue; }
    if (char === '<') { angle += 1; continue; }
    if (char === '>') { angle = Math.max(0, angle - 1); continue; }
    if (char === '|' && depth === 0 && angle === 0) return true;
  }
  return false;
}

export function splitCellQuantity(raw: string | null | undefined): CellQuantity {
  const value = raw?.trim() ?? '';
  if (!value || value === 'null') return { itemRaw: '', quantity: 1, explicit: false };
  // A composite CraftTweaker cell may contain several alternatives, each with
  // its own stack suffix. Treat it as one expression so editing a badge never
  // strips the other alternatives or a modifier such as .reuse().
  if (hasTopLevelAlternative(value)) return { itemRaw: value, quantity: 1, explicit: false };
  const match = value.match(QUANTITY_SUFFIX);
  if (!match || match.index === undefined) return { itemRaw: value, quantity: 1, explicit: false };
  return { itemRaw: value.slice(0, match.index).trim(), quantity: Number(match[1]), explicit: true };
}

export function withCellQuantity(raw: string | null | undefined, quantity: number): string {
  const itemRaw = splitCellQuantity(raw).itemRaw;
  if (!itemRaw) return '';
  if (hasTopLevelAlternative(itemRaw)) return itemRaw;
  const safeQuantity = Math.max(1, Math.min(64, Math.round(quantity) || 1));
  return safeQuantity === 1 ? itemRaw : `${itemRaw} * ${safeQuantity}`;
}

export type CubeViewMode = 'line' | 'net' | '3d';

// The four horizontal neighbours fold to back → left → front → right.
// The top and bottom share the front's horizontal edges without rotating cells.
const CUBE_NET_ORDER = [4, 1, 2, 0, 3, 5] as const;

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
  compactPreview = false,
  controlledViewMode,
  showQuantityEditors,
  cubeParameter,
  onParameter,
  cubeRotatable,
  onRotatable,
  onCellChange,
  onCellClick,
  onCellContextMenu,
  onCellDrop,
  renderCellOverlay: _renderCellOverlay,
  ...gridProps
}: CubeGridProps) {
  const [activeFace, setActiveFace] = useState(0);
  const [viewMode, setViewMode] = useState<CubeViewMode | null>(null);
  const mode = controlledViewMode ?? viewMode ?? (mobile ? '3d' : 'line');
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [advanced, setAdvanced] = useState<{ row: number; col: number } | null>(null);
  const faceMatrices = useMemo(() => CUBE_FACES.map((_, index) => makeFaceMatrix(matrix, index)), [matrix]);
  const selectedFace = Math.max(0, Math.min(CUBE_FACES.length - 1, activeFace));
  const parameter = Math.max(0, Math.min(32767, Number.isFinite(cubeParameter) ? Math.round(cubeParameter) : 0));
  const quantityControlsEnabled = showQuantityEditors ?? !mobile;

  function selectFace(faceIndex: number) {
    setActiveFace((faceIndex + CUBE_FACES.length) % CUBE_FACES.length);
    setEditing(null);
  }

  function changeView(next: CubeViewMode) {
    setViewMode(next);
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

    if (hasTopLevelAlternative(current.itemRaw)) {
      return gridProps.editorMode === 'view' || !quantityControlsEnabled
        ? <span className="cube-quantity-badge cube-quantity-alternatives" title="Несколько вариантов">или</span>
        : <button type="button" className="cube-quantity-badge cube-quantity-alternatives" aria-label="Редактировать варианты" title="Варианты ингредиента" onMouseDown={stop} onClick={event => { stop(event); setAdvanced({row: CUBE_FACES[face].offset + row, col}); }}>или</button>;
    }

    if (!quantityControlsEnabled) {
      return quantity > 1
        ? <span className="cube-quantity-badge" aria-label={`Количество: ${quantity}`}>×{quantity}</span>
        : null;
    }

    if (gridProps.editorMode === 'view') {
      return <span className="cube-quantity-badge" aria-label={`Количество: ${quantity}`}>×{quantity}</span>;
    }
    if (!isEditing) {
      return (
        <><button type="button" className="cube-quantity-badge cube-quantity-trigger"
          aria-label={`Изменить количество, сейчас ${quantity}`} onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => openQuantityEditor(face, row, col, event)}>
          ×{quantity}
        </button><button type="button" className="cube-cell-advanced" aria-label="Варианты и модификаторы ингредиента" onMouseDown={stop} onClick={event => { stop(event); setAdvanced({row: CUBE_FACES[face].offset + row, col}); }}>⋯</button></>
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

  function renderFaceGrid(faceIndex: number, direct3D = false) {
    const face = CUBE_FACES[faceIndex];
    return <RecipeGrid
      {...gridProps}
      matrix={faceMatrices[faceIndex]}
      editorMode={compactPreview ? "view" : gridProps.editorMode}
      heldItemRaw={compactPreview ? null : gridProps.heldItemRaw}
      enableCellPaint={!direct3D && !compactPreview}
      quantityEditor={false}
      onCellChange={(row, col, value) => {
        if (compactPreview) return;
        const globalRow = face.offset + row;
        const previous = splitCellQuantity(matrix[globalRow]?.[col]?.raw);
        const next = splitCellQuantity(value);
        onCellChange(globalRow, col, next.itemRaw ? withCellQuantity(next.itemRaw, next.explicit ? next.quantity : previous.quantity) : '');
      }}
      onCellClick={(row, col) => { if (!compactPreview) onCellClick(face.offset + row, col); }}
      onCellContextMenu={(row, col, event) => {
        if (compactPreview) return;
        const globalRow = face.offset + row;
        if (gridProps.editorMode !== 'view' && isFilled(matrix[globalRow]?.[col]?.raw) && !event?.ctrlKey) {
          setAdvanced({ row: globalRow, col });
        } else onCellContextMenu(globalRow, col, event);
      }}
      onCellDrop={!compactPreview && onCellDrop ? (row, col, value) => onCellDrop(face.offset + row, col, value) : undefined}
      renderCellOverlay={(row, col, raw, isEmpty) => {
        if (!direct3D) return renderQuantityOverlay(faceIndex, row, col, raw, isEmpty);
        const globalRow = face.offset + row;
        const current = splitCellQuantity(matrix[globalRow]?.[col]?.raw ?? raw);
        if (isEmpty || !current.itemRaw) return null;
        const alternative = hasTopLevelAlternative(current.itemRaw);
        if (compactPreview || !quantityControlsEnabled || gridProps.editorMode === 'view') {
          return alternative || current.quantity > 1 ? <span className="cube-quantity-badge" aria-label={alternative ? 'Несколько вариантов' : `Количество: ${current.quantity}`}>{alternative ? 'или' : `×${current.quantity}`}</span> : null;
        }
        return <button type="button" className="cube-quantity-badge cube-quantity-trigger" aria-label={`Количество и варианты, ячейка ${row+1},${col+1}`} onMouseDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setAdvanced({row:globalRow,col}); }}>{alternative ? 'или' : `×${current.quantity}`}</button>;
      }}
    />;
  }

  function renderFace(face: CubeFaceDefinition, faceIndex: number) {
    return <section key={face.id} className={`cube-face cube-face-${face.color} ${faceIndex === selectedFace ? 'is-active' : ''}`.trim()} data-face={face.id} aria-label={`Грань ${face.label}`}>
      <header className="cube-face-header"><strong>{face.label}</strong><span className="cube-face-count">{faceFilledCount(matrix, faceIndex)}/9</span></header>
      {renderFaceGrid(faceIndex)}
    </section>;
  }

  const filledCounts = CUBE_FACES.map((_, index) => faceFilledCount(matrix, index));


  const parameterControls = (
    <div className="cube-parameter-control">
      <span>Время крафта</span>
      <input type="number" min={0} max={32767} step={1} aria-label="Время крафта, тики" value={parameter}
        disabled={gridProps.editorMode === 'view'}
        onChange={(event) => { const next = Number(event.target.value); if (Number.isSafeInteger(next) && next >= 0) onParameter(Math.min(32767, next)); }} />
      <small className="cube-parameter-hint">{parameter === 0 ? 'по конфигу сервера' : `${(parameter / 20).toFixed(2).replace(/\.00$/, '')} с`}</small>
      <label className="cube-rotatable-control">
        <input type="checkbox" aria-label="Любая ориентация" checked={cubeRotatable}
          disabled={gridProps.editorMode === 'view'} onChange={(event) => onRotatable(event.target.checked)} />
        <span>Любая ориентация (24)</span>
      </label>
        </div>
  );

  if (compactPreview) return (
    <div className="cube-grid is-mobile is-compact-preview" data-mobile={mobile ? 'true' : 'false'} data-face-count={CUBE_FACES.length}>
      <div className="cube-face-switcher" aria-label="Переключатель граней">
        <button type="button" aria-label="Предыдущая грань" onClick={() => selectFace(selectedFace - 1)}>‹</button>
        <select aria-label="Грань куба" value={selectedFace} onChange={(event) => selectFace(Number(event.target.value))}>
          {CUBE_FACES.map((face, index) => <option key={face.id} value={index}>{face.label} ({filledCounts[index]}/9)</option>)}
        </select>
        <button type="button" aria-label="Следующая грань" onClick={() => selectFace(selectedFace + 1)}>›</button>
      </div>
      <Cube3DPreview faces={CUBE_FACES} matrices={faceMatrices} activeFace={selectedFace} onSelectFace={selectFace}
        renderFaceGrid={index => renderFaceGrid(index, true)} readOnly />
      <div className="cube-preview-status"><span>Время: {parameter === 0 ? 'по конфигу сервера' : `${(parameter / 20).toFixed(2).replace(/\.00$/, '')} с`}</span>
        <span>{cubeRotatable ? 'Любая ориентация' : 'Фиксированная ориентация'}</span></div>
      <CubeResourceSummary matrix={matrix} />
    </div>
  );

  return (
    <div className={`cube-grid ${mobile ? 'is-mobile' : 'is-desktop'}`}
      data-mobile={mobile ? 'true' : 'false'} data-face-count={CUBE_FACES.length} data-view-mode={mode}>
      {!mobile && <div className="cube-toolbar" aria-label="Управление гиперкубом">{parameterControls}</div>}
      {controlledViewMode === undefined && <div className="cube-view-modes" role="group" aria-label="Вид гиперкуба">
        {([['line','Линия'],['net','Развёртка'],['3d','3D-куб']] as const).map(([id,label]) => (
          <button key={id} type="button" aria-pressed={mode===id} onClick={() => changeView(id)}>{label}</button>
        ))}
      </div>}
      {mode === '3d' && <>
        <div className="cube-mobile-navigation">
          <div className="cube-face-switcher" aria-label="Переключатель граней">
            <button type="button" aria-label="Предыдущая грань" onClick={() => selectFace(selectedFace - 1)}>‹</button>
            <select aria-label="Грань куба" value={selectedFace} onChange={(event) => selectFace(Number(event.target.value))}>
              {CUBE_FACES.map((face, index) => <option key={face.id} value={index}>{face.label} ({filledCounts[index]}/9)</option>)}
            </select>
            <button type="button" aria-label="Следующая грань" onClick={() => selectFace(selectedFace + 1)}>›</button>
          </div>
        </div>
        <Cube3DPreview faces={CUBE_FACES} matrices={faceMatrices} activeFace={selectedFace} onSelectFace={selectFace}
          renderFaceGrid={index => renderFaceGrid(index, true)} readOnly={gridProps.editorMode === 'view'} />
      </>}
      {mobile && <div className="cube-toolbar" aria-label="Параметры гиперкуба">{parameterControls}</div>}
      <CubeResourceSummary matrix={matrix} />
      {mode !== '3d' && <div className="cube-face-scroll"><div className={`cube-face-grid cube-face-grid-${mode}`}>
        {mode === 'net' ? CUBE_NET_ORDER.map(index => renderFace(CUBE_FACES[index], index)) : CUBE_FACES.map(renderFace)}
      </div></div>}
      {advanced && <CubeIngredientEditor raw={matrix[advanced.row]?.[advanced.col]?.raw ?? ''} onClose={() => setAdvanced(null)} onApply={value => { onCellChange(advanced.row, advanced.col, value); setAdvanced(null); }} />}
    </div>
  );
}


