import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsModal } from './AppSettingsModal';

type Props = ComponentProps<typeof AppSettingsModal>;

function buildProps(overrides: Partial<Props> = {}): Props {
  return {
    open: true,
    uiPreferences: {
      display_mode: 'text',
      animations_enabled: true,
      density_mode: 'normal',
      editor_mode: 'edit',
      theme_mode: 'dark',
      ui_scale: 1,
      nei_page_size: 32,
      language: 'ru',
      active_view_tab: 'editor',
      reset_layout_version: 4,
      panel_layout: [],
      workspace_layout: { columns: 3, compact_header: true },
      icon_surfaces: {},
      mobile_icon_surfaces: {}
    },
    canManageSettings: true,
    canUseNeiFavorites: true,
    sharedCraftDraftEnabled: false,
    iconSettingsEnabled: false,
    isHotkeyDebugEnabled: false,
    debugFilters: { api: true },
    debugLevelFilters: { info: true },
    debugCategoryLabels: { api: 'API' },
    debugLevelLabels: { info: 'Info' },
    neiFavorites: {
      activeTabId: 'default',
      favoriteHotkey: 'A',
      hiddenPatterns: [],
      tabs: [{ id: 'default', name: 'Основное', items: [] }]
    },
    neiHiddenPatternsDraft: '',
    onClose: vi.fn(),
    onUiScaleChange: vi.fn(),
    onNeiPageSizeChange: vi.fn(),
    onSharedCraftDraftChange: vi.fn(),
    onIconSettingsEnabledChange: vi.fn(),
    onHotkeyDebugEnabledChange: vi.fn(),
    onDebugFilterChange: vi.fn(),
    onDebugLevelChange: vi.fn(),
    onFavoriteHotkeyChange: vi.fn(),
    onHiddenPatternsChange: vi.fn(),
    ...overrides
  };
}

describe('AppSettingsModal', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('focuses the close control, closes on Escape, and restores the opener focus', async () => {
    const opener = document.createElement('button');
    opener.type = 'button';
    opener.textContent = 'Open settings';
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();
    const view = render(<AppSettingsModal {...buildProps({ onClose })} />);

    const close = screen.getByRole('button', { name: 'Закрыть' });
    await waitFor(() => expect(document.activeElement).toBe(close));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    view.rerender(<AppSettingsModal {...buildProps({ open: false, onClose })} />);
    expect(document.activeElement).toBe(opener);
  });

  it('keeps Tab focus inside the settings dialog', async () => {
    render(<AppSettingsModal {...buildProps()} />);
    const dialog = screen.getByRole('dialog', { name: 'Настройки' });
    const close = within(dialog).getByRole('button', { name: 'Закрыть' });
    const last = within(dialog).getByLabelText('nei-hidden-patterns');

    await waitFor(() => expect(document.activeElement).toBe(close));
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('does not expose obsolete panel resize or pin modes', () => {
    render(<AppSettingsModal {...buildProps()} />);
    expect(screen.queryByText('После выбора предмета')).toBeNull();
    expect(screen.queryByLabelText('mobile-panel-behavior-persistent')).toBeNull();
  });

  it('changes the icon settings visibility toggle', () => {
    const onIconSettingsEnabledChange = vi.fn();
    render(<AppSettingsModal {...buildProps({ onIconSettingsEnabledChange })} />);

    fireEvent.click(screen.getByLabelText('icon-settings-enabled'));

    expect(onIconSettingsEnabledChange).toHaveBeenCalledWith(true);
  });
});
