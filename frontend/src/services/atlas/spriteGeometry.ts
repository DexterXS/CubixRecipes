import type { CSSProperties } from 'react';

/** Coordinates in atlas manifests are normalized to source-image pixels. */
export type SpriteCoordinateSpace = 'pixel' | 'cell';

export interface SpriteSourceRect {
  sourceX: number;
  sourceY: number;
  sourceWidth: number;
  sourceHeight: number;
  atlasWidth: number;
  atlasHeight: number;
  imageUrl: string;
}

export interface SpriteGeometryInput {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  columns?: number;
  rows?: number;
  tileSize?: number;
  atlasWidth?: number;
  atlasHeight?: number;
  imageUrl: string;
  coordinateSpace?: SpriteCoordinateSpace;
  spacing?: number | { x?: number; y?: number };
  padding?: number | { x?: number; y?: number };
}

export interface FittedSpriteGeometry {
  scale: number;
  renderWidth: number;
  renderHeight: number;
  backgroundWidth: number;
  backgroundHeight: number;
  backgroundX: number;
  backgroundY: number;
}

export interface AlphaBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

function finitePositive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function finiteNonNegative(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function axisValue(value: number | { x?: number; y?: number } | undefined, axis: 'x' | 'y'): number {
  if (typeof value === 'number') return finiteNonNegative(value) ? value : 0;
  const axisValue = value?.[axis];
  return finiteNonNegative(axisValue) ? axisValue : 0;
}

function cssNumber(value: number): string {
  // Keep the full floating-point result. Rounding source and atlas geometry
  // independently is a common source of one-pixel seams between sprites.
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
}

/**
 * Converts a manifest candidate into one explicit pixel rectangle.
 *
 * Current CubixRecipes atlases use `pixel` coordinates: x/y are the source
 * pixel origin and w/h are the source rectangle size. `cell` is deliberately
 * opt-in; it is never inferred from a plausible-looking number.
 */
export function normalizeSpriteSourceRect(input: SpriteGeometryInput): SpriteSourceRect | null {
  if (!input.imageUrl || !finiteNonNegative(input.x) || !finiteNonNegative(input.y) || !finitePositive(input.w) || !finitePositive(input.h)) {
    return null;
  }

  const coordinateSpace = input.coordinateSpace ?? 'pixel';
  const spacingX = axisValue(input.spacing, 'x');
  const spacingY = axisValue(input.spacing, 'y');
  const paddingX = axisValue(input.padding, 'x');
  const paddingY = axisValue(input.padding, 'y');
  let sourceX = input.x;
  let sourceY = input.y;
  let sourceWidth = input.w;
  let sourceHeight = input.h;

  if (coordinateSpace === 'cell') {
    const cellWidth = input.tileSize;
    const cellHeight = input.tileSize;
    if (!finitePositive(cellWidth) || !finitePositive(cellHeight)) return null;
    sourceX = paddingX + input.x * (cellWidth + spacingX);
    sourceY = paddingY + input.y * (cellHeight + spacingY);
    sourceWidth = input.w * cellWidth + Math.max(0, input.w - 1) * spacingX;
    sourceHeight = input.h * cellHeight + Math.max(0, input.h - 1) * spacingY;
  }

  const fallbackCellWidth = input.tileSize ?? sourceWidth;
  const fallbackCellHeight = input.tileSize ?? sourceHeight;
  const inferredColumns = finitePositive(input.columns) ? input.columns : 0;
  const inferredRows = finitePositive(input.rows) ? input.rows : 0;
  const atlasWidth = input.atlasWidth ?? (
    inferredColumns > 0
      ? paddingX * 2 + inferredColumns * fallbackCellWidth + Math.max(0, inferredColumns - 1) * spacingX
      : 0
  );
  const atlasHeight = input.atlasHeight ?? (
    inferredRows > 0
      ? paddingY * 2 + inferredRows * fallbackCellHeight + Math.max(0, inferredRows - 1) * spacingY
      : 0
  );
  if (!finitePositive(atlasWidth) || !finitePositive(atlasHeight)) return null;

  const epsilon = 1e-6;
  if (sourceX + sourceWidth > atlasWidth + epsilon || sourceY + sourceHeight > atlasHeight + epsilon) return null;

  return {
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    atlasWidth,
    atlasHeight,
    imageUrl: input.imageUrl
  };
}

export function fitSpriteToBox(rect: SpriteSourceRect, targetWidth: number, targetHeight: number): FittedSpriteGeometry | null {
  if (!finitePositive(rect.sourceWidth) || !finitePositive(rect.sourceHeight) || !finitePositive(rect.atlasWidth) || !finitePositive(rect.atlasHeight)) return null;
  if (!finitePositive(targetWidth) || !finitePositive(targetHeight)) return null;
  const scale = Math.min(targetWidth / rect.sourceWidth, targetHeight / rect.sourceHeight);
  if (!finitePositive(scale)) return null;
  const renderWidth = rect.sourceWidth * scale;
  const renderHeight = rect.sourceHeight * scale;
  return {
    scale,
    renderWidth,
    renderHeight,
    backgroundWidth: rect.atlasWidth * scale,
    backgroundHeight: rect.atlasHeight * scale,
    backgroundX: (targetWidth - renderWidth) / 2 - rect.sourceX * scale,
    backgroundY: (targetHeight - renderHeight) / 2 - rect.sourceY * scale
  };
}

/** Creates the 32px logical sprite layer shared by all icon surfaces. */
export function spriteStyle(rect: SpriteSourceRect, targetWidth = 32, targetHeight = targetWidth): CSSProperties | undefined {
  const geometry = fitSpriteToBox(rect, targetWidth, targetHeight);
  if (!geometry) return undefined;
  return {
    display: 'block',
    width: `${cssNumber(targetWidth)}px`,
    height: `${cssNumber(targetHeight)}px`,
    backgroundImage: `url(${rect.imageUrl})`,
    backgroundPosition: `${cssNumber(geometry.backgroundX)}px ${cssNumber(geometry.backgroundY)}px`,
    backgroundSize: `${cssNumber(geometry.backgroundWidth)}px ${cssNumber(geometry.backgroundHeight)}px`,
    backgroundRepeat: 'no-repeat',
    '--sprite-source-x': cssNumber(rect.sourceX),
    '--sprite-source-y': cssNumber(rect.sourceY),
    '--sprite-source-width': cssNumber(rect.sourceWidth),
    '--sprite-source-height': cssNumber(rect.sourceHeight),
    '--sprite-atlas-width': cssNumber(rect.atlasWidth),
    '--sprite-atlas-height': cssNumber(rect.atlasHeight),
    '--sprite-fit-scale': cssNumber(geometry.scale)
  } as CSSProperties;
}

export function snapCssPixel(value: number, devicePixelRatio: number): number {
  if (!Number.isFinite(value) || !finitePositive(devicePixelRatio)) return value;
  return Math.round(value * devicePixelRatio) / devicePixelRatio;
}

/** Finds visible RGBA bounds without mutating or allocating an image canvas. */
export function findAlphaBounds(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  alphaThreshold = 1
): AlphaBounds | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null;
  if (rgba.length < width * height * 4) return null;
  const threshold = Math.max(0, Math.min(255, alphaThreshold));
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  let found = false;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] <= threshold) continue;
      found = true;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }

  return found ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
}
