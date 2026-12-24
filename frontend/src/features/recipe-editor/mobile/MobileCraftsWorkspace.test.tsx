import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { MobileCraftsWorkspace } from './MobileCraftsWorkspace';
import type { MobilePanelBehavior, MobilePlacementSignal } from './useMobileItemPlacement';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function renderWorkspace(options: {
  heldItemRaw?: string | null;
  behavior?: MobilePanelBehavior;
  signal?: MobilePlacementSignal | null;
  onReleaseHeldItem?: (reason: 'background') => void;
} = {}) {
  return render(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={(
        <div data-testid="recipe-editor">
          <div data-testid="safe-background">recipe</div>
          <div className="grid-wrap"><div className="grid-cell" data-testid="grid-cell">cell</div></div>
        </div>
      )}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      draftItemsPanel={<div data-testid="draft-items-panel">draft items</div>}
      draftTemplatesPanel={<div data-testid="draft-templates-panel">draft templates</div>}
      heldItemRaw={options.heldItemRaw ?? null}
      mobilePanelBehavior={options.behavior ?? 'auto'}
      mobilePlacementSignal={options.signal ?? null}
      onReleaseHeldItem={options.onReleaseHeldItem}
      placementScopeKey="test-scope"
    />
  );
}

function openNei() {
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
}

function isSheetOpen(id: string) {
  return document.querySelector(`[data-sheet-id="${id}"][data-open="true"]`) !== null;
}

test('opens one bottom sheet at a time and returns to the editor on a repeated tap', () => {
  renderWorkspace();

  expect(screen.getByTestId('recipe-editor')).toBeTruthy();
  expect(isSheetOpen('nei')).toBe(false);

  openNei();
  expect(isSheetOpen('nei')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
  expect(isSheetOpen('nei')).toBe(false);
});

test('auto mode hides NEI on selection and returns it only after explicit release', () => {
  const view = renderWorkspace();
  openNei();

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw="<minecraft:stone>"
      mobilePanelBehavior="auto"
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 1, type: 'PICK_FROM_NEI', source: 'nei', raw: '<minecraft:stone>', scopeKey: 'test-scope' }}
    />
  );
  expect(isSheetOpen('nei')).toBe(false);

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw={null}
      mobilePanelBehavior="auto"
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 2, type: 'RELEASE_ON_BACKGROUND', scopeKey: 'test-scope' }}
    />
  );
  expect(isSheetOpen('nei')).toBe(true);
  expect(screen.getByTestId('nei-panel')).toBeTruthy();
});

test('persistent mode keeps the catalog open and single mode does not return it', () => {
  const persistent = renderWorkspace({ behavior: 'persistent' });
  openNei();
  persistent.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div>files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      heldItemRaw="<minecraft:stone>"
      mobilePanelBehavior="persistent"
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 1, type: 'PICK_FROM_NEI', raw: '<minecraft:stone>', scopeKey: 'test-scope' }}
    />
  );
  expect(isSheetOpen('nei')).toBe(true);
  persistent.unmount();

  const single = renderWorkspace({ behavior: 'single' });
  openNei();
  single.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div>files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      heldItemRaw="<minecraft:stone>"
      mobilePanelBehavior="single"
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 1, type: 'PICK_FROM_NEI', raw: '<minecraft:stone>', scopeKey: 'test-scope' }}
    />
  );
  expect(isSheetOpen('nei')).toBe(false);
  single.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div>files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      heldItemRaw={null}
      mobilePanelBehavior="single"
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 2, type: 'RELEASE_BY_BUTTON', scopeKey: 'test-scope' }}
    />
  );
  expect(isSheetOpen('nei')).toBe(false);
});

test('processes buffered pick and release signals in order during a rapid cycle', () => {
  const view = renderWorkspace();
  openNei();

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw={null}
      mobilePanelBehavior="auto"
      placementScopeKey="test-scope"
      mobilePlacementSignals={[
        { id: 1, type: 'PICK_FROM_NEI', source: 'nei', raw: '<minecraft:stone>', scopeKey: 'test-scope' },
        { id: 2, type: 'RELEASE_ON_BACKGROUND', scopeKey: 'test-scope' },
      ]}
    />
  );

  expect(isSheetOpen('nei')).toBe(true);
});

test('releases only on a safe editor background tap, never from the grid', () => {
  const onReleaseHeldItem = vi.fn();
  renderWorkspace({ heldItemRaw: '<minecraft:stone>', onReleaseHeldItem });
  const background = screen.getByTestId('safe-background');
  fireEvent.pointerDown(background, { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 10, clientY: 10 });
  fireEvent.pointerUp(background, { pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: 10, clientY: 10 });
  expect(onReleaseHeldItem).toHaveBeenCalledWith('background');

  onReleaseHeldItem.mockClear();
  const cell = screen.getByTestId('grid-cell');
  fireEvent.pointerDown(cell, { pointerId: 2, isPrimary: true, pointerType: 'touch', clientX: 10, clientY: 10 });
  fireEvent.pointerUp(cell, { pointerId: 2, isPrimary: true, pointerType: 'touch', clientX: 10, clientY: 10 });
  expect(onReleaseHeldItem).not.toHaveBeenCalled();
});

test('opening a draft returns to crafting without removing the draft drawer or selection', () => {
  const view=(revision:number)=><MobileCraftsWorkspace mode="editor" recipeBuilder={<div>Editor</div>}
    recipeFiles={<div>Files</div>} neiPanel={<div>NEI panel</div>} draftItemsPanel={<div>Drafts list</div>}
    draftTemplatesPanel={<div>Selected template</div>} selectedDraftItemRaw="<minecraft:stone>"
    editorFocusRevision={revision} />;
  const screenView = render(view(0));
  const drawer = screen.getByRole('button',{name:'Черновики'});
  fireEvent.click(drawer);
  expect(isSheetOpen('drafts')).toBe(true);
  screenView.rerender(view(1));
  expect(isSheetOpen('drafts')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(isSheetOpen('drafts')).toBe(true);
  expect(screen.getByText('Selected template')).toBeTruthy();
});


test('drafts use a full-height first opening after the mobile layout update and respect manual size choices',()=>{
  window.sessionStorage.removeItem('cubixrecipes:mobile-sheet-size:v2:drafts');
  window.sessionStorage.setItem('cubixrecipes:mobile-sheet-size:v1:drafts','medium');
  const first=renderWorkspace();
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(document.querySelector('[data-sheet-id="drafts"]')?.getAttribute('data-size')).toBe('expanded');
  first.unmount();
  window.sessionStorage.setItem('cubixrecipes:mobile-sheet-size:v2:drafts','compact');
  renderWorkspace();
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(document.querySelector('[data-sheet-id="drafts"]')?.getAttribute('data-size')).toBe('compact');
  window.sessionStorage.removeItem('cubixrecipes:mobile-sheet-size:v2:drafts');
});
