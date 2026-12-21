import { describe, expect, it } from 'vitest';
import { buildIconSurfaceCssVars, normalizeIconSurfaceSettings } from './iconSurfaces';

function cssVars(settings?: Parameters<typeof buildIconSurfaceCssVars>[0]): Record<string, string> {
  return buildIconSurfaceCssVars(settings, null) as Record<string, string>;
}

describe('buildIconSurfaceCssVars', () => {
  it('emits centered placement variables for scale mode', () => {
    const vars = cssVars({
      nei: { mode: 'scale', cell: 34, icon: 28, gap: 5 }
    });

    expect(vars['--icon-nei-render-position']).toBe('absolute');
    expect(vars['--icon-nei-render-left']).toBe('50%');
    expect(vars['--icon-nei-render-top']).toBe('50%');
    expect(vars['--icon-nei-render-width']).toBe('32px');
    expect(vars['--icon-nei-render-transform']).toBe('translate(-50%, -50%) scale(0.875)');
    expect(vars['--icon-nei-atlas-render-width']).toBe('32px');
    expect(vars['--icon-nei-atlas-render-transform']).toBe('translate(-50%, -50%) scale(0.875)');
  });

  it('keeps grid and wrapper modes in normal centered grid flow', () => {
    const vars = cssVars({
      craftGrid9: { mode: 'grid', cell: 36, icon: 20, gap: 2 },
      draftPreview: { mode: 'wrapper', cell: 48, icon: 28, gap: 2 }
    });

    expect(vars['--icon-craft-grid9-render-position']).toBe('relative');
    expect(vars['--icon-craft-grid9-render-width']).toBe('20px');
    expect(vars['--icon-craft-grid9-render-transform']).toBe('none');
    expect(vars['--icon-craft-grid9-atlas-render-transform']).toBe('scale(0.625)');
    expect(vars['--icon-draft-preview-render-position']).toBe('relative');
    expect(vars['--icon-draft-preview-render-left']).toBe('auto');
    expect(vars['--icon-draft-preview-render-transform']).toBe('none');
  });

  it('publishes placement variables for every configured surface', () => {
    const vars = cssVars();

    expect(vars['--icon-nei-render-transform']).toBeTruthy();
    expect(vars['--icon-favorites-render-transform']).toBeTruthy();
    expect(vars['--icon-draft-items-render-transform']).toBeTruthy();
    expect(vars['--icon-craft-output-render-transform']).toBeTruthy();
    expect(vars['--icon-draft-preview9-render-transform']).toBeTruthy();
    expect(vars['--icon-draft-template-icon-render-transform']).toBeTruthy();
    expect(vars['--icon-auction-nei-render-transform']).toBeTruthy();
  });

  it('fills new controls from legacy profiles without moving existing icons', () => {
    const normalized = normalizeIconSurfaceSettings({ nei: { cell: 34, icon: 28, gap: 5, mode: 'scale' } });

    expect(normalized.nei.gapX).toBe(5);
    expect(normalized.nei.gapY).toBe(5);
    expect(normalized.nei.padding).toBe(0);
    expect(normalized.nei.spriteScale).toBe(1);
    expect(normalized.nei.smoothing).toBe('pixelated');
  });

  it('preserves an explicit zero gap', () => {
    const normalized = normalizeIconSurfaceSettings({ nei: { gap: 0 } });

    expect(normalized.nei.gap).toBe(0);
    expect(normalized.nei.gapX).toBe(0);
    expect(normalized.nei.gapY).toBe(0);
  });
});
