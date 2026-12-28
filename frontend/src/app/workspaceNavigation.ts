import type { UiLanguage } from '../types';

export type WorkspaceTab = 'editor' | 'machines' | 'itemdb' | 'entities' | 'bestiary' | 'commands' | 'staff' | 'nicks' | 'recipe' | 'auctions' | 'tasks' | 'technical' | 'cloud';

export type WorkspaceNavigationPermissions = {
  canCreateTemplates: boolean;
  canEditRecipes: boolean;
  canManageCloudFiles: boolean;
  canManageTasks: boolean;
  canUseTechnicalPanel: boolean;
  canUseStaff?: boolean;
  canUseNicks?: boolean;
  canUseMachines?: boolean;
  allowedTabs?: string[];
};

export type WorkspaceNavigationItem = {
  id: WorkspaceTab;
  label: string;
  area: 'recipes' | 'files' | 'tasks' | 'auctions' | 'diagnostics';
  description: string;
};

type WorkspaceNavigationCandidate = WorkspaceNavigationItem & {
  visible: boolean;
};

const labels = {
  ru: {
    recipes: 'Крафты',
    machines: 'Механизмы', machinesDescription: 'Конструктор и рецепты',
    itemdb: 'База предметов',
    entities: 'Сущности',
    bestiary: '📖 Бестиарий', bestiaryDescription: 'Книга, добыча и статьи',
    commands: 'Команды', commandsDescription: 'Справочник и примеры',
    staff: 'Управление персоналом', staffDescription: 'Состав и досье',
    nicks: 'Ники', nicksDescription: 'Игроки и посещения после вайпа',
    drafts: 'Черновики',
    auctions: 'Аукционы',
    tasks: 'Задачи',
    technical: 'Техраздел',
    cloud: 'Файлы',
    recipesDescription: 'Редактор и NEI',
    itemdbDescription: 'Ресурсы, свойства и ценность',
    entitiesDescription: 'Драконы, боссы, мобы',
    draftsDescription: 'Шаблоны и заготовки',
    auctionsDescription: 'План и команды',
    tasksDescription: 'Рабочая доска',
    technicalDescription: 'Диагностика и админ-панели',
    cloudDescription: 'Облако .zs'
  },
  en: {
    recipes: 'Recipes',
    machines: 'Machines', machinesDescription: 'Designer and recipes',
    itemdb: 'Item Database',
    entities: 'Entities',
    bestiary: '📖 Bestiary', bestiaryDescription: 'Field guide, loot and articles',
    commands: 'Commands', commandsDescription: 'Reference and examples',
    staff: 'Staff Management', staffDescription: 'Roster and dossiers',
    nicks: 'Nicknames', nicksDescription: 'Players and visits after wipe',
    drafts: 'Drafts',
    auctions: 'Auctions',
    tasks: 'Tasks',
    technical: 'Tech',
    cloud: 'Files',
    recipesDescription: 'Editor and NEI',
    itemdbDescription: 'Resources, traits and value',
    entitiesDescription: 'Dragons, bosses, mobs',
    draftsDescription: 'Templates and drafts',
    auctionsDescription: 'Schedule and commands',
    tasksDescription: 'Work board',
    technicalDescription: 'Diagnostics and admin panels',
    cloudDescription: 'Cloud .zs'
  }
} as const;

export function buildWorkspaceNavigation(
  language: UiLanguage,
  permissions: WorkspaceNavigationPermissions
): WorkspaceNavigationItem[] {
  const text = language === 'ru' ? labels.ru : labels.en;
  const candidates: WorkspaceNavigationCandidate[] = [
    {
      id: 'editor',
      label: text.recipes,
      area: 'recipes',
      description: text.recipesDescription,
      visible: true
    },
    { id: 'machines', label: text.machines, area: 'recipes', description: text.machinesDescription, visible: !!permissions.canUseMachines },
    {
      id: 'itemdb',
      label: text.itemdb,
      area: 'recipes',
      description: text.itemdbDescription,
      visible: true
    },
    {
      id: 'entities',
      label: text.entities,
      area: 'recipes',
      description: text.entitiesDescription,
      visible: true
    },
    { id: 'bestiary', label: text.bestiary, area: 'files', description: text.bestiaryDescription, visible: permissions.canCreateTemplates },
    { id: 'staff', label: text.staff, area: 'tasks', description: text.staffDescription, visible: !!permissions.canUseStaff },
    { id: 'nicks', label: text.nicks, area: 'tasks', description: text.nicksDescription, visible: !!permissions.canUseNicks },
    { id: 'commands', label: text.commands, area: 'files', description: text.commandsDescription, visible: permissions.canCreateTemplates || permissions.canEditRecipes },
    {
      id: 'recipe',
      label: text.drafts,
      area: 'recipes',
      description: text.draftsDescription,
      visible: permissions.canCreateTemplates || permissions.canEditRecipes
    },
    {
      id: 'auctions',
      label: text.auctions,
      area: 'auctions',
      description: text.auctionsDescription,
      visible: permissions.canEditRecipes
    },
    {
      id: 'tasks',
      label: text.tasks,
      area: 'tasks',
      description: text.tasksDescription,
      visible: permissions.canManageTasks
    },
    {
      id: 'cloud',
      label: text.cloud,
      area: 'files',
      description: text.cloudDescription,
      visible: permissions.canManageCloudFiles
    },
    {
      id: 'technical',
      label: text.technical,
      area: 'diagnostics',
      description: text.technicalDescription,
      visible: permissions.canUseTechnicalPanel
    }
  ];

  return candidates
    .filter((item) => permissions.allowedTabs ? permissions.allowedTabs.includes(item.id) : item.visible)
    .map(({ visible: _visible, ...item }) => item);
}

/** Only hide the duplicate entry; keep the authorized tab and its permission token.
 * Standalone read-only and draft-only roles must retain their route. */
export function hasIntegratedDraftDuplicate(tabs:readonly {id:string}[],canCreateTemplates:boolean):boolean {
  return canCreateTemplates&&tabs.some(t=>t.id==='editor')&&tabs.some(t=>t.id==='recipe');
}
/** One visible crafting entry, with the original accessible route as its ID. */
export function visibleWorkspaceNavigation(tabs:WorkspaceNavigationItem[],language:UiLanguage):WorkspaceNavigationItem[]{
  const editor=tabs.some(t=>t.id==='editor'),draft=tabs.some(t=>t.id==='recipe');
  const text=labels[language];
  return tabs.filter(t=>!(editor&&t.id==='recipe')).map(t=>t.id==='recipe'?{...t,label:text.recipes}:t.id==='editor'&&draft?{...t,description:language==='ru'?'Редактор, NEI и черновики':'Editor, NEI and drafts'}:t);
}
export function displayedWorkspaceTab(tabs:readonly {id:string}[],active:WorkspaceTab):WorkspaceTab{
  return active==='recipe'&&tabs.some(t=>t.id==='editor')?'editor':active;
}
export function readLegacyDraftRoute(search:string):boolean {
  const value=new URLSearchParams(search).get('workspace');return value==='recipe'||value==='drafts';
}
