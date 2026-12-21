import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';

import { MobileCraftsWorkspace } from './MobileCraftsWorkspace';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

function renderWorkspace(heldItemRaw: string | null = null, itemPickRevision = 0) {
  return render(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      draftItemsPanel={<div data-testid="draft-items-panel">draft items</div>}
      draftTemplatesPanel={<div data-testid="draft-templates-panel">draft templates</div>}
      heldItemRaw={heldItemRaw}
      itemPickRevision={itemPickRevision}
    />
  );
}

test('opens one bottom sheet at a time and returns to the editor on a repeated tap', () => {
  renderWorkspace();

  expect(screen.getByTestId('recipe-editor')).toBeTruthy();
  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
  expect(screen.getByTestId('nei-panel')).toBeTruthy();
  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeTruthy();
  expect(document.querySelector('[data-sheet-id="favorites"][data-open="true"]')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeNull();
});

test('keeps auxiliary panels mounted and closes an unpinned panel after picking an item', () => {
  const view = renderWorkspace();
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));

  expect(screen.getByTestId('favorites-panel')).toBeTruthy();
  expect(screen.getByTestId('draft-items-panel')).toBeTruthy();
  expect(screen.getByTestId('draft-templates-panel')).toBeTruthy();

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      draftItemsPanel={<div data-testid="draft-items-panel">draft items</div>}
      draftTemplatesPanel={<div data-testid="draft-templates-panel">draft templates</div>}
      heldItemRaw="<minecraft:stone>"
      itemPickRevision={1}
    />
  );

  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeNull();
  expect(screen.getByTestId('nei-panel')).toBeTruthy();
});

test('keeps the sheet open when held item changes because a drag started', () => {
  const view = renderWorkspace();
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw="<minecraft:stone>"
    />
  );

  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeTruthy();
});

test('a pinned panel remains open after item selection', () => {
  const view = renderWorkspace();
  fireEvent.click(screen.getByRole('button', { name: 'NEI' }));
  fireEvent.click(screen.getByRole('button', { name: 'Закрепить панель' }));

  view.rerender(
    <MobileCraftsWorkspace
      mode="editor"
      recipeBuilder={<div data-testid="recipe-editor">recipe</div>}
      recipeFiles={<div data-testid="recipe-files">files</div>}
      neiPanel={<div data-testid="nei-panel">nei</div>}
      favoritesPanel={<div data-testid="favorites-panel">favorites</div>}
      heldItemRaw="<minecraft:stone>"
    />
  );

  expect(document.querySelector('[data-sheet-id="nei"][data-open="true"]')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Открепить панель' })).toBeTruthy();
});
