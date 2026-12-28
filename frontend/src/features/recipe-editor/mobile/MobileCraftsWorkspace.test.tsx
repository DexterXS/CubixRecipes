import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { MobileCraftsWorkspace } from './MobileCraftsWorkspace';
import type { MobilePlacementSignal } from './useMobileItemPlacement';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function renderWorkspace(options: {
  heldItemRaw?: string | null;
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
      mobilePlacementSignal={options.signal ?? null}
      onReleaseHeldItem={options.onReleaseHeldItem}
      placementScopeKey="test-scope"
    />
  );
}

function openNei() {
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
}

function isTabOpen(id: string) {
  return document.querySelector(`[data-crafts-page="${id}"]:not([hidden])`) !== null;
}

test('primary destinations are normal non-modal pages, and repeated taps do not leave a page', () => {
  renderWorkspace();
  expect(isTabOpen('craft')).toBe(true);
  for (const [tab, name] of [['nei', 'NEI'], ['favorites', 'Избранное'], ['drafts', 'Черновики'], ['more', 'Ещё']]) {
    const button = screen.getByRole('button', { name });
    fireEvent.click(button);
    expect(isTabOpen(tab)).toBe(true);
    expect(isTabOpen('craft')).toBe(false);
    expect(document.querySelectorAll('[data-crafts-page]:not([hidden])')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.queryByRole('button', { name: /Закрыть панель|Развернуть панель|Уменьшить панель/ })).toBeNull();
    fireEvent.click(button);
    expect(isTabOpen(tab)).toBe(true);
    expect(button.getAttribute('aria-current')).toBe('page');
  }
  fireEvent.click(screen.getByRole('button', { name: 'Крафт' }));
  expect(isTabOpen('craft')).toBe(true);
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
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 1, type: 'PICK_FROM_NEI', source: 'nei', raw: '<minecraft:stone>', scopeKey: 'test-scope' }}
    />
  );
  expect(isTabOpen('nei')).toBe(false);

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw={null}
      placementScopeKey="test-scope"
      mobilePlacementSignal={{ id: 2, type: 'RELEASE_ON_BACKGROUND', scopeKey: 'test-scope' }}
    />
  );
  expect(isTabOpen('nei')).toBe(true);
  expect(screen.getByTestId('nei-panel')).toBeTruthy();
});

test('manual tab navigation cancels pending automatic return without clearing the held item', () => {
  const view = (signal: MobilePlacementSignal | null) => <MobileCraftsWorkspace
    mode="editor"
    recipeBuilder={<div>Editor</div>}
    recipeFiles={<div>Files</div>}
    neiPanel={<div>NEI panel</div>}
    heldItemRaw={signal?.type === 'PICK_FROM_NEI' ? '<minecraft:stone>' : null}
    mobilePlacementSignal={signal}
    placementScopeKey="test-scope"/>;
  const rendered = render(view(null));
  openNei();
  rendered.rerender(view({ id: 1, type: 'PICK_FROM_NEI', raw: '<minecraft:stone>', scopeKey: 'test-scope' }));
  expect(isTabOpen('craft')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Ещё' }));
  rendered.rerender(view({ id: 2, type: 'RELEASE_BY_BUTTON', scopeKey: 'test-scope' }));
  expect(isTabOpen('more')).toBe(true);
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
      placementScopeKey="test-scope"
      mobilePlacementSignals={[
        { id: 1, type: 'PICK_FROM_NEI', source: 'nei', raw: '<minecraft:stone>', scopeKey: 'test-scope' },
        { id: 2, type: 'RELEASE_ON_BACKGROUND', scopeKey: 'test-scope' },
      ]}
    />
  );

  expect(isTabOpen('nei')).toBe(true);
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

test('opening a draft returns to crafting without removing the draft tab or selection', () => {
  const view=(revision:number)=><MobileCraftsWorkspace mode="editor" recipeBuilder={<div>Editor</div>}
    recipeFiles={<div>Files</div>} neiPanel={<div>NEI panel</div>} draftItemsPanel={<div>Drafts list</div>}
    draftTemplatesPanel={<div>Selected template</div>} selectedDraftItemRaw="<minecraft:stone>"
    editorFocusRevision={revision} />;
  const screenView = render(view(0));
  const draftTab = screen.getByRole('button',{name:'Черновики'});
  fireEvent.click(draftTab);
  expect(isTabOpen('drafts')).toBe(true);
  screenView.rerender(view(1));
  expect(isTabOpen('drafts')).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(isTabOpen('drafts')).toBe(true);
  expect(screen.getByText('Selected template')).toBeTruthy();
});


test('old sheet size preferences cannot interrupt page navigation or remount page state',()=>{
  window.sessionStorage.setItem('cubixrecipes:mobile-sheet-size:v2:drafts','compact');
  window.localStorage.setItem('cubixrecipes:mobile-item-panel-behavior:v1:anonymous:none','persistent');
  renderWorkspace();
  const draft = screen.getByTestId('draft-items-panel');
  const recipe = screen.getByTestId('recipe-editor');
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(isTabOpen('drafts')).toBe(true);
  expect(recipe.closest('[data-crafts-page]')?.hasAttribute('hidden')).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Крафт'}));
  expect(isTabOpen('craft')).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Черновики'}));
  expect(screen.getByTestId('draft-items-panel')).toBe(draft);
  expect(screen.getByTestId('recipe-editor')).toBe(recipe);
  expect(draft.closest('[data-crafts-page]')?.getAttribute('data-size')).toBeNull();
  window.localStorage.clear();
});


test('restores a previously scrolled pane after a browser clears its hidden offset', () => {
  renderWorkspace();
  openNei();
  const catalog = screen.getByTestId('nei-panel');
  catalog.scrollTop = 137;
  catalog.scrollLeft = 11;
  fireEvent.scroll(catalog);
  fireEvent.click(screen.getByRole('button', { name: 'Крафт' }));
  catalog.scrollTop = 0;
  catalog.scrollLeft = 0;
  fireEvent.scroll(catalog); // a hidden element must not overwrite remembered offsets
  openNei();
  expect(catalog.scrollTop).toBe(137);
  expect(catalog.scrollLeft).toBe(11);
});

test('embedded draft deep link activates the bottom page once and preserves the existing editor',()=>{
 const complete=vi.fn();const view=(request:number,editorFocusRevision=0)=><MobileCraftsWorkspace mode="editor" recipeBuilder={<div data-testid="existing-editor">Editor</div>} recipeFiles={<div>Files</div>} neiPanel={<div>NEI panel</div>} draftItemsPanel={<div>Drafts list</div>} editorFocusRevision={editorFocusRevision} draftFocusRequest={request} onDraftFocusHandled={complete}/>;
 const mounted=render(view(1));const editor=screen.getByTestId('existing-editor');expect(isTabOpen('drafts')).toBe(true);expect(complete).toHaveBeenCalledWith(1);
 mounted.rerender(view(0));expect(isTabOpen('drafts')).toBe(true);mounted.rerender(view(0,1));expect(isTabOpen('drafts')).toBe(false);expect(screen.getByTestId('existing-editor')).toBe(editor);expect(complete).toHaveBeenCalledTimes(1);
});
