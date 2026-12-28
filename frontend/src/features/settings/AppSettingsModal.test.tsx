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
    const last = within(dialog).getByRole('button',{name:/Дополнительные параметры/});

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

  it('preserves fallback icon settings for a role without the technical tab', () => {
    const onIconSettingsEnabledChange = vi.fn();
    render(<AppSettingsModal {...buildProps({ onIconSettingsEnabledChange })} />);

    fireEvent.click(screen.getByRole('button',{name:/Дополнительные параметры/}));
    fireEvent.click(screen.getByLabelText('icon-settings-enabled'));

    expect(onIconSettingsEnabledChange).toHaveBeenCalledWith(true);
  });
  it('moves technical controls into explicit shortcuts and keeps personal settings compact',()=>{
    const onOpenTechnical=vi.fn();render(<AppSettingsModal {...buildProps({technicalAvailable:true,onOpenTechnical})}/>);
    expect(screen.queryByLabelText('icon-settings-enabled')).toBeNull();
    expect(screen.queryByLabelText('hotkey-debug-enabled')).toBeNull();
    expect(screen.getByLabelText('ui-scale')).toBeTruthy();
    expect(screen.getByLabelText('nei-favorite-hotkey')).toBeTruthy();
    expect(screen.getByRole('button',{name:/Скрытые предметы NEI/}).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button',{name:/Дополнительные параметры/}).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button',{name:/Иконки Профили/}));expect(onOpenTechnical).toHaveBeenCalledWith('icons');
    fireEvent.click(screen.getByRole('button',{name:/Отладка Журнал/}));expect(onOpenTechnical).toHaveBeenCalledWith('debug');
  });
  it('deep-link to hidden patterns expands and focuses exact field',async()=>{
    render(<AppSettingsModal {...buildProps({canManageSettings:false,focusControl:'nei-hidden-patterns'})}/>);
    await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText('nei-hidden-patterns')));
    expect(screen.queryByLabelText('ui-scale')).toBeNull();
    expect(screen.queryByLabelText('hotkey-debug-enabled')).toBeNull();
  });

});
