import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { MobileAppMenu } from './MobileAppMenu';

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  cleanup();
});

test('mobile app menu opens navigation and system actions', () => {
  const onSelectTab = vi.fn();
  const onResetServer = vi.fn();
  const onOpenSettings = vi.fn();

  render(
    <MobileAppMenu
      appName="CubixRecipes"
      userEmail="user@example.com"
      userRole="admin"
      serverName="HiTech"
      tabs={[{ id: 'editor', label: 'Главное меню' }, { id: 'cloud', label: 'Облако' }]}
      activeTab="editor"
      onSelectTab={onSelectTab}
      onResetServer={onResetServer}
      language="ru"
      canManageSettings
      canOpenSettings
      onLanguageChange={vi.fn()}
      onOpenSettings={onOpenSettings}
      onLogout={vi.fn()}
      editorTools={<section>Файлы рецептов</section>}
    />
  );

  const menuButton = screen.getByLabelText('mobile-app-menu');
  expect(menuButton.getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(menuButton);

  expect(menuButton.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('CubixRecipes')).toBeTruthy();
  expect(screen.getByText('Сменить сервер')).toBeTruthy();
  expect(screen.getByText('Файлы рецептов')).toBeTruthy();

  fireEvent.click(screen.getByText('Облако'));
  expect(onSelectTab).toHaveBeenCalledWith('cloud');
});

test('mobile navigation enters item database and returns to the selected app workspace', async () => {
  const onSelectTab = vi.fn();

  render(
    <MobileAppMenu
      appName="CubixRecipes"
      userEmail="user@example.com"
      userRole="admin"
      tabs={[{ id: 'editor', label: 'Крафты' }, { id: 'itemdb', label: 'База предметов' }]}
      activeTab="editor"
      onSelectTab={onSelectTab}
      language="ru"
      canManageSettings
      canOpenSettings
      onLanguageChange={vi.fn()}
      onOpenSettings={vi.fn()}
      onLogout={vi.fn()}
    />
  );

  const menuButton = screen.getByLabelText('mobile-app-menu');
  fireEvent.click(menuButton);
  fireEvent.click(screen.getByText('База предметов'));

  await waitFor(() => expect(window.location.search).toBe('?workspace=itemdb'));
  expect(onSelectTab).not.toHaveBeenCalled();

  fireEvent.click(menuButton);
  await waitFor(() => expect(screen.getByText('База предметов').closest('button')?.className).toContain('active'));

  fireEvent.click(screen.getByText('Крафты'));
  await waitFor(() => expect(window.location.search).toBe(''));
  expect(onSelectTab).toHaveBeenCalledWith('editor');
});
