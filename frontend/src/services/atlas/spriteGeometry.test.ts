import { describe, expect, it } from 'vitest';
import { findAlphaBounds, fitSpriteToBox, normalizeSpriteSourceRect, snapCssPixel, spriteStyle } from './spriteGeometry';

const sizes = [16, 32, 64, 128];
const targets = [16, 18, 20, 22, 24, 26, 28, 30, 32, 36, 40, 48, 64];

describe('sprite geometry', () => {
  it.each(sizes)('normalizes a %dpx square source without changing pixel coordinates', (size) => {
    const rect = normalizeSpriteSourceRect({
      x: size,
      y: size * 2,
      w: size,
      h: size,
      columns: 4,
      rows: 5,
      tileSize: size,
      imageUrl: '/atlas.png'
    });
    expect(rect).toMatchObject({ sourceX: size, sourceY: size * 2, sourceWidth: size, sourceHeight: size, atlasWidth: size * 4, atlasHeight: size * 5 });
  });

  it.each(targets)('fits a square source in a %dpx logical box and stays centered', (target) => {
    const rect = normalizeSpriteSourceRect({ x: 0, y: 0, w: 32, h: 32, columns: 4, rows: 4, tileSize: 32, imageUrl: '/atlas.png' });
    const geometry = fitSpriteToBox(rect!, target, target)!;
    expect(geometry.renderWidth).toBe(target);
    expect(geometry.renderHeight).toBe(target);
    expect(geometry.backgroundX).toBe(0);
    expect(geometry.backgroundY).toBe(0);
    expect(geometry.backgroundWidth).toBe(target * 4);
    expect(geometry.backgroundHeight).toBe(target * 4);
  });

  it('handles a rectangular source without stretching it to a square', () => {
    const rect = normalizeSpriteSourceRect({ x: 32, y: 0, w: 16, h: 32, columns: 3, rows: 1, tileSize: 32, imageUrl: '/atlas.png' });
    const geometry = fitSpriteToBox(rect!, 32, 32)!;
    expect(geometry.scale).toBe(1);
    expect(geometry.renderWidth).toBe(16);
    expect(geometry.renderHeight).toBe(32);
    expect(geometry.backgroundX).toBe(-24);
    expect(geometry.backgroundY).toBe(0);
  });

  it('converts explicitly declared cell coordinates with spacing and padding', () => {
    const rect = normalizeSpriteSourceRect({
      x: 2,
      y: 1,
      w: 1,
      h: 1,
      columns: 4,
      rows: 3,
      tileSize: 16,
      spacing: 2,
      padding: 3,
      coordinateSpace: 'cell',
      atlasWidth: 75,
      atlasHeight: 55,
      imageUrl: '/cells.png'
    });
    expect(rect).toMatchObject({ sourceX: 39, sourceY: 21, sourceWidth: 16, sourceHeight: 16 });
  });

  it('does not count a trailing spacing gutter in inferred page dimensions', () => {
    const rect = normalizeSpriteSourceRect({
      x: 1,
      y: 1,
      w: 2,
      h: 1,
      columns: 3,
      rows: 2,
      tileSize: 16,
      spacing: 2,
      padding: 3,
      coordinateSpace: 'cell',
      imageUrl: '/cells.png'
    });
    expect(rect).toMatchObject({
      sourceX: 21,
      sourceY: 21,
      sourceWidth: 34,
      sourceHeight: 16,
      atlasWidth: 58,
      atlasHeight: 40
    });
  });

  it('rejects rectangles outside the physical page', () => {
    expect(normalizeSpriteSourceRect({ x: 31, y: 0, w: 4, h: 4, atlasWidth: 32, atlasHeight: 32, imageUrl: '/atlas.png' })).toBeNull();
    expect(normalizeSpriteSourceRect({ x: 0, y: 0, w: 32, h: 32, columns: 1, rows: 1, tileSize: 32, imageUrl: '/atlas.png' })).not.toBeNull();
  });

  it('keeps the first cell, last full cell, and incomplete final row addressable', () => {
    const page = { columns: 4, rows: 3, tileSize: 32, imageUrl: '/atlas.png' };
    expect(normalizeSpriteSourceRect({ ...page, x: 0, y: 0, w: 32, h: 32 })).not.toBeNull();
    expect(normalizeSpriteSourceRect({ ...page, x: 96, y: 64, w: 32, h: 32 })).not.toBeNull();
    expect(normalizeSpriteSourceRect({ ...page, x: 0, y: 64, w: 32, h: 32 })).not.toBeNull();
  });

  it('applies user scale outside the geometry exactly once', () => {
    const rect = normalizeSpriteSourceRect({ x: 0, y: 0, w: 64, h: 64, columns: 2, rows: 2, tileSize: 64, imageUrl: '/atlas.png' })!;
    const style = spriteStyle(rect, 32)!;
    expect(style.width).toBe('32px');
    expect(style.height).toBe('32px');
    expect(style.backgroundSize).toBe('64px 64px');
    expect(style.transform).toBeUndefined();
    expect(fitSpriteToBox(rect, 32, 32)!.scale).toBe(.5);
    expect(style['--sprite-source-x' as keyof typeof style]).toBe('0');
    expect(style['--sprite-atlas-width' as keyof typeof style]).toBe('128');
  });

  it('returns null for missing or malformed data', () => {
    expect(normalizeSpriteSourceRect({ x: 0, y: 0, w: 0, h: 32, columns: 1, rows: 1, tileSize: 32, imageUrl: '/atlas.png' })).toBeNull();
    expect(normalizeSpriteSourceRect({ x: 0, y: 0, w: 32, h: 32, imageUrl: '/atlas.png' })).toBeNull();
    expect(fitSpriteToBox({ sourceX: 0, sourceY: 0, sourceWidth: 0, sourceHeight: 32, atlasWidth: 32, atlasHeight: 32, imageUrl: '/atlas.png' }, 32, 32)).toBeNull();
  });

  it('finds alpha bounds using exclusive right and bottom edges', () => {
    const rgba = new Uint8ClampedArray(4 * 4 * 4);
    rgba[(1 * 4 + 2) * 4 + 3] = 255;
    rgba[(2 * 4 + 1) * 4 + 3] = 128;
    expect(findAlphaBounds(rgba, 4, 4)).toEqual({ left: 1, top: 1, right: 3, bottom: 3, width: 2, height: 2 });
    expect(findAlphaBounds(new Uint8ClampedArray(4 * 4 * 4), 4, 4)).toBeNull();
    expect(findAlphaBounds(rgba, 4, 4, 200)).toEqual({ left: 2, top: 1, right: 3, bottom: 2, width: 1, height: 1 });
  });

  it('snaps only final CSS geometry to the physical pixel grid when requested', () => {
    expect(snapCssPixel(10.2, 1)).toBe(10);
    expect(snapCssPixel(10.2, 2)).toBe(10);
    expect(snapCssPixel(10.2, 2.5)).toBe(10.4);
  });
});
