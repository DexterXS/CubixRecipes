import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { AppWorkspaceNav } from './AppWorkspaceNav';
import type { WorkspaceNavigationItem } from './workspaceNavigation';

const tabs: WorkspaceNavigationItem[] = [
  { id: 'editor', label: 'Крафты', area: 'recipes', description: 'Редактор' },
  { id: 'itemdb', label: 'База предметов', area: 'recipes', description: 'Паспорта' }
];

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  cleanup();
});

test('desktop navigation enters item database and exits back to the selected workspace', async () => {
  const onSelectTab = vi.fn();
  render(<AppWorkspaceNav tabs={tabs} activeTab="editor" onSelectTab={onSelectTab} />);

  fireEvent.click(screen.getByTestId('workspace-tab-itemdb'));

  await waitFor(() => expect(window.location.search).toBe('?workspace=itemdb'));
  expect(screen.getByTestId('workspace-tab-itemdb').className).toContain('active');
  expect(onSelectTab).not.toHaveBeenCalled();

  fireEvent.click(screen.getByTestId('workspace-tab-editor'));

  await waitFor(() => expect(window.location.search).toBe(''));
  expect(onSelectTab).toHaveBeenCalledWith('editor');
  expect(screen.getByTestId('workspace-tab-editor').className).toContain('active');
  expect(screen.getByTestId('workspace-tab-itemdb').className).not.toContain('active');
});
