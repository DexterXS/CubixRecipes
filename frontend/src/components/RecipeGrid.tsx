import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useMemo, useState, useRef } from 'react';
import { CellValue, DisplayMode, EditorMode, ItemPanelAtlas, ItemPanelAtlasEntry, ResolutionView } from '../types';
import { ItemSprite } from '../features/icons/ItemSprite';
import { normalizeSpriteSourceRect, spriteStyle } from '../services/atlas/spriteGeometry';

export interface RecipeGridProps {
  matrix: { raw: CellValue; resolution?: ResolutionView | null }[][];
  atlas?: ItemPanelAtlas | null;
  atlasImageUrl?: string;
  displayMode: DisplayMode;
  animationsEnabled: boolean;
  editorMode: EditorMode;
  heldItemRaw?: string | null;
  tooltipsDisabled?: boolean;
  onCellChange: (row: number, col: number, value: string) => void;
  onCellClick: (row: number, col: number) => void;
  onCellContextMenu: (row: number, col: number, event?: MouseEvent) => void;
  resolveCellTitle: (raw: string) => string;
  resolveIconStyle?: (raw: string) => CSSProperties | undefined;
  renderItemTooltip?: (raw: string) => ReactNode;
  onCellDrop?: (row: number, col: number, value: string) => void;
  onItemHover?: (raw: string | null) => void;
  extremeGroupGap?: number;
  /** Disable pointer painting when an outer surface owns drag gestures. */
  enableCellPaint?: boolean;
  /** Optional content rendered above a cell's icon/input (used by CubeGrid). */
  renderCellOverlay?: (row: number, col: number, raw: string, isEmpty: boolean) => ReactNode;
  /** Enables the compact quantity control used by CubixCraft's 9×9 grid. */
  quantityEditor?: boolean;
  /** Shows editable quantity buttons. When false, stacks greater than one remain visible as a compact read-only badge. */
  showQuantityEditors?: boolean;
  onCellQuantityChange?: (row: number, col: number, amount: number) => void;
}

function shortenCellValue(value: string): string {
  return value.length > 14 ? `${value.slice(0, 12)}...` : value;
}

function parseAtlasRaw(raw: string): { key: string; meta: number; wildcardMeta: boolean } | null {
  const match = raw.trim().match(/^<([a-zA-Z0-9_|.-]+:[a-zA-Z0-9_./-]+)(?::([0-9*]+))?>/);
  if (!match) return null;
  const rawMeta = match[2] ?? '0';
  return {
    key: match[1].toLowerCase(),
    meta: rawMeta === '*' ? 0 : (Number.parseInt(rawMeta, 10) || 0),
    wildcardMeta: rawMeta === '*'
  };
}

type PaintMode = 'fill' | 'clear';

