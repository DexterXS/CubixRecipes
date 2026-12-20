import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import type { RecipeDraftTemplate } from '../../types';
import { IconSurfaceSettingsProvider } from '../icon-settings/IconSurfaceSettingsContext';
import { DraftsWorkspace, type DraftsWorkspaceProps } from './DraftsWorkspace';

afterEach(() => {
  cleanup();
});

function matrix(): RecipeDraftTemplate['recipe']['matrix'] {
  return Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({ raw: '' })));
}

function draft(id = 'draft-1'): RecipeDraftTemplate {
  return {
    id,
    outputRaw: '<minecraft:stone>',
    recipe: {
      recipe_uid: id,
      recipe_type: 'ct_shaped',
      binding_mode: 'soft',
      name: null,
      output: { raw: '<minecraft:stone>' },
      output_resolution: null,
      grid_w: 3,
      grid_h: 3,
      matrix: matrix(),
      source: { kind: 'local_draft', path: `draft:${id}` }
    },
    sourceText: 'recipes.addShaped(<minecraft:stone>, [[null]]);',
    createdByEmail: 'tester@example.com',
    createdAt: 1,
    updatedAt: 1,
    name: 'Stone #1'
  };
}

function baseProps(overrides: Partial<DraftsWorkspaceProps> = {}): DraftsWorkspaceProps {
  const firstDraft = draft();
  const items = [
    { raw: '<minecraft:stone>', draftCount: 1, hasNbt: false },
    { raw: '<minecraft:dirt>', draftCount: 1, hasNbt: false }
  ];
  return {
    email: 'tester@example.com',
    selectedDraftItemRaw: '<minecraft:stone>',
    draftItemEntries: items,
    groupedDraftItems: [{ name: 'Все предметы', key: 'all', items }],
    draftItemSearchQuery: '',
    draftItemSortMode: 'date-desc',
    draftItemGroupMode: 'none',
    collapsedDraftGroups: {},
    draftItemPage: 0,
    draftItemPageCount: 1,
    selectedDraftTemplates: [firstDraft],
    draftPreviewAtlasUrl: '',
    displayMode: 'icons',
    animationsEnabled: false,
    canManageCloudFiles: true,
    resolveCellTitle: (raw) => raw,
    renderDraftCatalogIcon: () => null,
    renderCraftItemIcon: () => null,
    renderItemTooltip: () => null,
    resolveRecipeGridIconStyle: () => undefined,
    getRecipeAvailability: () => 'unknown',
    onSelectDraftItem: vi.fn(),
    onChangeDraftSearch: vi.fn(),
    onChangeDraftSort: vi.fn(),
    onChangeDraftGroup: vi.fn(),
    onChangeDraftPage: vi.fn(),
    onToggleDraftGroup: vi.fn(),
    onOpenDraft: vi.fn(),
    onOpenDraftContextMenu: vi.fn(),
    onExportDrafts: vi.fn(),
    ...overrides
  };
}

function renderWorkspace(props: DraftsWorkspaceProps) {
  return render(
    <IconSurfaceSettingsProvider
      desktopSettings={null}
      mobileSettings={null}
      canEdit={false}
      onLiveChange={vi.fn()}
      onSave={async () => undefined}
    >
      <DraftsWorkspace {...props} />
    </IconSurfaceSettingsProvider>
  );
}

test('clears the draft item multi-selection completely', () => {
  renderWorkspace(baseProps());

  expect(screen.getByLabelText('draft-selected-count').textContent).toContain('Выбрано: 1');
  fireEvent.click(screen.getByLabelText('clear-draft-selection'));

  expect(screen.queryByLabelText('draft-selected-count')).toBeNull();
});

test('syncs internal selection when the selected draft item changes outside the panel', () => {
  const initial = baseProps();
  const { rerender } = renderWorkspace(initial);

  rerender(
    <IconSurfaceSettingsProvider
      desktopSettings={null}
      mobileSettings={null}
      canEdit={false}
      onLiveChange={vi.fn()}
      onSave={async () => undefined}
    >
      <DraftsWorkspace {...initial} selectedDraftItemRaw="<minecraft:dirt>" />
    </IconSurfaceSettingsProvider>
  );

  expect(screen.getByRole('button', { name: 'draft-item-<minecraft:dirt>' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'draft-item-<minecraft:stone>' }).getAttribute('aria-pressed')).toBe('false');
});

test('passes edited preview matrix when opening the selected draft in the editor', () => {
  const onOpenDraft = vi.fn();
  renderWorkspace(baseProps({ heldItemRaw: '<minecraft:dirt>', onOpenDraft }));

  fireEvent.click(screen.getByLabelText('cell-0-0'));
  fireEvent.click(screen.getByRole('button', { name: 'edit-selected-draft-template' }));

  expect(onOpenDraft).toHaveBeenCalledTimes(1);
  expect(onOpenDraft.mock.calls[0][1]?.[0]?.[0]?.raw).toBe('<minecraft:dirt>');
  expect(onOpenDraft.mock.calls[0][1]?.[0]?.[0]?.resolution).toBeNull();

  onOpenDraft.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'edit-draft-template-draft-1' }));
  expect(onOpenDraft.mock.calls[0][1]?.[0]?.[0]?.raw).toBe('<minecraft:dirt>');
});

test('shows the current grid size as a status instead of dead mode buttons', () => {
  renderWorkspace(baseProps());

  expect(screen.getByLabelText('draft-grid-mode-current').textContent).toContain('3×3');
  expect(screen.queryByRole('button', { name: 'draft-grid-mode-3' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'draft-grid-mode-9' })).toBeNull();
});
