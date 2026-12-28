import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    />
  );

  const menuButton = screen.getByLabelText('mobile-app-menu');
  expect(menuButton.getAttribute('aria-expanded')).toBe('false');

  fireEvent.click(menuButton);

  expect(menuButton.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('CubixRecipes')).toBeTruthy();
  expect(screen.getByText('Сменить сервер')).toBeTruthy();
  expect(screen.queryByText('Файлы рецептов')).toBeNull();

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

test('always expands every authorized group with clear headings and one current page',()=>{
 const onSelectTab=vi.fn();const tabs=[{id:'editor',label:'Крафты'},{id:'machines',label:'Механизмы'},{id:'itemdb',label:'База предметов'},{id:'staff',label:'Персонал'},{id:'auctions',label:'Аукционы'},{id:'tasks',label:'Задачи'},{id:'technical',label:'Техраздел'}];
 const view=render(<MobileAppMenu appName='CubixRecipes' userEmail='user@example.test' userRole='admin' tabs={tabs} activeTab='staff' onSelectTab={onSelectTab} language='ru' canManageSettings canOpenSettings onLanguageChange={vi.fn()} onOpenSettings={vi.fn()} onLogout={vi.fn()}/>);
 fireEvent.click(screen.getByLabelText('mobile-app-menu'));const panel=screen.getByLabelText('mobile-app-navigation');expect(panel.querySelectorAll('.mobile-nav-group')).toHaveLength(5);expect(panel.querySelectorAll('.mobile-nav-group details,.mobile-nav-group summary')).toHaveLength(0);
 const menu=within(panel);for(const tab of tabs)expect(menu.getByRole('button',{name:tab.label})).toBeTruthy();expect(panel.querySelectorAll('[aria-current=page]')).toHaveLength(1);expect(menu.getByRole('button',{name:'Персонал'}).getAttribute('aria-current')).toBe('page');
 fireEvent.click(menu.getByRole('button',{name:'Механизмы'}));expect(onSelectTab).toHaveBeenCalledWith('machines');expect(screen.queryByLabelText('mobile-app-navigation')).toBeNull();
 view.rerender(<MobileAppMenu appName='CubixRecipes' userEmail='user@example.test' userRole='default' tabs={tabs.filter(t=>t.id==='editor'||t.id==='itemdb')} activeTab='editor' onSelectTab={onSelectTab} language='ru' canManageSettings={false} canOpenSettings={false} onLanguageChange={vi.fn()} onOpenSettings={vi.fn()} onLogout={vi.fn()}/>);fireEvent.click(screen.getByLabelText('mobile-app-menu'));expect(screen.queryByRole('button',{name:'Техраздел'})).toBeNull();expect(screen.queryByRole('button',{name:'Аукционы'})).toBeNull();expect(screen.getByLabelText('mobile-app-navigation').querySelectorAll('.mobile-nav-group')).toHaveLength(2);
});
