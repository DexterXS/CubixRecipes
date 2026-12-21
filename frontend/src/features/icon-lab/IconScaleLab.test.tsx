import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { IconScaleLab } from './IconScaleLab';

describe('IconScaleLab diagnostics', () => {
  it('shows a safe on-screen JSON report after automatic diagnostics', async () => {
    render(
      <IconScaleLab
        sampleRaw="<minecraft:stone>"
        sampleTitle="Stone"
        surfaceIds={['nei', 'draftItems']}
        technicalInfo={{ atlasRevision: 'test-revision', sourceX: 0, sourceY: 0 }}
        renderSampleIcon={() => <span className="item-sprite" style={{ width: '32px', height: '32px' }} aria-hidden="true" />}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Автоматическая диагностика' }));

    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Отчёт собран'));
    const report = document.querySelector('.icon-lab-report pre')?.textContent ?? '';
    expect(report).toContain('"devicePixelRatio"');
    expect(report).toContain('"surfaceAvailability"');
    expect(report).toContain('"nei"');
    expect(report).toContain('"draftItems"');
  });
});
