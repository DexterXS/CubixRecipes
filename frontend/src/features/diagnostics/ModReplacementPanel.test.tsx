import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ModReplacementPanel } from './ModReplacementPanel';

describe('ModReplacementPanel', () => {
  it('uses responsive layout classes instead of fixed inline columns', () => {
    render(
      <ModReplacementPanel
        language="ru"
        mods={[]}
        selectedMod=""
        items={[]}
        mappings={{}}
        loading={false}
        status=""
        heldItemRaw={null}
        neiPanel={<div>NEI</div>}
        renderItemIcon={() => null}
        resolveItemTitle={(raw) => raw}
        getCachedItemIconUrl={() => null}
        onSelectedModChange={() => undefined}
        onMappingChange={() => undefined}
        onHeldItemChange={() => undefined}
        onReplace={() => undefined}
      />
    );

    const layout = document.querySelector('.mod-replacement-layout');
    expect(layout).toBeTruthy();
    expect(layout?.hasAttribute('style')).toBe(false);
    expect(screen.getByText('NEI').parentElement?.classList.contains('mod-replacement-nei')).toBe(true);
  });
});
