import { describe, expect, test } from 'vitest';

import { buildWorkspaceNavigation } from './workspaceNavigation';

const allPermissions = {
  canCreateTemplates: true,
  canEditRecipes: true,
  canManageCloudFiles: true,
  canManageTasks: true,
  canUseTechnicalPanel: true
};

describe('buildWorkspaceNavigation', () => {
  test('returns product-oriented Russian workspace labels', () => {
    const tabs = buildWorkspaceNavigation('ru', allPermissions);

    expect(tabs.map((tab) => tab.id)).toEqual(['editor', 'itemdb', 'entities', 'bestiary', 'commands', 'recipe', 'auctions', 'tasks', 'cloud', 'technical']);
    expect(tabs.map((tab) => tab.label)).toEqual(['Крафты', 'База предметов', 'Сущности', '📖 Бестиарий', 'Команды', 'Черновики', 'Аукционы', 'Задачи', 'Файлы', 'Техраздел']);
  });

  test('includes mechanisms only with the explicit grant, in both languages', () => {
    for (const language of ['ru', 'en'] as const) {
      const built = buildWorkspaceNavigation(language, { ...allPermissions, canUseMachines: true });
      expect(built.find(tab => tab.id === 'machines')?.label).toBe(language === 'ru' ? 'Механизмы' : 'Machines');
      expect(buildWorkspaceNavigation(language, { ...allPermissions, canUseMachines: true, allowedTabs: ['editor'] }).some(tab => tab.id === 'machines')).toBe(false);
      expect(buildWorkspaceNavigation(language, { ...allPermissions, canUseMachines: false, allowedTabs: ['machines'] }).map(tab => tab.id)).toEqual(['machines']);
    }
  });

  test('hides restricted sections without hiding the recipe editor', () => {
    const tabs = buildWorkspaceNavigation('en', {
      canCreateTemplates: false,
      canEditRecipes: false,
      canManageCloudFiles: false,
      canManageTasks: false,
      canUseTechnicalPanel: false
    });

    expect(tabs).toEqual([
      {
        id: 'editor',
        label: 'Recipes',
        area: 'recipes',
        description: 'Editor and NEI'
      },
      {
        id: 'itemdb',
        label: 'Item Database',
        area: 'recipes',
        description: 'Resources, traits and value'
      },
      {
        id: 'entities',
        label: 'Entities',
        area: 'recipes',
        description: 'Dragons, bosses, mobs'
      }
    ]);
  });
});