export function RecipeGrid({
  matrix,
  atlas,
  atlasImageUrl,
  displayMode: _displayMode,
  animationsEnabled,
  editorMode,
  heldItemRaw,
  tooltipsDisabled,
  onCellChange,
  onCellClick,
  onCellContextMenu,
  resolveCellTitle,
  resolveIconStyle,
  renderItemTooltip,
  onCellDrop,
  onItemHover,
  extremeGroupGap = 8,
  renderCellOverlay,
  enableCellPaint = true,
  quantityEditor = false,
  showQuantityEditors = true,
  onCellQuantityChange
}: RecipeGridProps) {
  const size = Math.max(matrix.length, matrix[0]?.length ?? 0, 1);
  const cellClass = size >= 9 ? 'grid-cell size-9' : 'grid-cell size-3';
  const gridRef = useRef<HTMLDivElement>(null);
  const paintModeRef = useRef<PaintMode | null>(null);
  const paintedCellsRef = useRef<Set<string>>(new Set());
  const [quantityPopover, setQuantityPopover] = useState<{ row: number; col: number } | null>(null);
  const [quantityDraft, setQuantityDraft] = useState('1');
  const atlasByKeyMeta = useMemo(() => {
    const byKeyMeta = new Map<string, ItemPanelAtlasEntry>();
    Object.values(atlas?.entries ?? {}).forEach((entry) => {
      byKeyMeta.set(`${entry.item_key}:${entry.meta ?? 0}`, entry);
    });
    return byKeyMeta;
  }, [atlas]);
  const atlasFirstByKey = useMemo(() => {
    const firstByKey = new Map<string, ItemPanelAtlasEntry>();
    Object.values(atlas?.entries ?? {}).forEach((entry) => {
      if (!firstByKey.has(entry.item_key)) {
        firstByKey.set(entry.item_key, entry);
      }
    });
    return firstByKey;
  }, [atlas]);

  function resolveAtlasEntry(value: string): ItemPanelAtlasEntry | undefined {
    const exact = atlas?.entries[value];
    if (exact) return exact;
    const parsed = parseAtlasRaw(value);
    if (!parsed) return undefined;
    if (parsed.wildcardMeta) {
      return atlasFirstByKey.get(parsed.key) ?? atlasByKeyMeta.get(`${parsed.key}:0`);
    }
    return atlas?.entries[`<${parsed.key}${parsed.meta > 0 ? `:${parsed.meta}` : ''}>`]
      ?? atlasByKeyMeta.get(`${parsed.key}:${parsed.meta}`)
      ?? atlasByKeyMeta.get(`${parsed.key}:0`)
      ?? atlasFirstByKey.get(parsed.key);
  }

  function stopCellPaint() {
    paintModeRef.current = null;
    paintedCellsRef.current.clear();
  }

  useEffect(() => {
    if (!enableCellPaint) return;
    const handleMouseMove = (event: globalThis.MouseEvent) => {
      if (!paintModeRef.current) {
        return;
      }
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const cellElement = target?.closest<HTMLElement>('[data-craft-cell="true"]');
      if (!cellElement || !gridRef.current?.contains(cellElement)) {
        return;
      }
      const row = Number(cellElement.dataset.row);
      const col = Number(cellElement.dataset.col);
      if (Number.isFinite(row) && Number.isFinite(col)) {
        continueCellPaint(row, col);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', stopCellPaint);
    window.addEventListener('blur', stopCellPaint);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', stopCellPaint);
      window.removeEventListener('blur', stopCellPaint);
    };
  });

  function paintCell(row: number, col: number, mode: PaintMode) {
    const key = `${row}:${col}`;
    if (paintedCellsRef.current.has(key)) {
      return;
    }
    paintedCellsRef.current.add(key);
    if (mode === 'fill' && heldItemRaw) {
      onCellChange(row, col, heldItemRaw);
    }
    if (mode === 'clear') {
      onCellContextMenu(row, col);
    }
  }

  function startCellPaint(event: MouseEvent, row: number, col: number) {
    if (!enableCellPaint || editorMode === 'view') return;
    if (event.button === 0 && heldItemRaw) {
      event.preventDefault();
      paintModeRef.current = 'fill';
      paintedCellsRef.current.clear();
      paintCell(row, col, 'fill');
      return;
    }
    if (event.button === 2 && !heldItemRaw && !event.ctrlKey) {
      event.preventDefault();
      paintModeRef.current = 'clear';
      paintedCellsRef.current.clear();
      paintCell(row, col, 'clear');
    }
  }

  function continueCellPaint(row: number, col: number) {
    if (editorMode === 'view') return;
    const mode = paintModeRef.current;
    if (!mode) return;
    if (mode === 'fill' && !heldItemRaw) return;
    if (mode === 'clear' && heldItemRaw) return;
    paintCell(row, col, mode);
  }

  const gridStyle = size >= 9
    ? ({ '--extreme-grid-gap': `${Math.max(0, Math.min(Math.round(extremeGroupGap), 24))}px` } as CSSProperties)
    : undefined;

  return (
    <div ref={gridRef} className="grid-wrap" data-grid-size={size} style={gridStyle}>
      {matrix.map((row, rowIndex) => (
        <div key={rowIndex} className={`grid-row ${size >= 9 && rowIndex > 0 && rowIndex % 3 === 0 ? 'group-row-start' : ''}`.trim()}>
          {row.map((cell, colIndex) => {
            const raw = cell?.raw ?? null;
            const isEmpty = raw === null || raw === '' || raw === 'null';
            const isInvalid = !isEmpty && !String(raw).startsWith('<');
            const value = isEmpty ? '' : String(raw);
            const quantityMatch = value.match(/\s*\*\s*(\d+)\s*$/);
            const quantity = Math.max(1, Math.min(1_000_000_000, Number.parseInt(quantityMatch?.[1] ?? '1', 10) || 1));
            const quantityIsOpen = quantityPopover?.row === rowIndex && quantityPopover.col === colIndex;
            const iconUrl = cell?.resolution?.icon_url ?? null;
            const externalAtlasStyle = value ? resolveIconStyle?.(value) : undefined;
            const atlasEntry = value ? resolveAtlasEntry(value) : undefined;
            const atlasRect = !externalAtlasStyle && atlas && atlasEntry && atlasImageUrl
              ? normalizeSpriteSourceRect({
                x: atlasEntry.x,
                y: atlasEntry.y,
                w: atlasEntry.w,
                h: atlasEntry.h,
                columns: atlas.columns,
                rows: atlas.rows,
                tileSize: atlas.tile_size,
                atlasWidth: atlas.atlas_width,
                atlasHeight: atlas.atlas_height,
                imageUrl: atlasImageUrl,
                coordinateSpace: atlas.coordinate_space === 'cell' || atlasEntry.coordinate_space === 'cell' ? 'cell' : 'pixel',
                spacing: atlas.spacing,
                padding: atlas.padding
              })
              : null;
            const atlasStyle = atlasRect ? spriteStyle(atlasRect) : undefined;
            const resolverTitle = cell?.resolution?.display_name?.trim();
            const atlasTitle = atlasEntry?.display_name?.trim();
            const localizedTitle = value ? resolveCellTitle(value) : '';
            const title = value
              ? (localizedTitle && localizedTitle !== value
                ? localizedTitle
                : (atlasTitle || (resolverTitle && resolverTitle !== value && !resolverTitle.startsWith('<') ? resolverTitle : value)))
              : 'Пустая ячейка';
            const visualTooltip = value && !tooltipsDisabled && renderItemTooltip ? renderItemTooltip(value) : null;
            const nativeTitle = visualTooltip || tooltipsDisabled ? undefined : title;

            return (
              <div
                key={`${rowIndex}-${colIndex}`}
                className={`${cellClass} ${size >= 9 && colIndex > 0 && colIndex % 3 === 0 ? 'group-col-start' : ''} ${isEmpty ? 'is-empty' : 'is-filled'} ${isInvalid ? 'is-invalid' : ''} ${heldItemRaw ? 'has-held-item' : ''} ${editorMode === 'view' ? 'is-view' : 'is-edit'}`.trim()}
                data-craft-cell="true"
                data-row={rowIndex}
                data-col={colIndex}
                data-item-raw={value || undefined}
                data-item-tooltip-disabled={tooltipsDisabled ? 'true' : undefined}
                title={nativeTitle}
                onMouseDown={(event) => startCellPaint(event, rowIndex, colIndex)}
                onMouseEnter={() => {
                  onItemHover?.(value || null);
                  continueCellPaint(rowIndex, colIndex);
                }}
                onMouseOver={() => continueCellPaint(rowIndex, colIndex)}
                onMouseLeave={() => onItemHover?.(null)}
                onFocus={() => onItemHover?.(value || null)}
                onBlur={() => onItemHover?.(null)}
                onMouseUp={stopCellPaint}
                onClick={() => {
                  if (editorMode !== 'view') {
                    onCellClick(rowIndex, colIndex);
                  }
                }}
                onContextMenu={(event) => {
                  if (editorMode === 'view') return;
                  event.preventDefault();
                  onCellContextMenu(rowIndex, colIndex, event);
                }}
                onDragOver={(event) => {
                  if (editorMode !== 'view' && onCellDrop) {
                    event.preventDefault();
                  }
                }}
                onDrop={(event) => {
                  if (editorMode === 'view' || !onCellDrop) return;
                  event.preventDefault();
                  const nextRaw = event.dataTransfer.getData('text/plain');
                  if (nextRaw) {
                    onCellDrop(rowIndex, colIndex, nextRaw);
                  }
                }}
              >
                <div className="cell-visual">
                  <div className="cell-icon-slot" aria-label={`craft-cell-${rowIndex}-${colIndex}`} title={nativeTitle}>
                    <ItemSprite
                      atlasStyle={externalAtlasStyle ?? atlasStyle}
                      atlasClassName="cell-atlas-icon"
                      imageUrl={!externalAtlasStyle && !atlasStyle ? iconUrl : null}
                      alt={title}
                      animated={Boolean(cell.resolution?.animated)}
                      frameTime={cell.resolution?.animation_meta?.frametime ?? 1}
                      animationsEnabled={animationsEnabled}
                      draggable={enableCellPaint ? undefined : false}
                      fallback={<span aria-hidden="true">{isEmpty ? '' : '?'}</span>}
                    />
                  </div>
                </div>
                <input
                  className="cell-raw-input"
                  aria-label={`cell-${rowIndex}-${colIndex}`}
                  value={value}
                  title={nativeTitle}
                  readOnly={editorMode === 'view'}
                  onChange={(event) => onCellChange(rowIndex, colIndex, event.target.value)}
                />
                <span className="cell-preview" title={nativeTitle}>{value ? shortenCellValue(value) : ''}</span>
                {quantityEditor && !isEmpty && showQuantityEditors && editorMode !== 'view' ? (
                  <button
                    type="button"
                    className={`cell-quantity-badge ${quantityIsOpen ? 'is-open' : ''}`.trim()}
                    aria-label={`Количество ${rowIndex + 1},${colIndex + 1}`}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      setQuantityDraft(String(quantity));
                      setQuantityPopover((current) => current && current.row === rowIndex && current.col === colIndex ? null : { row: rowIndex, col: colIndex });
                    }}
                  >×{quantity}</button>
                ) : null}
                {quantityEditor && !isEmpty && !showQuantityEditors && quantity > 1 ? (
                  <span
                    className="cell-quantity-badge is-summary"
                    aria-label={`Количество ${rowIndex + 1},${colIndex + 1}: ${quantity}`}
                    title={`Количество: ${quantity}`}
                  >×{quantity}</span>
                ) : null}
                {quantityEditor && showQuantityEditors && editorMode !== 'view' && quantityIsOpen ? (
                  <div className="cell-quantity-popover" role="dialog" aria-label="Количество предмета" onMouseDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
                    <label>Кол-во
                      <input
                        autoFocus
                        type="number"
                        min="1"
                          max="1000000000"
                        step="1"
                        value={quantityDraft}
                        onChange={(event) => setQuantityDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter') return;
                          const next = Math.max(1, Math.min(1_000_000_000, Math.trunc(Number(quantityDraft) || 1)));
                          onCellQuantityChange?.(rowIndex, colIndex, next);
                          setQuantityPopover(null);
                        }}
                        onBlur={() => {
                          const next = Math.max(1, Math.min(1_000_000_000, Math.trunc(Number(quantityDraft) || 1)));
                          onCellQuantityChange?.(rowIndex, colIndex, next);
                          setQuantityPopover(null);
                        }}
                      />
                    </label>
                  </div>
                ) : null}
                {visualTooltip}
                {renderCellOverlay?.(rowIndex, colIndex, value, isEmpty)}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

