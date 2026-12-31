import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import App from './pages/App';
import { buildBootstrapCacheScope, writeCachedItemPanelCatalog, writeCachedNeiFavorites } from './services/bootstrapCache';
import { AuthUser } from './types';

const adminUser: AuthUser = {
  id: 1,
  email: 'root.user76@gmail.com',
  name: 'Root',
  avatar_url: null,
  role: 'admin',
  is_root_admin: true
};

const moderatorUser: AuthUser = {
  id: 2,
  email: 'moderator@example.com',
  name: 'Moderator',
  avatar_url: null,
  role: 'moderator',
  is_root_admin: false
};

const defaultUser: AuthUser = {
  id: 3,
  email: 'viewer@example.com',
  name: 'Viewer',
  avatar_url: null,
  role: 'default',
  is_root_admin: false
};

function selectDesktopWorkspace(id:string) {
  if(id==='recipe'&&!screen.queryByTestId('workspace-tab-recipe')){
    fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));
    const input=screen.getByRole('textbox',{name:'Найти раздел или настройку'});fireEvent.change(input,{target:{value:'черновики'}});fireEvent.keyDown(input,{key:'Enter'});return;
  }
  const button=screen.getByTestId('workspace-tab-'+id);
  const group=button.closest('.workspace-nav-group');
  const menu=button.closest('.workspace-nav-popover');
  if(menu?.hasAttribute('hidden')){
    const trigger=group?.querySelector<HTMLButtonElement>('.workspace-group-trigger');
    if(!trigger)throw new Error('Workspace group trigger missing');
    fireEvent.click(trigger);
  }
  fireEvent.click(button);
}

let mockRecipeDraftTemplates: any[] = [];
let mockRecipeDraftListStatus=200;
let mockDraftExportRemovals=0;
let mockDraftExportFailure=false;
let mockServerRecipesEnabled=false;
let mockServerRecipeSupported=true;
let mockServerAlsoCloud=false;
let mockRectangularRecipe: {rows:number;cols:number;type?:string}|null = null;
const serverEnderSummary={id:'ender-server-id',run_id:'run-ender',source:'minecraft:crafting',type:'crafting',layout:'shaped',detailsAvailable:true,has_detail:true,result:{delegate:'minecraft:ender_chest',count:1,damage:0}};
const serverPlanksSummary={...serverEnderSummary,id:'planks-server-id',result:{delegate:'minecraft:planks',count:1,damage:0}};
const serverEnderRecipe={recipe_uid:'new-recipe',recipe_type:'ct_shaped',binding_mode:'strict',name:null,output:{raw:'<minecraft:ender_chest>'},output_amount:1,output_resolution:null,grid_w:3,grid_h:3,matrix:Array.from({length:3},(_,r)=>Array.from({length:3},(_,c)=>({raw:r===1&&c===1?'<minecraft:ender_eye>':'<minecraft:obsidian:*>',resolution:null}))),source:{kind:'server_snapshot',path:null},remove_template:null};
let mockSavePresets: any = { revision: 0, presets: [], defaultId: null };
let mockRecipeTasks: any[] = [];
let mockRecipeTaskBoardMode = 'free';
let mockRecipeTaskCounter = 1;
let mockNeiFavorites: any;
let mockAuctionPlannerState: any;

function projectSettings() {
  return {
    scripts_dir: 'scripts',
    mods_dir: '',
    assets_dir: '',
    recipe_db_path: '',
    extra_icon_sources: [],
    extra_recipe_sources: [],
    verbose_debug_logging: false,
    project_config_path: '/workspace/CubixRecipes/cubixrecipes.config.json',
    ui_preferences: {
      display_mode: 'text',
      animations_enabled: true,
      density_mode: 'normal',
      editor_mode: 'edit',
      theme_mode: 'dark',
      ui_scale: 1.15,
      language: 'ru',
      active_view_tab: 'editor',
      reset_layout_version: 4,
      workspace_layout: { columns: 3, compact_header: true, extreme_grid_gap: 8 },
      panel_layout: []
    }
  };
}

function itemCaseAliasReport(extraManualAliases: Record<string, string> = {}, extraLogAliases: Record<string, string> = {}) {
  const autoItemAliases = { 'examplemod:item': 'ExampleMod:Item' };
  const logItemAliases = { ...extraLogAliases };
  const manualItemAliases = { ...extraManualAliases };
  const itemAliases = { ...autoItemAliases, ...logItemAliases, ...manualItemAliases };
  const hasLogAliases = Object.keys(logItemAliases).length > 0;
  return {
    generatedAt: '2026-06-19T00:00:00+00:00',
    sourceLabel: 'Облако',
    aliasesPath: '.cubixrecipes_admin/item_case_aliases/item_case_aliases.json',
    reportPath: '.cubixrecipes_admin/item_case_aliases/item_case_aliases_report.json',
    manualAliasesPath: '.cubixrecipes_admin/item_case_aliases/manual_item_case_aliases.json',
    fmlLogAliasesPath: '.cubixrecipes_admin/item_case_aliases/fml_log_item_case_aliases.json',
    summary: {
      generatedAt: '2026-06-19T00:00:00+00:00',
      scriptsDir: 'Облако',
      sourceLabel: 'Облако',
      itempanelCsv: 'itempanel.csv',
      scriptFiles: 1,
      scriptItemRefs: 1,
      uniqueItemKeys: 1,
      mixedCaseItemAliases: 1,
      itempanelKeys: 3,
      matchedItemKeys: 1,
      missingItemKeys: 0,
      logItemAliases: Object.keys(logItemAliases).length,
      manualItemAliases: Object.keys(manualItemAliases).length,
      itemConflicts: 0,
      scriptEntityRefs: 0,
      uniqueEntityKeys: 0,
      entityConflicts: 0
    },
    itemAliases,
    autoItemAliases,
    logItemAliases,
    manualItemAliases,
    fmlLogSummary: hasLogAliases ? {
      updatedAt: '2026-06-19T00:00:00+00:00',
      sourceFilename: 'fml-client-latest.log',
      totalMatches: 2,
      itemMatches: 1,
      blockMatches: 1,
      aliases: Object.keys(logItemAliases).length,
      conflicts: []
    } : null,
    entityAliases: {},
    itemConflicts: [],
    entityConflicts: [],
    matchedItems: [{
      lower_key: 'examplemod:item',
      original: 'ExampleMod:Item',
      modid: 'examplemod',
      metas: ['0-or-none'],
      files: ['test.zs']
    }],
    missingItems: [],
    missingByMod: []
  };
}

function findLocalDraftPayload() {
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith('cubixrecipes:local-draft:v1:')) {
      return JSON.parse(window.localStorage.getItem(key) ?? '{}');
    }
  }
  return null;
}

function enableHotkeyDebug() {
  fireEvent.click(screen.getByRole('button', { name: 'Настройки' }));
  const dialog = screen.getByRole('dialog', { name: 'Настройки' });
  fireEvent.click(within(dialog).getByRole('button',{name:/Отладка Журнал/}));
  fireEvent.click(screen.getByLabelText('hotkey-debug-enabled'));
  selectDesktopWorkspace('editor');
}

function craftOutputRaw(): string | null {
  return screen.getByLabelText('craft-output-slot').getAttribute('data-item-raw');
}

function todayInputValue(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function relativeInputValue(daysFromToday: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  return todayInputValue(date);
}

function openRecipeActions() {
  fireEvent.click(screen.getByText('Действия'));
}

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  window.localStorage.clear();
  mockRecipeDraftTemplates = [];
  mockRecipeDraftListStatus=200;
  mockDraftExportRemovals=0;
  mockDraftExportFailure=false;
  mockServerRecipesEnabled=false;mockServerRecipeSupported=true;mockServerAlsoCloud=false;mockRectangularRecipe=null;
  mockSavePresets = { revision: 0, presets: [], defaultId: null };
  mockRecipeTasks = [];
  mockRecipeTaskBoardMode = 'free';
  mockRecipeTaskCounter = 1;
  mockNeiFavorites = {
    activeTabId: 'default',
    favoriteHotkey: 'A',
    hiddenPatterns: [],
    tabs: [{ id: 'default', name: 'Основное', items: [] }]
  };
  mockAuctionPlannerState = {
    dayFolders: [],
    selectedDayFolderId: '',
    selectedAuctionId: '',
    workflowMode: 'install',
    uiMode: 'normal',
    commandStage: 'create'
  };
  class MockImage {
    onload: null | (() => void) = null;
    set src(_value: string) {
      setTimeout(() => this.onload?.(), 0);
    }
  }
  vi.stubGlobal('Image', MockImage);
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:recipe') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn(() => undefined) });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('/api/admin/mod-replacement/scan?')) {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, items: [] }) }) as Promise<Response>;
    }
    if (url === '/api/item-prices') {
      return Promise.resolve({
        ok: true, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ revision: 1, updated_at: '2026-12-23T00:00:00Z', prices: [
          { registryName: 'examplemod:item', modId: 'examplemod', meta: 0, flags: ['META'], price: 0.0025 }
        ] })
      }) as Promise<Response>;
    }
    if (url === '/api/manual-item-prices') {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ revision: 0, updated_at: null, prices: [], changes: [] }) }) as Promise<Response>;
    }
    if (url === '/api/item-prices/derived') {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ server_id: 'hitech', revision: 1, manual_revision: 0, recipe_revision: 'test', limited: false, prices: [
          { raw: '<minecraft:stick>', price: 0.1, incomplete: true, unpriced_options: false, recipe_id: 'test', recipe_count: 1 },
          { raw: '<examplemod:item>', price: 0.123, incomplete: false, unpriced_options: false, recipe_id: 'test', recipe_count: 1 }
        ] }) }) as Promise<Response>;
    }
    if (url === '/api/admin/manual-item-prices' && init?.method === 'POST') {
      const proposed = JSON.parse(String(init.body));
      const rule = { registryName: proposed.registryName, modId: proposed.registryName.split(':')[0], meta: proposed.meta, nbt: proposed.nbt, flags: proposed.flags, price: proposed.price };
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ revision: 1, updated_at: '2026-12-23T00:00:00Z', prices: [rule], changes: [{ id: 'test-price', rule, basePrice: null, baseRevision: 1, createdAt: '2026-12-23T00:00:00Z', updatedAt: '2026-12-23T00:00:00Z' }] }) }) as Promise<Response>;
    }
    if (url === '/api/itempanel/catalog') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          entries: [
            ...(mockServerRecipesEnabled?[{key:'minecraft:ender_chest',legacy_id:130,meta:0,has_nbt:false,display_ru:'Эндер-сундук',display_en:'Ender chest',raw:'<minecraft:ender_chest>',nbt_raw:null,has_icon:false,sources:['csv']}]:[]),
            { key: 'minecraft:planks', legacy_id: 5, meta: 0, has_nbt: false, display_ru: 'Р”СѓР±РѕРІС‹Рµ РґРѕСЃРєРё', display_en: 'Oak Planks', raw: '<minecraft:planks>', nbt_raw: null, has_icon: true, sources: ['csv', 'icon'] },
            { key: 'minecraft:stick', legacy_id: 280, meta: 0, has_nbt: false, display_ru: 'РџР°Р»РєР°', display_en: 'Stick', raw: '<minecraft:stick>', nbt_raw: null, has_icon: true, sources: ['csv', 'icon'] },
            { key: 'examplemod:item', legacy_id: 9000, meta: 0, has_nbt: false, display_ru: 'First icon', display_en: 'First icon', raw: '<examplemod:item>', nbt_raw: null, has_icon: false, sources: ['csv'] },
            { key: 'examplemod:metaonly', legacy_id: 9002, meta: 1, has_nbt: true, display_ru: 'Meta only item', display_en: 'Meta only item', raw: '<examplemod:metaonly:1>', nbt_raw: null, has_icon: false, sources: ['csv'] },
            { key: 'examplemod:charged', legacy_id: 9001, meta: 1, has_nbt: true, display_ru: 'Charged item', display_en: 'Charged item', raw: '<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})', nbt_raw: '{charge: 3.6E7, ea_module_admin: 1}', has_icon: false, sources: ['csv', 'nbt'] }
          ],
          summary: { entries: 5, csv_entries: 4, snbt_rows: 3, nbt_entries: 1, merged_csv_exists: true }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/itempanel/atlas') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          image_url: '/api/itempanel/atlas.png',
          tile_size: 32,
          columns: 1,
          rows: 2,
          entries: {
            '<minecraft:planks>': { x: 0, y: 0, w: 32, h: 32, display_name: 'Р”СѓР±РѕРІС‹Рµ РґРѕСЃРєРё', item_key: 'minecraft:planks', meta: 0 },
            '<minecraft:stick>': { x: 0, y: 32, w: 32, h: 32, display_name: 'РџР°Р»РєР°', item_key: 'minecraft:stick', meta: 0 }
          }
        })
      }) as Promise<Response>;
    }
    if (url === '/itempanel.csv') {
      const csv = [
        'key,id,meta,has_nbt,display_ru,display_en',
        'minecraft:planks,5,0,false,Дубовые доски,Oak Planks',
        'minecraft:stick,280,0,false,Палка,Stick',
        'examplemod:item,9000,0,false,First icon,First icon'
      ].join('\n');
      return Promise.resolve({ ok: true, arrayBuffer: async () => new TextEncoder().encode(csv).buffer }) as Promise<Response>;
    }
    if (url === '/itempanel-atlas.json') {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          image_url: '/itempanel-atlas.png',
          tile_size: 32,
          columns: 1,
          rows: 2,
          entries: {
            '<minecraft:planks>': { x: 0, y: 0, w: 32, h: 32, display_name: 'Дубовые доски', item_key: 'minecraft:planks', meta: 0 },
            '<minecraft:stick>': { x: 0, y: 32, w: 32, h: 32, display_name: 'Палка', item_key: 'minecraft:stick', meta: 0 }
          }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/mod-icons/atlas') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          manifest: {
            updatedAt: '2026-05-26T00:00:00+00:00',
            maxAtlasSize: 4096,
            fallbackAtlasUrl: '/api/itempanel/atlas.png',
            archives: [{ name: 'examplemod_x32.zip', size: 1024, modifiedAt: '2026-05-26T00:00:00+00:00' }],
            atlases: [{
              modid: 'examplemod',
              size: 32,
              page: 1,
              image_url: '/api/mod-icons/atlases/mod-icons-examplemod-x32-1.png',
              file: 'mod-icons-examplemod-x32-1.png',
              columns: 1,
              rows: 1,
              tileSize: 32,
              entries: { 'examplemod/First icon': { key: 'examplemod/First icon', modid: 'examplemod', iconName: 'First icon', size: 32, page: 1, atlasFile: 'mod-icons-examplemod-x32-1.png', image_url: '/api/mod-icons/atlases/mod-icons-examplemod-x32-1.png', x: 0, y: 0, w: 32, h: 32 } }
            }],
            entries: {
              x32: { 'examplemod/First icon': { key: 'examplemod/First icon', modid: 'examplemod', iconName: 'First icon', size: 32, page: 1, atlasFile: 'mod-icons-examplemod-x32-1.png', image_url: '/api/mod-icons/atlases/mod-icons-examplemod-x32-1.png', x: 0, y: 0, w: 32, h: 32 } },
              x256: {}
            },
            duplicates: [],
            rejected: [],
            totalMods: 1,
            totalIcons: 1
          }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/debug/log') {
      return Promise.resolve({ ok: true, json: async () => ({ ok: true }) }) as Promise<Response>;
    }
    if (url === '/api/settings/project' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => projectSettings() }) as Promise<Response>;
    }
    if (url === '/api/settings/project' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ...projectSettings(), ...body }) }) as Promise<Response>;
    }
    if (url === '/api/settings/project/ui' && init?.method === 'PUT') {
      const ui = JSON.parse(String(init.body));
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ...projectSettings(), ui_preferences: ui }) }) as Promise<Response>;
    }
    if (url === '/api/admin/users' || url === '/api/admin/tasks/assignees') {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ users: [adminUser, moderatorUser, defaultUser] }) }) as Promise<Response>;
    }
    if (url === '/api/admin/auction-planner' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ schemaVersion: 1, savedAt: 0, state: mockAuctionPlannerState }) }) as Promise<Response>;
    }
    if (url === '/api/admin/auction-planner' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      mockAuctionPlannerState = body.state ?? mockAuctionPlannerState;
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, schemaVersion: 1, savedAt: 1770000000000, state: mockAuctionPlannerState }) }) as Promise<Response>;
    }
    if (url === '/api/admin/tasks' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ boardMode: mockRecipeTaskBoardMode, tasks: mockRecipeTasks })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/tasks' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}'));
      const task = {
        id: `task-${mockRecipeTaskCounter++}`,
        itemRaw: body.itemRaw,
        itemTitle: body.itemTitle,
        title: body.title,
        description: body.description,
        status: body.status,
        priority: body.priority,
        estimatedDays: body.estimatedDays,
        deadlineDate: body.deadlineDate,
        assigneeEmail: body.assigneeEmail,
        helperEmails: body.helperEmails ?? [],
        emoji: body.emoji ?? '',
        parentId: body.parentId ?? '',
        checklistGroups: body.checklistGroups ?? [],
        createdByEmail: adminUser.email,
        createdAt: 1770000000000,
        updatedAt: 1770000000000,
        submittedByEmail: '',
        submittedAt: 0,
        reviewedByEmail: '',
        approvedAt: 0,
        sortOrder: mockRecipeTaskCounter * 1000
      };
      mockRecipeTasks = [task, ...mockRecipeTasks];
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, task }) }) as Promise<Response>;
    }
    if (url === '/api/admin/tasks/order' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      const updates = new Map((body.tasks ?? []).map((item: any) => [item.id, item]));
      mockRecipeTasks = mockRecipeTasks.map((task) => {
        const update = updates.get(task.id) as any;
        return update ? { ...task, status: update.status, sortOrder: update.sortOrder } : task;
      });
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, tasks: mockRecipeTasks }) }) as Promise<Response>;
    }
    if (url === '/api/admin/tasks/board' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      mockRecipeTaskBoardMode = body.boardMode ?? 'free';
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, boardMode: mockRecipeTaskBoardMode, tasks: mockRecipeTasks }) }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/tasks/') && init?.method === 'PATCH') {
      const taskId = decodeURIComponent(url.split('/').pop() ?? '');
      const body = JSON.parse(String(init.body ?? '{}'));
      let updatedTask: any = null;
      mockRecipeTasks = mockRecipeTasks.map((task) => {
        if (task.id !== taskId) return task;
        updatedTask = { ...task, ...body, updatedAt: 1770000001000 };
        return updatedTask;
      });
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, task: updatedTask }) }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/tasks/') && init?.method === 'DELETE') {
      const taskId = decodeURIComponent(url.split('/').pop() ?? '');
      mockRecipeTasks = mockRecipeTasks.filter((task) => task.id !== taskId);
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true }) }) as Promise<Response>;
    }
    if (url === '/api/nei/favorites' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => mockNeiFavorites }) as Promise<Response>;
    }
    if (url === '/api/nei/favorites' && init?.method === 'PUT') {
      mockNeiFavorites = JSON.parse(String(init.body ?? '{}'));
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, ...mockNeiFavorites }) }) as Promise<Response>;
    }
    if (url === '/api/admin/admission-policy' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({
        ok: true, headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ mode:'manual', google:{configured:false,valid:false,checked_at:null,expires_at:null,allowed_count:null,ignored_count:null,status:'unconfigured'}, manual:{whitelist_enabled:false,whitelist_count:0} })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/access' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ whitelist_enabled: false, whitelist_emails: [] })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/access' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body ?? '{}'));
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, whitelist_enabled: Boolean(body.whitelist_enabled), whitelist_emails: body.whitelist_emails ?? [] })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/users/2/role' && init?.method === 'PATCH') {
      return Promise.resolve({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ ok: true, user: { ...moderatorUser, role: 'admin' } }) }) as Promise<Response>;
    }
    if (url === '/api/admin/mod-icons') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          archives: [{ name: 'examplemod_x32.zip', size: 1024, modifiedAt: '2026-05-26T00:00:00+00:00' }],
          manifest: {
            updatedAt: '2026-05-26T00:00:00+00:00',
            maxAtlasSize: 4096,
            fallbackAtlasUrl: '/api/itempanel/atlas.png',
            archives: [{ name: 'examplemod_x32.zip', size: 1024, modifiedAt: '2026-05-26T00:00:00+00:00' }],
            atlases: [{
              modid: 'examplemod',
              size: 32,
              page: 1,
              image_url: '/api/admin/mod-icons/atlases/mod-icons-examplemod-x32-1.png',
              file: 'mod-icons-examplemod-x32-1.png',
              columns: 1,
              rows: 1,
              tileSize: 32,
              entries: { 'examplemod/First icon': { key: 'examplemod/First icon', modid: 'examplemod', iconName: 'First icon', size: 32, page: 1, atlasFile: 'mod-icons-examplemod-x32-1.png', image_url: '/api/admin/mod-icons/atlases/mod-icons-examplemod-x32-1.png', x: 0, y: 0, w: 32, h: 32 } }
            }],
            entries: {
              x32: { 'examplemod/First icon': { key: 'examplemod/First icon', modid: 'examplemod', iconName: 'First icon', size: 32, page: 1, atlasFile: 'mod-icons-examplemod-x32-1.png', image_url: '/api/admin/mod-icons/atlases/mod-icons-examplemod-x32-1.png', x: 0, y: 0, w: 32, h: 32 } },
              x256: {}
            },
            duplicates: [],
            rejected: [],
            totalMods: 1,
            totalIcons: 1
          },
          rules: { acceptedArchive: '.zip', acceptedFiles: ['modid_x32.zip', 'modid_x256.zip', 'PNG files inside modid_x32/ or modid_x256/'], maxAtlasSize: 4096 }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/mod-icons/generate' && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          manifest: {
            updatedAt: '2026-05-26T00:00:00+00:00',
            maxAtlasSize: 4096,
            fallbackAtlasUrl: '/api/itempanel/atlas.png',
            archives: [{ name: 'examplemod_x32.zip', size: 1024, modifiedAt: '2026-05-26T00:00:00+00:00' }],
            atlases: [],
            entries: { x32: {}, x256: {} },
            duplicates: [],
            rejected: [],
            totalMods: 1,
            totalIcons: 0
          }
        })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/mod-icons/archive/clean') && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          cleanup: { name: 'examplemod_x32.zip', size: 900, kept: 1, removed: 2, removedEntries: ['othermod_x32/Other icon.png', 'notes.txt'] },
          status: {
            archives: [{ name: 'examplemod_x32.zip', size: 900, modifiedAt: '2026-05-26T00:00:00+00:00' }],
            manifest: null,
            rules: { acceptedArchive: '.zip', acceptedFiles: ['modid_x32.zip', 'modid_x256.zip'], maxAtlasSize: 4096 }
          }
        })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/mod-icons/archive') && init?.method === 'DELETE') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          archive: { name: 'examplemod_x32.zip', size: 1024, deleted: true },
          status: {
            archives: [],
            manifest: null,
            rules: { acceptedArchive: '.zip', acceptedFiles: ['modid_x32.zip', 'modid_x256.zip'], maxAtlasSize: 4096 }
          }
        })
      }) as Promise<Response>;
    }
    if ((url === '/api/item-case-aliases' || url === '/api/admin/item-case-aliases') && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, report: itemCaseAliasReport() })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/item-case-aliases/generate' && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, report: itemCaseAliasReport() })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/item-case-aliases/manual' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}'));
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, report: itemCaseAliasReport({ [String(body.lower_key).toLowerCase()]: String(body.original) }) })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/item-case-aliases/fml-log') && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, report: itemCaseAliasReport({}, { 'magicalcrops:ghastcrop': 'magicalcrops:GhastCrop' }) })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/itempanel/csv') && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          path: 'itempanel.csv',
          scan: { rows: 3, matched: 2 },
          atlas: {
            image_url: '/itempanel-atlas.png',
            tile_size: 32,
            columns: 1,
            rows: 2,
            entries: {
              '<minecraft:planks>': { x: 0, y: 0, w: 32, h: 32, display_name: 'Дубовые доски', item_key: 'minecraft:planks', meta: 0 }
            }
          }
        })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/itempanel/json') && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          path: 'itempanel.json',
          summary: { entries: 3, csv_entries: 3, snbt_rows: 3, uploaded_snbt_rows: 3, nbt_entries: 0 }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/itempanel/merge' && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          path: 'itempanel_merged.csv',
          summary: {
            merged_rows: 3,
            merged_nbt_rows: 1,
            merged_csv_written: true,
            catalog: { entries: 4, csv_entries: 3, snbt_rows: 3, nbt_entries: 1, merged_csv_exists: true }
          }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/zs-cloud/files' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ files: [{ path: 'scripts/test.zs', name: 'test.zs', size: 88, modifiedAt: '2026-05-26T00:00:00+00:00', recipeCount: 1 }] })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/admin/zs-cloud/files/download')) {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-disposition': "attachment; filename*=UTF-8''test.zs" }),
        blob: async () => new Blob(['recipes.addShaped(<minecraft:apple>, []);'])
      }) as Promise<Response>;
    }
    if (url === '/api/admin/zs-cloud/files/upload' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}'));
      if (body.filename === 'conflict.zs' && body.mode === 'fail') {
        return Promise.resolve({
          ok: false,
          status: 409,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ detail: 'File already exists: conflict.zs' })
        }) as Promise<Response>;
      }
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          path: `scripts/${body.filename}`,
          files: [{ path: `scripts/${body.filename}`, name: body.filename, size: String(body.text ?? '').length, modifiedAt: '2026-05-26T00:00:00+00:00', recipeCount: 1 }]
        })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/zs-cloud/files/rename' && init?.method === 'PATCH') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, files: [{ path: 'scripts/renamed.zs', name: 'renamed.zs', size: 88, modifiedAt: '2026-05-26T00:00:00+00:00', recipeCount: 1 }] })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/zs-cloud/files' && init?.method === 'DELETE') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, files: [] })
      }) as Promise<Response>;
    }
    if (url === '/api/admin/zs-cloud/backups') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ backups: [{ id: 'abc123abc123abcd', name: 'test.zs', originalPath: 'scripts/test.zs', size: 88, updatedAt: '2026-05-26T00:00:00+00:00' }] })
      }) as Promise<Response>;
    }
    if (url === '/api/parse') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      const text = String(body.text ?? '');
      const outputRaw = text.match(/add(?:Shaped|Shapeless)\(\s*(<[^>]+>)/)?.[1] ?? '<minecraft:torch>';
      const outputName = outputRaw === '<minecraft:stick>' ? 'Палка' : outputRaw === '<minecraft:planks>' ? 'Дубовые доски' : 'Факел';
      const outputIcon = outputRaw === '<minecraft:stick>' ? '/api/icons/stick' : outputRaw === '<minecraft:planks>' ? '/api/icons/planks' : '/api/icons/torch';
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () => '',
        json: async () => ({
          kind: 'recipe',
          recipe: {
            recipe_uid: outputRaw === '<minecraft:stick>' ? 'recipe-stick-draft' : 'recipe-1',
            recipe_type: text.includes('addShapeless') ? 'ct_shapeless' : 'ct_shaped',
            binding_mode: 'soft',
            name: null,
            output: { raw: outputRaw },
            output_resolution: { display_name: outputName, icon_url: outputIcon },
            grid_w: 2,
            grid_h: 2,
            source: { kind: 'zs_file', path: 'scripts/test.zs' },
            matrix: [
              [{ raw: '<minecraft:planks>', resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks', animated: false } }, { raw: null }],
              [{ raw: null }, { raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } }]
            ]
          }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/items/resolve' && init?.method === 'POST') {
      return Promise.resolve({ ok: true, json: async () => ({ icon_url: '/api/icons/item', animated: false }) }) as Promise<Response>;
    }
    if (url === '/api/items/custom' && (!init?.method || init.method === 'GET')) {
      return Promise.resolve({ ok: true, json: async () => ({ items: [] }) }) as Promise<Response>;
    }
    if (url === '/api/items/custom' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      return Promise.resolve({ ok: true, json: async () => ({ ok: true, item: { id: 10, created_by_email: adminUser.email, owner_email: adminUser.email, created_at: null, updated_at: null, ...body } }) }) as Promise<Response>;
    }
    if ((url === '/api/recipe-drafts/templates'||url === '/api/recipe-drafts/templates?include_archived=true') && (!init?.method || init.method === 'GET')) {
      if (mockRecipeDraftListStatus !== 200) return Promise.resolve({
        ok:false, status:mockRecipeDraftListStatus, headers:new Headers({'content-type':'application/json'}),
        json:async()=>({detail:mockRecipeDraftListStatus===401?'Authentication required':'Unavailable'})
      }) as Promise<Response>;
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ templates: url.includes('include_archived=true')?mockRecipeDraftTemplates:mockRecipeDraftTemplates.filter(d=>!d.archivedAt) })
      }) as Promise<Response>;
    }
    if (url === '/api/recipe-drafts/templates/organization' && init?.method === 'PATCH') {
      const {drafts,operation,folder}=JSON.parse(String(init.body));
      const ids=new Set(drafts.map((d:any)=>d.id));
      const matches=mockRecipeDraftTemplates.filter(d=>ids.has(d.id));
      if(matches.length!==drafts.length||matches.some(d=>!drafts.some((ref:any)=>ref.id===d.id&&ref.expected_updated_at===d.updatedAt)))return Promise.resolve({ok:false,status:409,headers:new Headers({'content-type':'application/json'}),json:async()=>({detail:'Conflict'})}) as Promise<Response>;
      mockRecipeDraftTemplates=mockRecipeDraftTemplates.map(d=>ids.has(d.id)?{...d,updatedAt:d.updatedAt+1,...(operation==='move'?{folder}:operation==='archive'?{archivedAt:Date.now()}:{archivedAt:null})}:d);
      return Promise.resolve({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({templates:mockRecipeDraftTemplates.filter(d=>ids.has(d.id))})}) as Promise<Response>;
    }
    if (url === '/api/recipe-drafts/templates/export' && init?.method === 'POST') {
      const body=JSON.parse(String(init.body));
      const requested=body.drafts.map((ref:any)=>mockRecipeDraftTemplates.find(t=>t.id===ref.id && t.updatedAt===ref.expected_updated_at));
      if (mockDraftExportFailure || requested.some((t:any)=>!t||t.archivedAt)) return Promise.resolve({
        ok:false,status:409,headers:new Headers({'content-type':'application/json'}),json:async()=>({detail:'Список альтернатив устарел'})
      }) as Promise<Response>;
      const prefix=mockDraftExportRemovals ? 'recipes.removeShaped(<minecraft:planks>, [[<minecraft:stone>]]);\n\n' : '';
      return Promise.resolve({ok:true,headers:new Headers({'content-type':'application/json'}),
        json:async()=>({filename:'CubixRecipes_drafts.zs',sourceText:prefix+requested.map((d:any)=>d.sourceText).join('\n\n')+'\n',count:requested.length,removal_count:mockDraftExportRemovals,published:false})
      }) as Promise<Response>;
    }
    if (url.endsWith('/alternatives') && (!init?.method || init.method==='GET')) {
      const draft=mockRecipeDraftTemplates.find(t=>t.id===decodeURIComponent(url.split('/').slice(-2)[0]??''));
      return Promise.resolve({ok:!!draft,status:draft?200:404,headers:new Headers({'content-type':'application/json'}),
        json:async()=>({draft_id:draft?.id,updated_at:draft?.updatedAt,output_raw:draft?.outputRaw,rows:[],excluded_ids:[],stale_ids:[],coverage:'partial',notes:[],sources:[],complete:false,legacy_removal:false,can_edit:true})
      }) as Promise<Response>;
    }
    if (url === '/api/recipe-drafts/templates' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}'));
      const template = {
        id: `server-draft-${mockRecipeDraftTemplates.length + 1}`,
        outputRaw: body.outputRaw,
        recipe: body.recipe,
        sourceText: body.sourceText,
        origin:'manual',
        createdByEmail: adminUser.email,
        createdAt: 1770000000000 + mockRecipeDraftTemplates.length,
        updatedAt: 1770000000000 + mockRecipeDraftTemplates.length,
        name: body.name
      };
      mockRecipeDraftTemplates = [template, ...mockRecipeDraftTemplates];
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true, template })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/recipe-drafts/templates/') && init?.method === 'DELETE') {
      const draftId = decodeURIComponent(url.split('/').pop() ?? '');
      mockRecipeDraftTemplates = mockRecipeDraftTemplates.filter((template) => template.id !== draftId);
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ ok: true })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/recipes/browse?')) {
      const params = new URLSearchParams(url.split('?')[1]);
      return Promise.resolve({ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>({items:[],station:params.get('station')??'all',q:params.get('q')??'',mod_id:params.get('mod_id')??'',page:Number(params.get('page')??1),page_size:30,total:0,pages:1})}) as Promise<Response>;
    }
    if (url === '/api/recipes/search-batch' && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ matches: { '<minecraft:planks>': 1, '<minecraft:stick>': 0, '<examplemod:metaonly:1>': 0, '<examplemod:charged>': 1, '<examplemod:charged:1>': 1, '<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})': 1 }, ...(mockServerRecipesEnabled?{server_matches:{'<minecraft:ender_chest>':1,...(mockServerAlsoCloud?{'<minecraft:planks>':1}:{})}}:{}) })
      }) as Promise<Response>;
    }
    if (url === '/api/recipes/search' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      const match = body.output_item_raw === '<minecraft:planks>'
        ? {
          recipe_uid: 'recipe-planks',
          recipe_type: 'ct_shaped',
          name: null,
          output: { raw: '<minecraft:planks>' },
          output_resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks' },
          grid_w: mockRectangularRecipe?.cols ?? 1,
          grid_h: mockRectangularRecipe?.rows ?? 1,
          ...(mockRectangularRecipe?{binding_mode:'strict',recipe_type:mockRectangularRecipe.type??'ct_shaped'}:{}),
          source: { kind: 'zs_file', path: 'scripts/planks.zs' },
          matrix: Array.from({length:mockRectangularRecipe?.rows??1},()=>Array.from({length:mockRectangularRecipe?.cols??1},()=>({ raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } })))
        }
        : null;
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ matches: match ? [match] : [], ...(mockServerRecipesEnabled&&(body.output_item_raw==='<minecraft:ender_chest>'||(mockServerAlsoCloud&&body.output_item_raw==='<minecraft:planks>'))?{server_matches:[body.output_item_raw==='<minecraft:planks>'?serverPlanksSummary:serverEnderSummary],server_total:1}:{}) })
      }) as Promise<Response>;
    }
    if (url.startsWith('/api/server-recipes/editor-preview?')&&mockServerRecipesEnabled) {
      const id=new URLSearchParams(url.split('?')[1]).get('id')||'ender-server-id';
      return Promise.resolve({ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>({supported:mockServerRecipeSupported,reason:mockServerRecipeSupported?null:'Состав не поддерживается без потерь',reason_code:mockServerRecipeSupported?null:'unsupported',server_id:'hitech',run_id:'run-ender',id,recipe:mockServerRecipeSupported?(id==='planks-server-id'?{...serverEnderRecipe,output:{raw:'<minecraft:planks>'}}:mockRectangularRecipe?{...serverEnderRecipe,grid_w:mockRectangularRecipe.cols,grid_h:mockRectangularRecipe.rows,matrix:Array.from({length:mockRectangularRecipe.rows},()=>Array.from({length:mockRectangularRecipe!.cols},()=>({raw:'<minecraft:obsidian:*>',resolution:null})))}:serverEnderRecipe):null})}) as Promise<Response>;
    }
    if (url === '/api/recipes/uses' && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          matches: body.item_raw === '<minecraft:planks>' ? [{
            recipe_uid: 'recipe-uses-1',
            recipe_type: 'ct_shaped',
            name: null,
            output: { raw: '<minecraft:torch>' },
            output_resolution: { display_name: 'Факел', icon_url: '/api/icons/torch' },
            grid_w: 2,
            grid_h: 2,
            source: { kind: 'zs_file', path: 'scripts/test.zs' },
            matrix: [
              [{ raw: '<minecraft:planks>', resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks', animated: false } }, { raw: null }],
              [{ raw: null }, { raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } }]
            ]
          }] : []
        })
      }) as Promise<Response>;
    }
    if (url === '/api/recipe-save-presets') {
      if(init?.method==='PUT') { const value=JSON.parse(String(init.body)); mockSavePresets={...value,revision:value.revision+1}; }
      return Promise.resolve({ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>structuredClone(mockSavePresets)}) as Promise<Response>;
    }
    if (url === '/api/recipes/resource-test') {
      return Promise.resolve({ok:true,headers:new Headers({'content-type':'application/json'}),json:async()=>({recipe_uid:'resource-test',recipe_type:'ct_shaped',binding_mode:'soft',name:null,output:{raw:'<minecraft:torch>'},output_amount:4,output_resolution:null,grid_w:1,grid_h:1,matrix:[[{raw:'<minecraft:coal>',resolution:null}]],source:{kind:'zs_file',path:'minecraft.zs'}})}) as Promise<Response>;
    }
    if (url === '/api/recipes/create') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          recipe_uid: 'created-recipe',
          recipe_type: body.templateType ?? 'ct_shaped',
          binding_mode: body.bindingMode ?? 'soft',
          name: null,
          output: { raw: body.output ?? '<minecraft:stone>' },
          output_resolution: null,
          grid_w: body.grid ?? 3,
          grid_h: body.grid ?? 3,
          matrix: [[{ raw: null, resolution: null }]],
          source: { kind: 'generated', path: null }
        })
      }) as Promise<Response>;
    }
    if (url === '/api/recipes/save-as') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          ok: true,
          new_uid: 'saved-recipe',
          recipe: {
            recipe_uid: 'saved-recipe',
            recipe_type: body.recipe_type ?? 'ct_shaped',
            binding_mode: body.binding_mode ?? 'soft',
            name: body.name ?? null,
            output: { raw: body.output_raw ?? '<minecraft:stone>' },
            output_resolution: null,
            grid_w: body.matrix?.[0]?.length ?? 1,
            grid_h: body.matrix?.length ?? 1,
            matrix: (body.matrix ?? [[null]]).map((row: Array<string | null>) => row.map((raw) => ({ raw, resolution: null }))),
            source: { kind: 'zs_file', path: body.target_path ?? 'recipe.zs' }
          }
        })
      }) as Promise<Response>;
    }
    throw new Error(`Unexpected fetch call: ${url}`);
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('resource catalogue opens the exact recipe after confirmation and respects current server',async()=>{
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent(window,new CustomEvent('cubixrecipes:open-resource-recipe',{detail:{uid:'resource-test',serverId:'mobile'}}));
  expect(vi.mocked(global.fetch).mock.calls.some(([url])=>url==='/api/recipes/resource-test')).toBe(false);
  fireEvent(window,new CustomEvent('cubixrecipes:open-resource-recipe',{detail:{uid:'resource-test',serverId:'hitech'}}));
  await waitFor(()=>expect(craftOutputRaw()).toBe('<minecraft:torch>'));
  fireEvent(window,new Event('cubixrecipes:open-item-prices'));
  expect(await screen.findByLabelText('debug-section-itemPrices')).toBeTruthy();
});

test('renders the cleaned static workspace for admins', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  expect(screen.getByTestId('workspace-tab-editor')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Крафты — быстрый режим' })).toBeFalsy();
  expect(screen.queryByTestId('workspace-tab-cubixcraft')).toBeFalsy();
  expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();
  expect(screen.getByLabelText('draft-item-search')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Техраздел' })).toBeTruthy();
  expect(screen.getByTestId('workspace-tab-cloud')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Иконки модов' })).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Отладка' })).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Предметы' })).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Вид' })).toBeFalsy();
  expect(screen.getByText('Создать рецепт')).toBeTruthy();
  expect(screen.getByText('Файлы рецептов')).toBeTruthy();
  expect(screen.getByText('NEI предметы')).toBeTruthy();
  expect((screen.getByLabelText('recipe-history-back') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByLabelText('recipe-history-forward') as HTMLButtonElement).disabled).toBe(true);

  expect(screen.queryByLabelText('output-raw')).toBeFalsy();

  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/admin/users', expect.anything()));
});

test('Bestiary MCP edit link opens the canonical HiTech book in the real workspace', async () => {
  const id='a'.repeat(32), original=globalThis.fetch;
  const source='import mods.cubixbestiary.Bestiary;\nBestiary.addDimension("linked_world", "Link target");\n';
  window.history.replaceState(null,'','/?workspace=bestiary&server=hitech&draft='+id+'&mode=edit');
  const get=vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    if(String(url)==='/api/bestiary-drafts')return {ok:true,status:200,json:async()=>({drafts:[{id,filename:'cubixbestiary.zs',revision:4}]})} as Response;
    if(String(url)==='/api/bestiary-drafts/'+id){
      expect(init?.credentials).toBe('include');expect(init?.headers).toMatchObject({'X-Server-Id':'hitech'});
      return {ok:true,status:200,json:async()=>({id,filename:'cubixbestiary.zs',revision:4,source})} as Response;
    }
    return original(url,init);
  });
  vi.stubGlobal('fetch',get);
  try{
    render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
    await waitFor(()=>expect((screen.getByLabelText('Имя файла') as HTMLInputElement).value).toBe('cubixbestiary.zs'));
    expect(await screen.findByRole('navigation',{name:'Разделы книги'})).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'📖 Просмотр'}));
    expect(await screen.findByLabelText('Просмотр бестиария')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('navigation',{name:'Разделы предпросмотра'})).getByRole('button',{name:/Миры/}));
    expect(screen.getAllByText('Link target').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button',{name:'✎ Редактировать'}));
    expect(screen.getByRole('navigation',{name:'Разделы книги'})).toBeTruthy();
    expect(get.mock.calls.filter(([url])=>String(url).startsWith('/api/bestiary-drafts/'))).toHaveLength(1);
  }finally{cleanup();window.history.replaceState(null,'','/');window.sessionStorage.clear();}
});

test('Bestiary book uses exact authored NEI names and sprites without modifying the source', async()=>{
  const id='c'.repeat(32),original=globalThis.fetch;
  const source='import mods.cubixbestiary.Bestiary;\nBestiary.addItem(<examplemod:item>, "QA name");\nBestiary.addItem(<minecraft:planks>);\nBestiary.addItem(<minecraft:planks:9>);\n';
  window.history.replaceState(null,'','/?workspace=bestiary&server=hitech&draft='+id);
  const get=vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    if(String(url)==='/api/bestiary-drafts')return {ok:true,status:200,json:async()=>({drafts:[{id,filename:'cubixbestiary.zs',revision:1}]})} as Response;
    if(String(url)==='/api/bestiary-drafts/'+id)return {ok:true,status:200,json:async()=>({id,filename:'cubixbestiary.zs',revision:1,source})} as Response;
    return original(url,init);
  });
  vi.stubGlobal('fetch',get);
  try{
    render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
    const preview=await screen.findByLabelText('Просмотр бестиария');
    fireEvent.click(within(preview).getByRole('button',{name:/Предметы/}));
    await waitFor(()=>expect(within(preview).getAllByText('First icon').length).toBeGreaterThan(0));
    const exact=within(preview).getByRole('button',{name:/<minecraft:planks>/});
    const unsupported=within(preview).getByRole('button',{name:/<minecraft:planks:9>/});
    await waitFor(()=>expect(exact.querySelector('.best-authored-item-icon')).toBeTruthy());
    expect(unsupported.querySelector('.best-authored-item-icon')).toBeNull();
    const recovery=sessionStorage.getItem('cubix:bestiary:v1:'+JSON.stringify(['hitech',adminUser.email]));
    expect(JSON.parse(recovery!).source).toBe(source);
    expect(get.mock.calls.filter(([url,init])=>String(url).startsWith('/api/bestiary-drafts')&&init?.method!=='GET')).toHaveLength(0);
  }finally{cleanup();window.history.replaceState(null,'','/');window.sessionStorage.clear();}
});

test('Bestiary link for another server, malformed draft ID or unavailable permission does not read a draft',async()=>{
  const id='b'.repeat(32);
  try {
    window.history.replaceState(null,'','/?workspace=bestiary&server=mobile&draft='+id+'&mode=edit');
    const reset=vi.fn();
    const wrong=render(<App authUser={adminUser} activeServerId="hitech" onResetServer={reset} />);
    expect(screen.getByText(/Этот черновик находится на другом сервере/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:/Выбрать сервер.*mobile/}));expect(reset).toHaveBeenCalledOnce();
    wrong.unmount();
    window.history.replaceState(null,'','/?workspace=bestiary&server=hitech&draft=..%2Fsecret');
    const malformed=render(<App authUser={adminUser} activeServerId="hitech" />);
    expect(screen.getByText(/Некорректная ссылка/)).toBeTruthy();
    malformed.unmount();
    window.history.replaceState(null,'','/?workspace=bestiary&server=hitech&draft='+id);
    render(<App authUser={defaultUser} activeServerId="hitech" />);
    expect(screen.getByText(/Нет доступа к личным черновикам/)).toBeTruthy();
    expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.some(([url])=>String(url).startsWith('/api/bestiary-drafts/'))).toBe(false);
  }finally{cleanup();window.history.replaceState(null,'','/');window.sessionStorage.clear();}
});

test('Bestiary opens separately from Entities through desktop and phone navigation', async () => {
  const id='d'.repeat(32),original=globalThis.fetch;
  const source='import mods.cubixbestiary.Bestiary;';
  vi.stubGlobal('fetch',vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    if(String(url)==='/api/bestiary-drafts')return {ok:true,status:200,json:async()=>({drafts:[{id,filename:'cubixbestiary.zs',revision:1}]})} as Response;
    if(String(url)==='/api/bestiary-drafts/'+id)return {ok:true,status:200,json:async()=>({id,filename:'cubixbestiary.zs',revision:1,source})} as Response;
    return original(url,init);
  }));
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  selectDesktopWorkspace('bestiary');
  expect(await screen.findByRole('heading', { name: 'Мастерская бестиария' })).toBeTruthy();
  expect(await screen.findByLabelText('Просмотр бестиария')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'✎ Редактировать'}));
  fireEvent.click(screen.getByRole('button', {name:/Статьи.*0/}));
  expect(screen.getByRole('heading', {name:'Создать статью'})).toBeTruthy();
  selectDesktopWorkspace('entities');
  expect(screen.getByRole('heading', {name:'Сущности'})).toBeTruthy();
  fireEvent.click(screen.getByLabelText('mobile-app-menu'));
  const mobile = screen.getByLabelText('mobile-app-navigation');
  fireEvent.click(within(mobile).getByRole('button', {name:'📖 Бестиарий'}));
  expect(await screen.findByRole('heading', {name:'Мастерская бестиария'})).toBeTruthy();
});

test('Machines opens from desktop and phone navigation, restores the tab, and respects revoked visibility', async () => {
  const original=globalThis.fetch;
  const calls=vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    const path=String(url);
    const headers=new Headers({'content-type':'application/json'});
    if(path.startsWith('/api/machines/adapters'))return {ok:true,status:200,headers,json:async()=>({templates:[]})} as Response;
    if(path.startsWith('/api/machines'))return {ok:true,status:200,headers,json:async()=>({schemaVersion:1,revision:0,updatedAt:null,templates:[],recipes:[]})} as Response;
    return original(url,init);
  });
  vi.stubGlobal('fetch',calls);
  window.localStorage.setItem('active_server_id','hitech');
  const user={...defaultUser,permissions:['view','tab:editor','tab:machines']};
  const first=render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  selectDesktopWorkspace('machines');
  expect(await screen.findByRole('heading',{name:'Механизмы'})).toBeTruthy();
  await waitFor(()=>expect(calls.mock.calls.some(([url])=>String(url).startsWith('/api/machines'))).toBe(true));
  expect(calls.mock.calls.filter(([url])=>String(url).startsWith('/api/machines')).every(([,init])=>new Headers(init?.headers).get('X-Server-Id')==='hitech')).toBe(true);
  selectDesktopWorkspace('editor');
  fireEvent.click(screen.getByLabelText('mobile-app-menu'));
  fireEvent.click(within(screen.getByLabelText('mobile-app-navigation')).getByRole('button',{name:'Механизмы'}));
  expect(await screen.findByRole('heading',{name:'Механизмы'})).toBeTruthy();
  fireEvent(window,new Event('pagehide'));
  expect(findLocalDraftPayload()?.state.workspaceTab).toBe('machines');
  first.unmount();
  const resumed=render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  expect(await screen.findByRole('heading',{name:'Механизмы'})).toBeTruthy();
  resumed.unmount();
  calls.mockClear();
  render(<App authUser={{...user,permissions:['view','tab:editor']}} onLogout={vi.fn()} activeServerId="hitech"/>);
  await waitFor(()=>expect(screen.getByTestId('workspace-tab-editor').className).toContain('active'));
  expect(screen.queryByTestId('workspace-tab-machines')).toBeFalsy();
  expect(calls.mock.calls.some(([url])=>String(url).startsWith('/api/machines'))).toBe(false);
});

test('Machines identity uses current-server exact catalog and atlas, never the previous server or another metadata variant', async () => {
  const original=globalThis.fetch;
  const pc='machine-pc-fixture',mobile='machine-mobile-fixture';
  const base=(raw:string,key:string,meta:number,ru:string,en:string)=>({raw,key,canonical_key:key,legacy_id:100,meta,has_nbt:false,display_ru:ru,display_en:en,nbt_raw:null,has_icon:true,sources:['csv']});
  const compressor=base('<IC2:blockMachine:5>','ic2:blockmachine',5,'Компрессор ПК','Compressor PC');
  const template={id:'ic2.compressor',revision:1,modId:'IC2',name:'Компрессор',description:'',status:'active',layout:{width:360,height:200},slots:[],adapter:{kind:'verified',template:'mods.ic2.Compressor.addRecipe({output},{input});',operationId:'ic2.compressor'}};
  const json=(data:unknown)=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>data}) as Response;
  let releaseMobile!:()=>void;
  const delayedMobile=new Promise<void>(resolve=>{releaseMobile=resolve});
  vi.stubGlobal('fetch',vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    const path=String(url),server=new Headers(init?.headers).get('X-Server-Id');
    if(path==='/api/machines')return json({schemaVersion:1,revision:0,updatedAt:null,templates:[template],recipes:[]});
    if(path==='/api/itempanel/catalog'){
      if(server===mobile)await delayedMobile;
      return json({entries:[server===mobile?{...compressor,display_ru:'Компрессор Mobile'}:compressor],summary:{catalog_fingerprint:server}});
    }
    if(path==='/api/itempanel/atlas')return json({image_url:'/api/itempanel/atlas.png',tile_size:32,columns:1,rows:1,entries:{}});
    if(path==='/api/atlas/v2/index'){
      const raw=server===mobile?'<ic2:blockmachine:4>':'<ic2:blockmachine:5>';
      return json({schemaVersion:2,revision:server,candidates:[{raw,key:'ic2:blockmachine',meta:server===mobile?4:5,quality:'good',source:'primary',size:32,revision:server,displayName:server===mobile?'Экстрактор':'Компрессор ПК',imageUrl:'/api/atlas/v2/pages/test.png',x:0,y:0,w:32,h:32,columns:1,rows:1,tileSize:32}],pages:[]});
    }
    return original(url,init);
  }));
  const user={...defaultUser,permissions:['view','tab:editor','tab:machines']};
  window.localStorage.setItem('active_server_id',pc);
  const view=render(<App authUser={user} onLogout={vi.fn()} activeServerId={pc}/>);
  selectDesktopWorkspace('machines');
  await waitFor(()=>expect(view.container.querySelector('.mach-machine-card')?.textContent).toContain('Компрессор ПК'));
  await waitFor(()=>expect(view.container.querySelector('.mach-machine-card .machine-identity-atlas-icon')).not.toBeNull());
  expect((view.container.querySelector('.mach-machine-card .machine-identity-atlas-icon') as HTMLElement).style.backgroundImage).toContain('server=machine-pc-fixture');
  window.localStorage.setItem('active_server_id',mobile);
  view.rerender(<App authUser={user} onLogout={vi.fn()} activeServerId={mobile}/>);
  await waitFor(()=>expect(view.container.querySelector('.mach-machine-card')).not.toBeNull());
  expect(view.container.querySelector('.mach-machine-card')?.textContent).not.toContain('Компрессор ПК');
  expect(view.container.querySelector('.mach-machine-card .machine-identity-atlas-icon')).toBeNull();
  releaseMobile();
  await waitFor(()=>expect(view.container.querySelector('.mach-machine-card')?.textContent).toContain('Компрессор Mobile'));
  expect(view.container.querySelector('.mach-machine-card .machine-identity-atlas-icon')).toBeNull();
});

test('Machines uses existing ZIP atlas when primary is empty and V2 registry is partial', async () => {
  const original=globalThis.fetch;
  const pc='machine-zip-fixture';
  const base=(raw:string,key:string,meta:number,ru:string,en:string)=>({raw,key,canonical_key:key,legacy_id:100,meta,has_nbt:false,display_ru:ru,display_en:en,nbt_raw:null,has_icon:true,sources:['csv']});
  const catalog=[base('<IC2:blockMachine:5>','ic2:blockmachine',5,'Компрессор','Compressor'),base('<IC2:blockMachine:4>','ic2:blockmachine',4,'Экстрактор','Extractor')];
  const template={id:'ic2.compressor',revision:1,modId:'IC2',name:'Компрессор',description:'',status:'active',layout:{width:360,height:200},slots:[],adapter:{kind:'verified',template:'mods.ic2.Compressor.addRecipe({output},{input});',operationId:'ic2.compressor'}};
  const json=(data:unknown)=>({ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>data}) as Response;
  const pageFile='mod-icons-ic2-x32-1.png',pageUrl='/api/mod-icons/atlases/'+pageFile;
  const entry={key:'IC2/Компрессор',modid:'IC2',iconName:'Компрессор',size:32,page:1,atlasFile:pageFile,image_url:pageUrl,x:32,y:0,w:32,h:32,quality:'good'};
  const manifest={revision:'zip-fixture',updatedAt:'2026-12-26T00:00:00Z',maxAtlasSize:4096,fallbackAtlasUrl:'/api/itempanel/atlas.png',archives:[],atlases:[{modid:'IC2',size:32,page:1,image_url:pageUrl,file:pageFile,columns:2,rows:1,tileSize:32,entries:{'IC2/Компрессор':entry}}],entries:{x32:{'IC2/Компрессор':entry},x256:{}},duplicates:[],rejected:[],totalMods:1,totalIcons:1};
  vi.stubGlobal('fetch',vi.fn(async (url:RequestInfo|URL,init?:RequestInit)=>{
    const path=String(url);
    if(path==='/api/machines')return json({schemaVersion:1,revision:0,updatedAt:null,templates:[template],recipes:[]});
    if(path==='/api/itempanel/catalog')return json({entries:catalog,summary:{catalog_fingerprint:pc}});
    if(path==='/api/itempanel/atlas'||path==='/itempanel-atlas.json')return json({image_url:'/api/itempanel/atlas.png',tile_size:32,columns:0,rows:0,entries:{}});
    if(path==='/api/mod-icons/atlas')return json({manifest});
    if(path==='/api/atlas/v2/index')return json({schemaVersion:2,revision:'partial',candidates:[{raw:'<ic2:blockmachine:4>',key:'ic2:blockmachine',meta:4,quality:'good',source:'zip',size:32,revision:'partial',displayName:'Экстрактор',imageUrl:'/api/atlas/v2/pages/wrong.png',x:0,y:0,w:32,h:32,columns:1,rows:1,tileSize:32}],pages:[],registry:{catalogEntries:2,zipIcons:2,mappedZipIcons:1,unmappedZipIcons:1,mappedCandidates:1}});
    return original(url,init);
  }));
  const user={...defaultUser,permissions:['view','tab:editor','tab:machines']};
  window.localStorage.setItem('active_server_id',pc);
  render(<App authUser={user} onLogout={vi.fn()} activeServerId={pc}/>);
  selectDesktopWorkspace('machines');
  const card=await screen.findByRole('button',{name:/Компрессор.*рецептов/});
  await waitFor(()=>expect(card.querySelector('.machine-identity-atlas-icon')).not.toBeNull());
  const sprite=card.querySelector('.machine-identity-atlas-icon') as HTMLElement;
  expect(sprite.style.backgroundImage).toContain(pageFile);
  expect(sprite.style.backgroundImage).toContain('server=machine-zip-fixture');
  expect(sprite.style.backgroundImage).not.toContain('wrong.png');
});

test('Entities replaces CubixRPG and is read-only, navigable from desktop and phone menu', async () => {
  render(<App authUser={defaultUser} onLogout={vi.fn()} activeServerId="hitech" />);
  selectDesktopWorkspace('entities');
  expect(screen.getByRole('heading', { name: 'Сущности' })).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(17);
  expect(screen.queryByTestId('workspace-tab-cubixrpg')).toBeFalsy();
  expect(screen.getByText('cubixrpg.EntityLordOfScourge')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Драконы 7' }));
  expect(screen.getByText('DraconicEvolution.EnderDragon')).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(7);
  expect(screen.queryByText('Создать рецепт')).toBeFalsy();
  selectDesktopWorkspace('editor');
  expect(screen.getByText('Создать рецепт')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('mobile-app-menu'));
  const menu = screen.getByLabelText('mobile-app-navigation');
  fireEvent.click(within(menu).getByRole('button', { name: 'Сущности' }));
  expect(await screen.findByRole('heading', { name: 'Сущности' })).toBeTruthy();
  expect(screen.getAllByRole('article')).toHaveLength(17);
});

test('technical workspace uses side navigation sections', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');

  expect(screen.getByLabelText('debug-workspace')).toBeTruthy();
  expect(screen.getByLabelText('debug-navigation')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('debug-section-overview'));
  fireEvent.click(screen.getByRole('button',{name:'Журнал событий'}));
  expect(screen.getByRole('region',{name:'Настройки отладки'})).toBeTruthy();
  fireEvent.click(screen.getByLabelText('debug-section-iconSettings'));
  expect(screen.getByLabelText('icon-settings-panel')).toBeTruthy();
  expect(screen.getAllByLabelText(/^icon-surface-/)).toHaveLength(17);
  fireEvent.click(screen.getByLabelText('icon-settings-profile-mobile'));
  expect(screen.getByLabelText('icon-settings-profile-mobile').className).toContain('active');
  expect(screen.getAllByLabelText(/^icon-surface-/)).toHaveLength(17);
  expect(screen.queryByLabelText('debug-section-iconLab')).toBeNull();
  expect(screen.queryByLabelText('debug-section-raw')).toBeNull();
  expect(screen.queryByLabelText('debug-section-runtime')).toBeNull();
  expect(screen.queryByLabelText('debug-section-recipe')).toBeNull();
  expect(screen.getByLabelText('debug-section-nickSettings')).toBeTruthy();
  expect(within(screen.getByLabelText('debug-navigation')).getAllByRole('button')).toHaveLength(8);
});

test('icon settings opens the mobile profile on phone viewport', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 780 });
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');
  fireEvent.click(screen.getByLabelText('debug-section-iconSettings'));

  expect(screen.getByLabelText('icon-settings-profile-mobile').className).toContain('active');
  expect((screen.getByLabelText('icon-craftGrid9-cell') as HTMLInputElement).value).toBe('25');
});

test('right click clears a held item before opening context menus again', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.click(item);
  expect(document.querySelector('.held-item-cursor')).toBeTruthy();
  fireEvent.contextMenu(screen.getByLabelText('craft-output-slot'));

  expect(document.querySelector('.held-item-cursor')).toBeFalsy();
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  expect(document.querySelector('.nei-context-menu')).toBeTruthy();
});

test('compact NEI submenus open by pointer or keyboard and close outside or with Escape', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');
  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  const group = await screen.findByRole('menuitem', { name: /^Custom item/ });
  expect(screen.queryByRole('menuitem', { name: 'Локальный custom item' })).toBeNull();
  group.focus();
  fireEvent.keyDown(group, { key: 'ArrowRight' });
  const nested = screen.getByRole('menuitem', { name: 'Локальный custom item' });
  expect(nested.closest('.nei-context-menu')).toBeTruthy();
  fireEvent.keyDown(nested, { key: 'Escape' });
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Custom item/ }));
  expect(screen.getByRole('menuitem', { name: 'Локальный custom item' })).toBeTruthy();
  fireEvent.mouseDown(screen.getByLabelText('craft-output-slot'));
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();
});

test('repeated NEI clicks keep the editor mounted', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.click(item);
  fireEvent.click(item);
  fireEvent.doubleClick(item);

  expect(screen.getByText('NEI предметы')).toBeTruthy();
  expect(screen.queryByText('CubixRecipes: ошибка интерфейса')).toBeFalsy();
});

test('touch held item bar tracks and clears a selected NEI item', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.click(item);

  const touchHeldItem = screen.getByLabelText('touch-held-item');
  expect(within(touchHeldItem).getByText('<minecraft:planks>')).toBeTruthy();

  fireEvent.click(screen.getByLabelText('clear-held-item'));
  expect(screen.queryByLabelText('touch-held-item')).toBeFalsy();
  expect(document.querySelector('.held-item-cursor')).toBeFalsy();
});

test('dropdown menus close after actions and outside clicks', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  const craftMenu = document.querySelector('.craft-board-menu') as HTMLDetailsElement;
  expect(craftMenu).toBeTruthy();
  fireEvent.click(craftMenu.querySelector('summary') as HTMLElement);
  expect(craftMenu.open).toBe(true);
  fireEvent.click(within(craftMenu).getByLabelText('copy-craft-body'));
  await waitFor(() => expect(craftMenu.open).toBe(false));

  fireEvent.click(craftMenu.querySelector('summary') as HTMLElement);
  expect(craftMenu.open).toBe(true);
  fireEvent.pointerDown(document.body);
  await waitFor(() => expect(craftMenu.open).toBe(false));

  const trigger = screen.getByRole('button',{name:'Действия'});
  fireEvent.click(trigger);
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  fireEvent.mouseEnter(screen.getByRole('menuitem',{name:/Шаблоны сохранения/}));
  expect(screen.getByRole('menuitem',{name:'По названию мода'})).toBeTruthy();
  fireEvent.pointerDown(document.body);
  await waitFor(()=>expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem',{name:'Очистить'}));
  await waitFor(()=>expect(trigger.getAttribute('aria-expanded')).toBe('false'));
});

test('selecting a replacement mod triggers a single scan', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Техраздел' }));
  fireEvent.click(screen.getByLabelText('debug-section-modReplacement'));
  const option = await screen.findByRole('option', { name: /^examplemod \(/ });
  fireEvent.change(option.closest('select')!, { target: { value: 'examplemod' } });
  await screen.findByText('Найдено предметов: 0');
  expect(vi.mocked(globalThis.fetch).mock.calls.filter(
    ([url]) => url === '/api/admin/mod-replacement/scan?modid=examplemod'
  )).toHaveLength(1);
});

test('admin mod icons tab shows archive and atlas status', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Техраздел' }));
  fireEvent.click(screen.getByLabelText('debug-section-modIcons'));

  expect(screen.getAllByText('Атласы').length).toBeGreaterThan(0);
  expect(screen.queryByText('Загрузить itempanel.csv')).toBeFalsy();
  expect(await screen.findByText('examplemod_x32.zip')).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Скачать' })).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Очистить лишнее' })).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Удалить' })).toBeTruthy();
  expect(await screen.findByText('Иконок')).toBeTruthy();
  expect(await screen.findByLabelText('mod-icon-examplemod/First icon-x32')).toBeTruthy();
});

test('wipe update modal exposes csv icons atlas json and merge steps', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');
  fireEvent.click(screen.getByLabelText('debug-section-modIcons'));
  fireEvent.click(await screen.findByRole('button', { name: 'Обновление вайпа' }));

  const dialog = screen.getByRole('dialog', { name: 'Обновление вайпа' });
  expect(within(dialog).getByText('1. itempanel.csv')).toBeTruthy();
  expect(within(dialog).getByText('2. Иконки')).toBeTruthy();
  expect(within(dialog).getByText('3. Атласы')).toBeTruthy();
  expect(within(dialog).getByText('4. itempanel.json')).toBeTruthy();
  expect(within(dialog).getByText('5. oredict.txt (опционально)')).toBeTruthy();
  expect(within(dialog).getByText('6. Объединение и проверка')).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: 'Объединить файлы' })).toBeTruthy();
  expect(within(dialog).getByRole('button', { name: 'Открыть объединенный файл' })).toBeTruthy();
});

test('NEI uses generated mod icon atlas entries matched by itempanel display name', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'examplemod' } });
  const item = await screen.findByLabelText('nei-item-<examplemod:item>');

  await waitFor(() => {
    const icon = item.querySelector('.nei-atlas-icon') as HTMLElement | null;
    expect(icon).toBeTruthy();
    expect(icon?.style.backgroundImage).toContain('mod-icons-examplemod-x32-1.png');
  });
});

test('NEI separates recipe fill color from NBT outline markers', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'charged' } });
  await screen.findByLabelText('nei-item-<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})');
  await waitFor(() => {
    const nbtItem = screen.getByLabelText('nei-item-<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})');
    expect(nbtItem.className).toContain('recipe-available');
    expect(nbtItem.className).toContain('has-nbt');
  });

  fireEvent.change(screen.getByLabelText('nei-search'), { target: { value: 'stick' } });
  await screen.findByLabelText('nei-item-<minecraft:stick>');
  await waitFor(() => {
    const plainItem = screen.getByLabelText('nei-item-<minecraft:stick>');
    expect(plainItem.className).toContain('recipe-missing');
    expect(plainItem.className).toContain('no-nbt');
  });

  fireEvent.change(screen.getByLabelText('nei-search'), { target: { value: 'examplemod:metaonly:1' } });
  await screen.findByLabelText('nei-item-<examplemod:metaonly:1>');
  await waitFor(() => {
    const metaOnlyItem = screen.getByLabelText('nei-item-<examplemod:metaonly:1>');
    expect(metaOnlyItem.className).toContain('recipe-missing');
    expect(metaOnlyItem.className).toContain('no-nbt');
  });
});

test('craft item search suggestions preserve NBT raw values in the NBT editor', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByRole('button', { name: 'Детальные настройки output' }));
  const craftDialog = await screen.findByRole('dialog', { name: 'Craft editor' });
  fireEvent.change(within(craftDialog).getByLabelText('item-search'), { target: { value: 'charged' } });
  fireEvent.click(await within(craftDialog).findByText('<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})'));

  expect((within(craftDialog).getByLabelText('craft-source-modal') as HTMLTextAreaElement).value).toContain('.withTag({charge: 3.6E7, ea_module_admin: 1})');

  fireEvent.click(within(craftDialog).getByLabelText('open-nbt-editor'));
  const nbtDialog = await screen.findByRole('dialog', { name: 'NBT tree editor' });
  expect((within(nbtDialog).getByLabelText('nbt-key-0') as HTMLInputElement).value).toBe('charge');
  expect((within(nbtDialog).getByLabelText('nbt-value-root.0') as HTMLInputElement).value).toBe('3.6E7');
  expect((within(nbtDialog).getByLabelText('nbt-key-1') as HTMLInputElement).value).toBe('ea_module_admin');
});

test('craft grid renders generated mod icon atlas entries after placing an NEI item', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'examplemod' } });
  const item = await screen.findByLabelText('nei-item-<examplemod:item>');
  await waitFor(() => expect(item.querySelector('.nei-atlas-icon')).toBeTruthy());

  fireEvent.click(item);
  await waitFor(() => expect(document.querySelector('.held-item-cursor')).toBeTruthy());
  fireEvent.click(screen.getByLabelText('craft-cell-0-0'));

  await waitFor(() => {
    const slot = screen.getByLabelText('craft-cell-0-0');
    const icon = slot.querySelector('.cell-atlas-icon') as HTMLElement | null;
    expect(icon).toBeTruthy();
    expect(icon?.style.backgroundImage).toContain('mod-icons-examplemod-x32-1.png');
  });
});

test('energy items lose live energy NBT when placed into the craft grid', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'charged' } });
  const item = await screen.findByLabelText('nei-item-<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})');

  fireEvent.click(item);
  await waitFor(() => expect(document.querySelector('.held-item-cursor')).toBeTruthy());
  fireEvent.click(screen.getByLabelText('craft-cell-0-0'));

  await waitFor(() => {
    const cell = document.querySelector('[data-row="0"][data-col="0"]') as HTMLElement | null;
    expect(cell?.dataset.itemRaw).toBe('<examplemod:charged:*>');
    expect(cell?.dataset.itemRaw).not.toContain('.withTag(');
  });
});

test('technical panel shows item case aliases and saves manual values', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');
  fireEvent.click(screen.getByLabelText('debug-section-modIcons'));
  fireEvent.click(within(screen.getByLabelText('Инструменты каталога')).getByRole('button',{name:'Регистр ID'}));

  expect(await screen.findByText('ExampleMod:Item')).toBeTruthy();
  const logFile = new File([
    '[10:03:44] [Netty Client IO #5/DEBUG] [FML/cubix_custom_ai]: Fixed block id mismatch magicalcrops:GhastCrop: 2209 (init) -> 2206 (map).\n'
  ], 'fml-client-latest.log', { type: 'text/plain' });
  fireEvent.change(screen.getByLabelText('item-case-alias-fml-log'), { target: { files: [logFile] } });

  await waitFor(() => {
    const logCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url, init]) => String(url).startsWith('/api/admin/item-case-aliases/fml-log') && init?.method === 'POST');
    expect(logCall).toBeTruthy();
  });
  expect(await screen.findByText('magicalcrops:GhastCrop')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('manual-alias-key'), { target: { value: 'minecraft:cwantgenerator' } });
  fireEvent.change(screen.getByLabelText('manual-alias-value'), { target: { value: 'Minecraft:CwantGenerator' } });
  fireEvent.click(screen.getByLabelText('save-manual-alias'));

  await waitFor(() => {
    const manualCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url, init]) => url === '/api/admin/item-case-aliases/manual' && init?.method === 'POST');
    expect(manualCall).toBeTruthy();
    expect(String(manualCall?.[1]?.body)).toContain('Minecraft:CwantGenerator');
  });
  expect(await screen.findByText('Minecraft:CwantGenerator')).toBeTruthy();
});

test('NEI insertion applies item case aliases before writing the recipe output', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');
  fireEvent.click(screen.getByLabelText('debug-section-modIcons'));
  fireEvent.click(within(screen.getByLabelText('Инструменты каталога')).getByRole('button',{name:'Регистр ID'}));
  expect(await screen.findByText('ExampleMod:Item')).toBeTruthy();
  selectDesktopWorkspace('editor');

  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'examplemod' } });
  fireEvent.doubleClick(await screen.findByLabelText('nei-item-<examplemod:item>'));

  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<ExampleMod:Item>');
  });
});

test('cloud storage shows files and root backup only after Ctrl+B', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('cloud');

  expect(await screen.findByText('test.zs')).toBeTruthy();
  expect(screen.queryByText('ROOT backup')).toBeFalsy();
  fireEvent.keyDown(window, { key: 'b', code: 'KeyB', ctrlKey: true });

  expect(await screen.findByText('ROOT backup')).toBeTruthy();
  expect(await screen.findByLabelText('root-backup-files')).toBeTruthy();
});

test('cloud storage can switch volatile scripts_dir to persistent volume path', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('cloud');
  expect(await screen.findByText('scripts')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('use-persistent-scripts-dir'));

  await waitFor(() => {
    const settingsCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url, init]) => url === '/api/settings/project' && init?.method === 'PUT');
    expect(settingsCall).toBeTruthy();
    expect(JSON.parse(String(settingsCall?.[1]?.body ?? '{}')).scripts_dir).toBe('/data/scripts');
  });
  expect(await screen.findByText('/data/scripts')).toBeTruthy();
});

test('shows drafts for moderators but keeps debug/admin settings hidden from viewers', () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();
  expect(screen.getByLabelText('draft-item-search')).toBeTruthy();
  expect(screen.queryByTestId('workspace-tab-tasks')).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Техраздел' })).toBeFalsy();
  expect(screen.queryByTestId('workspace-tab-cloud')).toBeFalsy();
  cleanup();

  render(<App authUser={defaultUser} onLogout={vi.fn()} />);
  expect(screen.queryByTestId('workspace-tab-recipe')).toBeFalsy();
  expect(screen.queryByTestId('workspace-tab-tasks')).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Техраздел' })).toBeFalsy();
  expect(screen.queryByTestId('workspace-tab-cloud')).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Настройки' })).toBeFalsy();
});

test('moderator can toggle NEI favorites with the configured hotkey', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  expect(await screen.findByText('Избранное NEI')).toBeTruthy();
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:stick>');

  fireEvent.mouseOver(item);
  fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });

  await waitFor(() => expect(mockNeiFavorites.tabs[0].items[0].raw).toBe('<minecraft:stick>'));
  expect(await screen.findByLabelText('favorite-item-<minecraft:stick>')).toBeTruthy();

  fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });

  await waitFor(() => expect(mockNeiFavorites.tabs[0].items).toHaveLength(0));
});

test('restores cached NEI favorites before the backend refresh completes', () => {
  writeCachedNeiFavorites(buildBootstrapCacheScope(undefined, moderatorUser.email), {
    activeTabId: 'default',
    favoriteHotkey: 'A',
    hiddenPatterns: [],
    tabs: [{ id: 'default', name: 'Основное', items: [{ raw: '<minecraft:stick>', addedAt: 1 }] }]
  });
  const originalFetch = global.fetch;
  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === '/api/nei/favorites') {
      return new Promise<Response>(() => undefined);
    }
    return originalFetch(input, init);
  });

  try {
    render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
    expect(screen.getByLabelText('favorite-item-<minecraft:stick>')).toBeTruthy();
  } finally {
    global.fetch = originalFetch;
  }
});

test('restores the full NEI catalog before the backend refresh completes', async () => {
  writeCachedItemPanelCatalog(buildBootstrapCacheScope(undefined, moderatorUser.email), [
    { key: 'examplemod:cached', legacyId: null, meta: 0, hasNbt: false, displayRu: 'Кешированный предмет', displayEn: 'Cached item' }
  ], null);
  const originalFetch = global.fetch;
  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === '/api/itempanel/catalog') {
      return new Promise<Response>(() => undefined);
    }
    return originalFetch(input, init);
  });

  try {
    render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
    expect(await screen.findByLabelText('nei-item-<examplemod:cached>')).toBeTruthy();
  } finally {
    global.fetch = originalFetch;
  }
});

test('NEI favorites use browser tabs and hide settings behind menu', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  expect(await screen.findByText('Избранное NEI')).toBeTruthy();
  expect(screen.queryByLabelText('favorite-active-tab-name')).toBeFalsy();

  fireEvent.click(screen.getByLabelText('favorite-add-tab-open'));
  fireEvent.change(screen.getByLabelText('favorite-new-tab-name'), { target: { value: 'Блоки' } });
  fireEvent.click(screen.getByLabelText('favorite-add-tab'));

  await waitFor(() => expect(mockNeiFavorites.tabs.some((tab) => tab.name === 'Блоки')).toBe(true));
  expect(screen.getByRole('tab', { name: /Блоки/ })).toBeTruthy();

  fireEvent.click(screen.getByLabelText('favorite-settings-menu'));
  expect(screen.getByLabelText('favorite-active-tab-name')).toBeTruthy();
  expect(screen.getByLabelText('nei-hidden-patterns-panel')).toBeTruthy();
});

test('favorite tabs switch locally and expose name/icon editing from context menu', async () => {
  mockNeiFavorites = {
    activeTabId: 'default',
    favoriteHotkey: 'A',
    hiddenPatterns: [],
    tabs: [
      { id: 'default', name: 'Основное', items: [{ raw: '<minecraft:planks>', addedAt: 1 }] },
      { id: 'blocks', name: 'Блоки', items: [{ raw: '<minecraft:stick>', addedAt: 2 }] }
    ]
  };

  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  expect(await screen.findByLabelText('favorite-item-<minecraft:planks>')).toBeTruthy();

  fireEvent.click(screen.getByRole('tab', { name: 'Блоки' }));
  expect(screen.getByLabelText('favorite-item-<minecraft:stick>')).toBeTruthy();

  fireEvent.contextMenu(screen.getByRole('tab', { name: 'Блоки' }), { clientX: 80, clientY: 80 });
  const menu = screen.getByRole('dialog', { name: 'favorite-tab-context-menu' });
  fireEvent.change(within(menu).getByLabelText('favorite-context-tab-name'), { target: { value: 'Руды' } });
  fireEvent.change(within(menu).getByLabelText('favorite-context-tab-icon'), { target: { value: '<minecraft:planks>' } });
  fireEvent.click(within(menu).getByRole('button', { name: 'Готово' }));

  await waitFor(() => expect(mockNeiFavorites.tabs.find((tab: any) => tab.id === 'blocks')).toMatchObject({ name: 'Руды', iconRaw: '<minecraft:planks>' }));
});

test('favorite items render as NEI icon cells', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:stick>');

  fireEvent.mouseOver(item);
  fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });

  const favorite = await screen.findByLabelText('favorite-item-<minecraft:stick>');
  expect(favorite.querySelector('.favorite-title')).toBeFalsy();
  expect(favorite.querySelector('.favorite-raw')).toBeFalsy();
  expect(favorite.querySelector('.nei-icon')).toBeTruthy();
});

test('long press shows item information without taking the item', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.pointerDown(item, { pointerType: 'touch', clientX: 120, clientY: 160 });
  await new Promise((resolve) => window.setTimeout(resolve, 560));
  fireEvent.contextMenu(item, { clientX: 120, clientY: 160 });

  expect(await screen.findByLabelText('touch-item-actions-<minecraft:planks>')).toBeTruthy();
  expect(screen.queryByLabelText('touch-held-item')).toBeFalsy();
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();
});

test('mobile item actions can open recipes and uses from the long press menu', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.pointerDown(item, { pointerType: 'touch', clientX: 120, clientY: 160 });
  await new Promise((resolve) => window.setTimeout(resolve, 560));
  fireEvent.click(await screen.findByLabelText('touch-item-actions-<minecraft:planks>'));

  expect(await screen.findByRole('menuitem', { name: 'Посмотреть крафт' })).toBeTruthy();
  expect(screen.getByRole('menuitem', { name: 'Посмотреть где используется' })).toBeTruthy();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Посмотреть крафт' }));

  await waitFor(() => expect(craftOutputRaw()).toBe('<minecraft:planks>'));
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();

  const reopenedItem = await screen.findByLabelText('nei-item-<minecraft:planks>');
  fireEvent.pointerDown(reopenedItem, { pointerType: 'touch', clientX: 120, clientY: 160 });
  await new Promise((resolve) => window.setTimeout(resolve, 560));
  fireEvent.click(await screen.findByLabelText('touch-item-actions-<minecraft:planks>'));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Посмотреть где используется' }));

  const dialog = await screen.findByRole('dialog', { name: 'Использования предмета' });
  expect(dialog).toBeTruthy();
  expect(within(dialog).getByText('1/1')).toBeTruthy();
});

test('moderator NEI hidden patterns remove matching item variants from the panel', async () => {
  render(<App authUser={moderatorUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
  expect(await screen.findByLabelText('nei-item-<examplemod:item>')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Настройки' }));
  fireEvent.click(screen.getByRole('button',{name:/Скрытые предметы NEI/}));
  fireEvent.change(screen.getByLabelText('nei-hidden-patterns'), { target: { value: '<examplemod:item>' } });

  await waitFor(() => {
    expect(screen.queryByLabelText('nei-item-<examplemod:item>')).toBeFalsy();
    expect(mockNeiFavorites.hiddenPatterns).toEqual(['<examplemod:item>']);
  });
});

test('admin can create compact expandable recipe task cards', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('tasks');
  const board = await screen.findByLabelText('recipe-tasks-board');
  const panel = board.closest('.panel') as HTMLElement;
  const taskPanel = within(panel);

  fireEvent.click(taskPanel.getByRole('button', { name: 'Новая задача' }));
  expect((taskPanel.getByLabelText('Предмет') as HTMLInputElement).value).toBe('');
  expect((taskPanel.getByLabelText('Дедлайн') as HTMLInputElement).value).toBe(todayInputValue());
  expect((taskPanel.getByLabelText('Дедлайн') as HTMLInputElement).min).toBe(todayInputValue());
  expect(taskPanel.getByLabelText('Дней').textContent).toBe('0');
  fireEvent.change(taskPanel.getByLabelText('Предмет'), { target: { value: 'First icon' } });
  const suggestions = await taskPanel.findByLabelText('task-item-suggestions');
  fireEvent.mouseDown(within(suggestions).getByText('<examplemod:item>').closest('button') as HTMLElement);
  expect((taskPanel.getByLabelText('Предмет') as HTMLInputElement).value).toBe('First icon');
  fireEvent.change(taskPanel.getByLabelText('Название'), { target: { value: 'Проверить предмет' } });
  fireEvent.change(taskPanel.getByLabelText('Приоритет'), { target: { value: 'urgent' } });
  fireEvent.change(taskPanel.getByLabelText('Ответственный'), { target: { value: 'moder' } });
  const assigneeSuggestions = await taskPanel.findByLabelText('task-assignee-suggestions');
  fireEvent.mouseDown(within(assigneeSuggestions).getByText(moderatorUser.email).closest('button') as HTMLElement);
  fireEvent.change(taskPanel.getByLabelText('Помощники'), { target: { value: 'viewer' } });
  const helperSuggestions = await taskPanel.findByLabelText('task-helper-suggestions');
  fireEvent.mouseDown(within(helperSuggestions).getByText(defaultUser.email).closest('button') as HTMLElement);
  fireEvent.change(taskPanel.getByLabelText('Дедлайн'), { target: { value: relativeInputValue(30) } });
  fireEvent.click(taskPanel.getByRole('button', { name: 'Создать' }));

  const card = await screen.findByLabelText('task-card-task-1');
  expect(within(card).getByText('Срочный')).toBeTruthy();
  expect(within(card).getByText(moderatorUser.email)).toBeTruthy();
  expect(mockRecipeTasks[0].helperEmails).toContain(defaultUser.email);

  fireEvent.click(card);
  expect(await taskPanel.findByText(adminUser.email)).toBeTruthy();
  const cardShell = card.closest('.task-card') as HTMLElement;
  expect(within(cardShell).queryByRole('button', { name: 'На проверку' })).toBeFalsy();
  expect(within(cardShell).queryByRole('button', { name: 'Готово' })).toBeFalsy();
  expect(within(cardShell).getByRole('button', { name: 'Открыть рецепт' })).toBeTruthy();

  fireEvent.click(within(cardShell).getByRole('button', { name: 'Редактировать' }));
  const dialog = await screen.findByRole('dialog', { name: 'Редактирование задачи' });
  fireEvent.change(within(dialog).getByLabelText('Статус'), { target: { value: 'done' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

  await waitFor(() => expect(mockRecipeTasks[0].status).toBe('done'));
  expect(screen.queryByRole('dialog', { name: 'Редактирование задачи' })).toBeFalsy();

  const doneCard = await screen.findByLabelText('task-card-task-1');
  const doneCardShell = doneCard.closest('.task-card') as HTMLElement;
  if (!within(doneCardShell).queryByRole('button', { name: 'Удалить' })) {
    fireEvent.click(doneCard);
  }
  await waitFor(() => expect(within(doneCardShell).getByRole('button', { name: 'Удалить' })).toBeTruthy());
  fireEvent.click(within(doneCardShell).getByRole('button', { name: 'Удалить' }));
  await waitFor(() => expect(screen.queryByLabelText('task-card-task-1')).toBeFalsy());
});

test('admin can start a recipe task from the NEI context menu', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
  const item = await screen.findByLabelText('nei-item-<examplemod:item>');

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  const taskGroup = await screen.findByRole('menuitem', { name: /^Задачи/ });
  fireEvent.mouseEnter(taskGroup);
  expect(taskGroup.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Добавить в задачу' }));

  const board = await screen.findByLabelText('recipe-tasks-board');
  const panel = board.closest('.panel') as HTMLElement;
  const taskPanel = within(panel);
  expect((taskPanel.getByLabelText('Предмет') as HTMLInputElement).value).toBe('First icon');
  expect((taskPanel.getByLabelText('Название') as HTMLInputElement).value).toBe('First icon');
  expect(taskPanel.getByText('<ExampleMod:Item>')).toBeTruthy();

  fireEvent.click(taskPanel.getByRole('button', { name: 'Создать' }));

  await waitFor(() => expect(mockRecipeTasks.length).toBe(1));
  expect(mockRecipeTasks[0].itemRaw).toBe('<ExampleMod:Item>');
  expect(mockRecipeTasks[0].title).toBe('First icon');
});

test('admin can create a recipe task from the NEI default template without leaving the editor', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('tasks');
  const board = await screen.findByLabelText('recipe-tasks-board');
  const taskPanel = within(board.closest('.panel') as HTMLElement);
  fireEvent.click(taskPanel.getByRole('button', { name: 'Шаблон задач' }));
  fireEvent.click(taskPanel.getByLabelText('Ставить задачи по умолчанию'));
  fireEvent.click(taskPanel.getByRole('button', { name: 'Сохранить шаблон' }));

  selectDesktopWorkspace('editor');
  fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
  const item = await screen.findByLabelText('nei-item-<examplemod:item>');
  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Задачи/ }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Добавить задачу по шаблону' }));

  await waitFor(() => expect(mockRecipeTasks.length).toBe(1));
  expect(mockRecipeTasks[0].itemRaw).toBe('<ExampleMod:Item>');
  expect(mockRecipeTasks[0].title).toBe('First icon');
  expect(screen.getByLabelText('nei-items')).toBeTruthy();
});

test('opening a missing task recipe starts a blank craft with the task item as output', async () => {
  mockRecipeTasks = [{
    id: 'task-missing-recipe',
    itemRaw: '<examplemod:item>',
    itemTitle: 'First icon',
    title: 'First icon',
    description: '',
    status: 'planned',
    priority: 'normal',
    estimatedDays: 1,
    deadlineDate: todayInputValue(),
    assigneeEmail: adminUser.email,
    helperEmails: [],
    createdByEmail: adminUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    submittedByEmail: '',
    submittedAt: 0,
    reviewedByEmail: '',
    approvedAt: 0,
    sortOrder: 1000
  }];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  selectDesktopWorkspace('tasks');
  const card = await screen.findByLabelText('task-card-task-missing-recipe');
  fireEvent.click(card);
  fireEvent.click(await screen.findByRole('button', { name: 'Открыть рецепт' }));

  await waitFor(() => expect(craftOutputRaw()?.toLowerCase()).toBe('<examplemod:item>'));
  expect(screen.getByLabelText('craft-board-menu')).toBeTruthy();
  expect((screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement).dataset.itemRaw).toBeUndefined();
});

test('admin can clear all done recipe tasks from the done column', async () => {
  mockRecipeTasks = [{
    id: 'task-done-1',
    itemRaw: '<minecraft:stick>',
    itemTitle: 'Палка',
    title: 'Палка',
    description: '',
    status: 'done',
    priority: 'normal',
    estimatedDays: 1,
    deadlineDate: todayInputValue(),
    assigneeEmail: adminUser.email,
    helperEmails: [],
    createdByEmail: adminUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    submittedByEmail: '',
    submittedAt: 0,
    reviewedByEmail: '',
    approvedAt: 0,
    sortOrder: 1000
  }];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('tasks');
  expect(await screen.findByLabelText('task-card-task-done-1')).toBeTruthy();

  const doneColumn = screen.getByLabelText('task-column-done');
  fireEvent.click(within(doneColumn).getByRole('button', { name: 'Очистить все задачи' }));

  await waitFor(() => expect(mockRecipeTasks.length).toBe(0));
  expect(screen.queryByLabelText('task-card-task-done-1')).toBeFalsy();
});

test('settings keeps UI/debug controls separate from technical access', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Настройки' }));
  expect(screen.getByRole('dialog', { name: 'Настройки' })).toBeTruthy();
  expect(screen.getByLabelText('ui-scale')).toBeTruthy();
  expect((screen.getByLabelText('nei-page-size') as HTMLSelectElement).value).toBe('32');
  expect(screen.queryByLabelText('hotkey-debug-enabled')).toBeNull();
  expect(screen.queryByLabelText('icon-settings-enabled')).toBeNull();
  expect(screen.getByRole('button',{name:/Отладка Журнал/})).toBeTruthy();
  expect(screen.queryByText('Права персонала')).toBeFalsy();
  expect(screen.queryByLabelText('whitelist-emails')).toBeFalsy();
  expect(screen.queryByText(/layout/i)).toBeFalsy();

  fireEvent.change(screen.getByLabelText('ui-scale'), { target: { value: '1.3' } });
  fireEvent.change(screen.getByLabelText('nei-page-size'), { target: { value: '64' } });
  await waitFor(() => {
    const putCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/settings/project/ui' && init?.method === 'PUT');
    expect(putCalls.length).toBeGreaterThan(0);
    expect(putCalls.some(([, init]) => JSON.parse(String(init?.body ?? '{}')).nei_page_size === 64)).toBe(true);
  });
});

test('local recipe file import loads the draft into the editor', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, []);';
  const file = new File([source], 'torch.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });

  await waitFor(() => {
    const parseCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => url === '/api/parse');
    expect(parseCalls.length).toBeGreaterThan(0);
  });
  expect(await screen.findByText('torch.zs')).toBeTruthy();
  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });
});

test('cloud save uses a controlled filename modal instead of a path prompt', async () => {
  const promptSpy = vi.spyOn(window, 'prompt');
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-cloud'));

  expect(promptSpy).not.toHaveBeenCalled();
  const dialog = await screen.findByRole('dialog', { name: 'Сохранить рецепт в облако' });
  const filenameInput = within(dialog).getByLabelText('cloud-save-filename') as HTMLInputElement;
  expect(filenameInput.value).toBe('minecraft.zs');
  fireEvent.change(filenameInput, { target: { value: 'scripts/unsafe.zs' } });

  expect(within(dialog).getByText('Имя файла должно быть без папок и переходов ..')).toBeTruthy();
  expect((within(dialog).getByRole('button', { name: 'Сохранить' }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.change(filenameInput, { target: { value: 'safe_recipe.zs' } });
  await waitFor(() => expect(within(dialog).getByText('safe_recipe.zs')).toBeTruthy());
  const saveButton = within(dialog).getByRole('button', { name: 'Сохранить' }) as HTMLButtonElement;
  expect(saveButton.disabled).toBe(false);
  fireEvent.click(saveButton);

  await waitFor(() => {
    const saveAsCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === '/api/recipes/save-as');
    expect(saveAsCall).toBeTruthy();
    const body = JSON.parse(String(saveAsCall?.[1]?.body ?? '{}'));
    expect(body.target_path).toBe('safe_recipe.zs');
  });
  expect(promptSpy).not.toHaveBeenCalled();
});

test('pinned destinations can be created as default, used for save, and unpinned without deleting recipes', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  openRecipeActions();
  fireEvent.click(screen.getByRole('menuitem', {name:'Шаблоны сохранения'}));
  fireEvent.click(screen.getByRole('menuitem', {name:'Настроить шаблоны…'}));
  const manager=await screen.findByRole('dialog',{name:'Шаблоны сохранения'});
  fireEvent.change(within(manager).getByLabelText('Название шаблона'),{target:{value:'Winter'}});
  fireEvent.change(within(manager).getByLabelText('Файл шаблона'),{target:{value:'winter.zs'}});
  fireEvent.click(within(manager).getByText('Сделать шаблоном по умолчанию'));
  fireEvent.click(within(manager).getByRole('button',{name:'📌 Закрепить'}));
  await waitFor(()=>expect(mockSavePresets.defaultId).toBeTruthy());
  await waitFor(()=>expect(within(manager).getByText('winter.zs')).toBeTruthy());
  fireEvent.click(within(manager).getByRole('button',{name:'×'}));
  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-cloud'));
  const dialog=await screen.findByRole('dialog',{name:'Сохранить рецепт в облако'});
  expect((within(dialog).getByLabelText('cloud-save-filename') as HTMLInputElement).value).toBe('winter.zs');
  fireEvent.click(within(dialog).getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect((global.fetch as any).mock.calls.some(([url,init]:any[])=>url==='/api/recipes/save-as'&&JSON.parse(init.body).target_path==='winter.zs')).toBe(true));
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Сохранить рецепт в облако'})).toBeFalsy());
  openRecipeActions(); fireEvent.click(screen.getByRole('menuitem',{name:/Шаблоны сохранения/}));
  fireEvent.click(screen.getByRole('menuitem',{name:'Настроить шаблоны…'}));
  const manager2=await screen.findByRole('dialog',{name:'Шаблоны сохранения'});
  fireEvent.click(within(manager2).getByLabelText('Открепить Winter'));
  await waitFor(()=>expect(mockSavePresets.presets).toHaveLength(0));
  expect(mockSavePresets.defaultId).toBeNull();
  expect((global.fetch as any).mock.calls.filter(([url,init]:any[])=>url.includes('/zs-cloud/files')&&init?.method==='DELETE')).toHaveLength(0);
});

test('local save can append current recipe into uploaded site file with remove template', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'local.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('local.zs')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByRole('button', { name: 'Детальные настройки output' }));
  const craftDialog = await screen.findByRole('dialog', { name: 'Craft editor' });
  fireEvent.click(within(craftDialog).getByLabelText('remove-recipe-enabled'));
  fireEvent.click(within(craftDialog).getByRole('button', { name: 'Закрыть' }));
  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-local'));

  const dialog = await screen.findByRole('dialog', { name: 'local-save-choice' });
  fireEvent.click(within(dialog).getByLabelText('local-save-append'));

  await waitFor(() => {
    const editor = screen.getByLabelText('local-script-editor') as HTMLTextAreaElement;
    expect(editor.value).toContain('recipes.remove(<minecraft:torch:*>);');
    expect(editor.value).toContain('recipes.addShaped(<minecraft:torch>, [\n');
  });
});

test('local .zs source generation strips live energy NBT from legacy editor state', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'local-energy.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('local-energy.zs')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByRole('button', { name: 'Детальные настройки output' }));
  const craftDialog = await screen.findByRole('dialog', { name: 'Craft editor' });
  fireEvent.change(within(craftDialog).getByLabelText('craft-source-modal'), {
    target: { value: '<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})' }
  });
  fireEvent.click(within(craftDialog).getByRole('button', { name: 'Применить' }));
  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-local'));

  const dialog = await screen.findByRole('dialog', { name: 'local-save-choice' });
  fireEvent.click(within(dialog).getByLabelText('local-save-append'));

  await waitFor(() => {
    const editor = screen.getByLabelText('local-script-editor') as HTMLTextAreaElement;
    expect(editor.value).toContain('<examplemod:charged:*>');
    expect(editor.value).not.toContain('.withTag({charge: 3.6E7, ea_module_admin: 1})');
  });
});

test('owner can enable the existing manual whitelist mode', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Техраздел' }));
  fireEvent.click(screen.getByLabelText('debug-section-access'));
  fireEvent.change(await screen.findByLabelText('whitelist-emails'), { target: { value: 'viewer@example.com' } });
  fireEvent.click(screen.getByLabelText('whitelist-enabled'));

  await waitFor(() => {
    const calls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/admin/access' && init?.method === 'PUT');
    expect(calls.length).toBeGreaterThan(0);
    const body = JSON.parse(String(calls[calls.length - 1]?.[1]?.body ?? '{}'));
    expect(body.whitelist_enabled).toBe(true);
    expect(body.whitelist_emails).toEqual(['viewer@example.com']);
  });
});

test('a role-only admin cannot fetch or edit the private admission settings', async () => {
  render(<App authUser={{ ...adminUser, id:44, email:'role-admin@example.com', is_root_admin:false }} onLogout={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Техраздел' }));
  fireEvent.click(screen.getByLabelText('debug-section-access'));
  await screen.findByText(/Управление источником допуска и белым списком доступно только владельцу/);
  expect(screen.queryByLabelText('whitelist-emails')).toBeNull();
  const calls = vi.mocked(global.fetch).mock.calls.filter(([url]) => url === '/api/admin/access' || String(url).startsWith('/api/admin/admission-policy'));
  expect(calls).toHaveLength(0);
});

test('admin can upload itempanel csv from wipe update modal', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('technical');
  fireEvent.click(screen.getByLabelText('debug-section-modIcons'));
  fireEvent.click(await screen.findByRole('button', { name: 'Обновление вайпа' }));
  const csvInputs = [...container.querySelectorAll('input[type="file"]')] as HTMLInputElement[];
  const csvInput = csvInputs.find((input) => input.accept.includes('.csv')) as HTMLInputElement;
  const file = new File(['Item Name,Item ID,Item meta,Has NBT,Display Name\nminecraft:stone,1,0,false,Камень\n'], 'itempanel.csv', { type: 'text/csv' });
  fireEvent.change(csvInput, { target: { files: [file] } });

  await waitFor(() => {
    const call = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url, init]) => String(url).startsWith('/api/admin/itempanel/csv') && init?.method === 'POST');
    expect(call).toBeTruthy();
  });
  expect(await screen.findByText(/CSV загружен/)).toBeTruthy();
});

test('local recipe files can be selected for bulk download and deletion', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const firstSource = 'recipes.addShaped(<minecraft:torch>, []);';
  const secondSource = 'recipes.addShaped(<minecraft:stick>, []);';
  const firstFile = new File([firstSource], 'torch.zs', { type: 'text/plain' });
  const secondFile = new File([secondSource], 'stick.zs', { type: 'text/plain' });
  Object.defineProperty(firstFile, 'text', { value: vi.fn(async () => firstSource) });
  Object.defineProperty(secondFile, 'text', { value: vi.fn(async () => secondSource) });

  fireEvent.change(fileInput, { target: { files: [firstFile, secondFile] } });

  expect(await screen.findByText('torch.zs')).toBeTruthy();
  expect(await screen.findByText('stick.zs')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Скачать выбранные' })).toBeFalsy();

  fireEvent.click(screen.getByLabelText('Выбрать torch.zs'));
  fireEvent.click(screen.getByLabelText('Выбрать stick.zs'));

  expect(screen.getByText('Выбрано: 2')).toBeTruthy();
  const createObjectUrlCalls = (URL.createObjectURL as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Скачать выбранные' }));
  expect((URL.createObjectURL as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(createObjectUrlCalls + 2);

  fireEvent.click(screen.getByRole('button', { name: 'Удалить выбранные' }));
  expect(screen.queryByText('torch.zs')).toBeFalsy();
  expect(screen.queryByText('stick.zs')).toBeFalsy();
  expect(screen.queryByRole('button', { name: 'Удалить выбранные' })).toBeFalsy();
});

test('recipe files panel uploads uploaded file content to cloud instead of current recipe', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'uploaded_file.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('uploaded_file.zs')).toBeTruthy();
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.doubleClick(await screen.findByLabelText('nei-item-<minecraft:planks>'));

  const createObjectUrlCalls = (URL.createObjectURL as unknown as ReturnType<typeof vi.fn>).mock.calls.length;
  fireEvent.click(screen.getByLabelText('download-active-draft'));
  expect((URL.createObjectURL as unknown as ReturnType<typeof vi.fn>).mock.calls.length).toBe(createObjectUrlCalls + 1);

  fireEvent.click(screen.getByLabelText('upload-drafts-cloud'));

  await waitFor(() => {
    const uploadCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === '/api/admin/zs-cloud/files/upload');
    expect(uploadCall).toBeTruthy();
    const body = JSON.parse(String(uploadCall?.[1]?.body ?? '{}'));
    expect(body.filename).toBe('uploaded_file.zs');
    expect(body.text).toBe(source);
    expect(body.mode).toBe('fail');
  });
  const saveAsCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => url === '/api/recipes/save-as');
  expect(saveAsCalls.length).toBe(0);
});

test('recipe files cloud upload asks how to handle existing files', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);';
  const file = new File([source], 'conflict.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('conflict.zs')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('upload-drafts-cloud'));

  expect(await screen.findByLabelText('cloud-upload-conflict')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('cloud-upload-append'));

  await waitFor(() => {
    const uploadCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => url === '/api/admin/zs-cloud/files/upload');
    expect(uploadCalls.length).toBe(2);
    const retryBody = JSON.parse(String(uploadCalls[1]?.[1]?.body ?? '{}'));
    expect(retryBody.filename).toBe('conflict.zs');
    expect(retryBody.mode).toBe('append');
    expect(retryBody.text).toBe(source);
  });
});

test('site update synchronously flushes recipe changes before debounce or reload', async()=>{
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.doubleClick(await screen.findByLabelText('nei-item-<minecraft:planks>'));
  expect(craftOutputRaw()).toBe('<minecraft:planks>');
  const proceed=window.dispatchEvent(new CustomEvent('cubixrecipes:flush-recovery',{cancelable:true,detail:{reason:'update'}}));
  expect(proceed).toBe(true);
  expect(findLocalDraftPayload()?.state?.outputRaw).toBe('<minecraft:planks>');
  cleanup();
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  expect(craftOutputRaw()).toBe('<minecraft:planks>');
});

test('local user draft survives a reload', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'torch.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'planks' } });

  await waitFor(() => {
    const payload = findLocalDraftPayload();
    expect(payload?.state?.outputRaw).toBe('<minecraft:torch>');
    expect(payload?.state?.neiSearchQuery).toBe('planks');
    expect(payload?.craftHash).toBeTruthy();
  });

  cleanup();
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  expect(craftOutputRaw()).toBe('<minecraft:torch>');
  expect((screen.getByLabelText('nei-search') as HTMLInputElement).value).toBe('planks');
});

test('legacy fast-editor drafts keep output stack quantity and open the ordinary editor', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'planks' } });
  await waitFor(() => expect(findLocalDraftPayload()?.state?.neiSearchQuery).toBe('planks'));
  const storageKey = Object.keys(window.localStorage).find(key=>key.startsWith('cubixrecipes:local-draft:v1:'))!;
  const payload = JSON.parse(window.localStorage.getItem(storageKey)!);
  payload.state.workspaceTab = 'fastEditor';
  payload.state.outputRaw = '<minecraft:stone> * 16';
  payload.state.recipe.output.raw = '<minecraft:stone> * 16';
  payload.state.recipe.output_amount = 1;
  let hash = 2166136261;
  const raw = JSON.stringify(payload.state);
  for (let n=0; n<raw.length; n++) { hash ^= raw.charCodeAt(n); hash = Math.imul(hash, 16777619); }
  payload.craftHash = (hash >>> 0).toString(16).padStart(8, '0');
  cleanup();
  window.localStorage.setItem(storageKey, JSON.stringify(payload));
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  expect(craftOutputRaw()).toBe('<minecraft:stone>');
  expect((screen.getByLabelText('craft-output-amount') as HTMLInputElement).value).toBe('16');
  expect(screen.queryByRole('button', {name:'Крафты — быстрый режим'})).toBeFalsy();
});

test('a saved legacy CubixRPG workspace restores the new Entities tab with bosses selected', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'planks' } });
  await waitFor(() => expect(findLocalDraftPayload()?.state?.neiSearchQuery).toBe('planks'));
  const storageKey = Object.keys(window.localStorage).find(key=>key.startsWith('cubixrecipes:local-draft:v1:'))!;
  const payload = JSON.parse(window.localStorage.getItem(storageKey)!);
  payload.state.workspaceTab = 'cubixrpg';
  const raw = JSON.stringify(payload.state);
  let hash = 2166136261;
  for (let n=0; n<raw.length; n++) { hash ^= raw.charCodeAt(n); hash = Math.imul(hash, 16777619); }
  payload.craftHash = (hash >>> 0).toString(16).padStart(8, '0');
  cleanup();
  window.localStorage.setItem(storageKey, JSON.stringify(payload));
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  expect(screen.getByRole('heading', { name: 'Сущности' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Боссы 17' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getAllByRole('article')).toHaveLength(17);
});

test('recipe builder supports 2x2, shapeless, and strict placement controls', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  fireEvent.click(screen.getByLabelText('craft-grid-2'));
  expect(screen.getByLabelText('craft-cell-1-1')).toBeTruthy();
  expect(screen.queryByLabelText('craft-cell-2-2')).toBeFalsy();

  fireEvent.click(screen.getByLabelText('craft-mode-shapeless'));
  expect((screen.getByLabelText('craft-binding-strict') as HTMLButtonElement).disabled).toBe(true);

  await waitFor(() => {
    const payload = findLocalDraftPayload();
    expect(payload?.state?.recipe.recipe_type).toBe('ct_shapeless');
  });

  fireEvent.click(screen.getByLabelText('craft-mode-shaped'));
  fireEvent.click(screen.getByLabelText('craft-binding-strict'));

  await waitFor(() => {
    const payload = findLocalDraftPayload();
    expect(payload?.state?.recipe.binding_mode).toBe('strict');
  });

  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('craft-grid-3'));
  expect(screen.getByLabelText('craft-cell-2-2')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('craft-mode-shapeless'));
  expect((screen.getByLabelText('craft-binding-strict') as HTMLButtonElement).disabled).toBe(true);
});

test('saved recipe draft templates can be browsed, previewed, opened, and removed', async () => {
  window.localStorage.setItem('cubixrecipes_icon_settings_enabled', 'true');
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.doubleClick(screen.getByLabelText('nei-item-<minecraft:planks>'));
  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(() => expect(mockRecipeDraftTemplates.length).toBe(1));

  selectDesktopWorkspace('recipe');
  const draftItem = await screen.findByLabelText('draft-item-<minecraft:planks>');
  expect(draftItem.className).toContain('has-drafts');
  fireEvent.click(draftItem);

  const templateList = screen.getByLabelText('draft-template-list');
  const template = within(templateList).getByLabelText(/^draft-template-<minecraft:planks>-/);
  expect(within(template).getByText(adminUser.email)).toBeTruthy();
  expect(within(template).getByRole('button', { name: 'Настроить иконку этого рецепта' })).toBeTruthy();
  expect(screen.queryByText('Только с черновиками')).toBeFalsy();
  expect(screen.getByLabelText('draft-template-preview')).toBeTruthy();

  fireEvent.click(template);
  expect(screen.getByLabelText('draft-template-list')).toBeTruthy();
  expect(screen.getByLabelText('draft-template-preview')).toBeTruthy();

  fireEvent.click(within(template).getByLabelText(/^edit-draft-template-/));
  expect(craftOutputRaw()).toBe('<minecraft:planks>');
  expect(screen.getByLabelText('draft-template-list')).toBeTruthy();
  expect(screen.getByLabelText('draft-item-<minecraft:planks>')).toBeTruthy();
  expect(screen.getByLabelText(/^draft-template-<minecraft:planks>-/)).toBeTruthy();

  selectDesktopWorkspace('recipe');
  const reopenedTemplate = await screen.findByLabelText(/^draft-template-<minecraft:planks>-/);
  fireEvent.contextMenu(reopenedTemplate, { clientX: 120, clientY: 80 });
  fireEvent.click(screen.getByLabelText('delete-draft-template'));
  await waitFor(() => expect(screen.queryByLabelText(/^draft-template-<minecraft:planks>-/)).toBeFalsy());
});

test('template refresh failures preserve cached drafts and report expired session without clearing editor state', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.doubleClick(await screen.findByLabelText('nei-item-<minecraft:planks>'));
  openRecipeActions();
  fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(() => expect(mockRecipeDraftTemplates.length).toBe(1));
  await screen.findByLabelText('draft-item-<minecraft:planks>');
  cleanup();

  mockRecipeDraftListStatus=401;
  const opened=render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  expect(await screen.findByText(/Сессия не подтверждена. Уже загруженные шаблоны/)).toBeTruthy();
  const item=await screen.findByLabelText('draft-item-<minecraft:planks>');
  fireEvent.click(item);
  const template=within(screen.getByLabelText('draft-template-list')).getByLabelText(/^draft-template-<minecraft:planks>-/);
  fireEvent.click(within(template).getByLabelText(/^edit-draft-template-/));
  expect(craftOutputRaw()).toBe('<minecraft:planks>');
  mockRecipeDraftListStatus=200;
  fireEvent.click(screen.getByRole('button',{name:'Повторить загрузку'}));
  await waitFor(()=>expect(screen.queryByText(/Сессия не подтверждена. Уже загруженные шаблоны/)).toBeNull());
  expect(craftOutputRaw()).toBe('<minecraft:planks>');
  expect(screen.getByLabelText('draft-template-list')).toBeTruthy();
  opened.unmount();

  mockRecipeDraftListStatus=401;
  const otherServer=render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="mobile" />);
  expect(await screen.findByText(/Сессия не подтверждена. Уже загруженные шаблоны/)).toBeTruthy();
  expect(screen.queryByLabelText('draft-item-<minecraft:planks>')).toBeNull();
  otherServer.unmount();
  render(<App authUser={moderatorUser} onLogout={vi.fn()} activeServerId="hitech" />);
  expect(await screen.findByText(/Сессия не подтверждена. Уже загруженные шаблоны/)).toBeTruthy();
  expect(screen.queryByLabelText('draft-item-<minecraft:planks>')).toBeNull();
});

test('draft workspace supports primary recipes and multi-selection for batch export', async () => {
  const recipe = (id: string, outputRaw: string, sourceText: string) => ({
    id,
    outputRaw,
    recipe: {
      recipe_uid: id,
      recipe_type: 'ct_shaped',
      binding_mode: 'soft',
      name: null,
      output: { raw: outputRaw },
      output_resolution: null,
      grid_w: 1,
      grid_h: 1,
      source: { kind: 'local_draft', path: `draft:${outputRaw}` },
      matrix: [[{ raw: null }]]
    },
    sourceText,
    createdByEmail: adminUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    name: `${outputRaw} ${id}`
  });

  mockRecipeDraftTemplates = [
    recipe('planks-primary', '<minecraft:planks>', 'recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);'),
    recipe('planks-alt', '<minecraft:planks>', 'recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);'),
    recipe('stick-only', '<minecraft:stick>', 'recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);')
  ];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  selectDesktopWorkspace('recipe');

  const planksItem = await screen.findByLabelText('draft-item-<minecraft:planks>');
  fireEvent.click(planksItem);
  expect(screen.getByLabelText('draft-template-primary-planks-primary')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('draft-template-select-planks-alt'));
  expect(screen.getByText('Отмечено: 2')).toBeTruthy();

  const stickItem = await screen.findByLabelText('draft-item-<minecraft:stick>');
  fireEvent.click(stickItem, { ctrlKey: true });
  expect(screen.getByLabelText('draft-selected-count').textContent).toContain('Выбрано: 2');
  const localDownload = URL.createObjectURL as unknown as ReturnType<typeof vi.fn>;
  const downloadCount = localDownload.mock.calls.length;
  fireEvent.click(screen.getByLabelText('draft-batch-download'));
  await waitFor(()=>expect(localDownload.mock.calls.length).toBe(downloadCount+1));
  const localBlob = localDownload.mock.lastCall?.[0] as Blob;
  expect(localBlob.type).toBe('application/octet-stream');
  const localSource = await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsText(localBlob);
  });
  expect(localSource).toContain('recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);');
  expect(localSource).toContain('recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);');
  expect(localSource).not.toContain('recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);');
  expect((global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.some(([url])=>url==='/api/admin/zs-cloud/files/upload')).toBe(false);
  mockDraftExportRemovals=1;
  fireEvent.click(screen.getByRole('button', { name: 'Добавить рецепты в облако' }));
  const dialog = await screen.findByRole('dialog', { name: 'draft-batch-cloud-save' });
  expect(within(dialog).getByText(/Подтверждённых сервером команд удаления: 1/)).toBeTruthy();
  fireEvent.change(within(dialog).getByLabelText('draft-batch-cloud-filename'), { target: { value: 'draft_batch.zs' } });
  const upload = within(dialog).getByRole('button', { name: 'Добавить в облако' }) as HTMLButtonElement;
  fireEvent.click(upload);
  expect(upload.disabled).toBe(true);
  fireEvent.submit(upload.form!);
  await waitFor(()=>expect((globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
    ([url]) => url === '/api/admin/zs-cloud/files/upload'
  )).toHaveLength(1));

  await waitFor(() => {
    const uploadCall = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === '/api/admin/zs-cloud/files/upload');
    expect(uploadCall).toBeTruthy();
    const body = JSON.parse(String(uploadCall?.[1]?.body ?? '{}'));
    expect(body.filename).toBe('draft_batch.zs');
    expect(body.mode).toBe('fail');
    expect(body.text.startsWith('recipes.removeShaped(')).toBe(true);
    expect(body.text).toContain('recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);');
    expect(body.text).toContain('recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);');
    expect(body.text).not.toContain('recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);');
  });
});

test('draft selection keeps NBT variants separate and uses the exact variant title', async () => {
  const exactRaw = '<examplemod:charged:1>.withTag({charge: 3.6E7, ea_module_admin: 1})';
  const otherVariantRaw = '<examplemod:charged:1>.withTag({charge: 7, ea_module_admin: 1})';
  const makeDraft = (id: string, outputRaw: string, name: string) => ({
    id,
    outputRaw,
    recipe: {
      recipe_uid: id,
      recipe_type: 'ct_shaped',
      binding_mode: 'soft',
      name: null,
      output: { raw: outputRaw },
      output_resolution: null,
      grid_w: 1,
      grid_h: 1,
      source: { kind: 'local_draft', path: `draft:${outputRaw}` },
      matrix: [[{ raw: null }]]
    },
    sourceText: `recipes.addShaped(${outputRaw}, [[<minecraft:stick>]]);`,
    createdByEmail: adminUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    name
  });

  mockRecipeDraftTemplates = [
    makeDraft('charged-exact', exactRaw, 'Старое общее имя #1'),
    makeDraft('charged-other', otherVariantRaw, 'Другая версия #2')
  ];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  selectDesktopWorkspace('recipe');
  fireEvent.click(await screen.findByLabelText(`draft-item-${exactRaw}`));

  const templateList = await screen.findByLabelText('draft-template-list');
  expect(within(templateList).getAllByRole('checkbox')).toHaveLength(1);
  expect(within(templateList).getByText('Charged item #1')).toBeTruthy();
  expect(within(templateList).queryByText('Другая версия #2')).toBeFalsy();
});

test('draft titles resolve the exact NBT variant when catalog item casing differs', async () => {
  const exactRaw = '<cubixdetector:earthdetector>.withTag({DetectorPower:3600,DetectorMaterial:"GOLD"})';
  const otherVariantRaw = '<cubixdetector:earthdetector>.withTag({DetectorPower:7200,DetectorMaterial:"DIAMOND"})';
  const originalFetch = global.fetch;
  global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === '/api/itempanel/catalog') {
      return Promise.resolve({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({
          entries: [
            { key: 'minecraft:stick', legacy_id: 280, meta: 0, has_nbt: false, display_ru: 'Палка', display_en: 'Stick', raw: '<minecraft:stick>', nbt_raw: null, has_icon: true, sources: ['csv', 'icon'] },
            { key: 'cubixdetector:earthdetector', legacy_id: 7159, meta: 0, has_nbt: true, display_ru: 'Железный Наземный Детектор', display_en: 'Iron Ground Detector', raw: '<CubixDetector:earthdetector>.withTag({DetectorPower:600,DetectorMaterial:"IRON"})', nbt_raw: '{DetectorPower:600,DetectorMaterial:"IRON"}', has_icon: false, sources: ['csv', 'nbt'] },
            { key: 'cubixdetector:earthdetector', legacy_id: 7159, meta: 0, has_nbt: true, display_ru: 'Золотой Наземный Детектор', display_en: 'Gold Ground Detector', raw: '<CubixDetector:earthdetector>.withTag({DetectorPower:3600,DetectorMaterial:"GOLD"})', nbt_raw: '{DetectorPower:3600,DetectorMaterial:"GOLD"}', has_icon: false, sources: ['csv', 'nbt'] }
          ],
          summary: { entries: 3, csv_entries: 3, snbt_rows: 2, nbt_entries: 2, merged_csv_exists: true }
        })
      }) as Promise<Response>;
    }
    return originalFetch(input, init);
  });

  const makeDraft = (id: string, outputRaw: string, name: string) => ({
    id,
    outputRaw,
    recipe: {
      recipe_uid: id,
      recipe_type: 'ct_shaped',
      binding_mode: 'soft',
      name: null,
      output: { raw: outputRaw },
      output_resolution: null,
      grid_w: 1,
      grid_h: 1,
      source: { kind: 'local_draft', path: `draft:${outputRaw}` },
      matrix: [[{ raw: null }]]
    },
    sourceText: `recipes.addShaped(${outputRaw}, [[<minecraft:stick>]]);`,
    createdByEmail: adminUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    name
  });

  mockRecipeDraftTemplates = [
    makeDraft('detector-gold', exactRaw, 'Железный Наземный Детектор #99'),
    makeDraft('detector-diamond', otherVariantRaw, 'Алмазный Наземный Детектор #100')
  ];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  selectDesktopWorkspace('recipe');
  fireEvent.click(await screen.findByLabelText(`draft-item-${exactRaw}`));

  const templateList = await screen.findByLabelText('draft-template-list');
  expect(within(templateList).getAllByRole('checkbox')).toHaveLength(1);
  expect(within(templateList).getByText('Золотой Наземный Детектор #99')).toBeTruthy();
  expect(within(templateList).queryByText('Алмазный Наземный Детектор #100')).toBeFalsy();

  const preview = screen.getByLabelText('draft-template-preview');
  expect(within(preview).getByText('Золотой Наземный Детектор #99')).toBeTruthy();
  expect(within(preview).queryByText('Железный Наземный Детектор #99')).toBeFalsy();

  fireEvent.change(within(preview).getByLabelText('cell-0-0'), { target: { value: '<minecraft:stick>' } });
  fireEvent.click(within(preview).getByLabelText('edit-selected-draft-template'));
  expect(craftOutputRaw()).toBe(exactRaw);
  // Preview and editor now coexist; check the editor cell, not the preview grid.
  expect((within(document.querySelector('.recipe-builder-grid') as HTMLElement).getByLabelText('cell-0-0') as HTMLInputElement).value).toBe('<minecraft:stick>');
  expect(screen.getByLabelText('draft-template-preview')).toBeTruthy();
  expect(screen.queryByText('CubixRecipes: ошибка интерфейса')).toBeFalsy();
});
test('admin can browse recipe draft templates created by moderators', async () => {
  mockRecipeDraftTemplates = [{
    id: 'moderator-template-1',
    outputRaw: '<minecraft:planks>',
    recipe: {
      recipe_uid: 'moderator-template-1',
      recipe_type: 'ct_shaped',
      binding_mode: 'soft',
      name: null,
      output: { raw: '<minecraft:planks>' },
      output_resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks' },
      grid_w: 1,
      grid_h: 1,
      source: { kind: 'local_draft', path: 'draft:<minecraft:planks>' },
      matrix: [[{ raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } }]]
    },
    sourceText: 'recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);',
    createdByEmail: moderatorUser.email,
    createdAt: 1770000000000,
    updatedAt: 1770000000000,
    name: 'Moderator planks template'
  }];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('recipe');
  fireEvent.click(await screen.findByLabelText('draft-item-<minecraft:planks>'));
  const template = await screen.findByLabelText('draft-template-<minecraft:planks>-moderator-template-1');

  expect(within(template).getByText(moderatorUser.email)).toBeTruthy();
});

test('draft item list can be grouped by author without combinations and duplicates', async () => {
  mockRecipeDraftTemplates = [
    {
      id: 'template-1',
      outputRaw: '<minecraft:planks>',
      recipe: {
        recipe_uid: 'template-1',
        recipe_type: 'ct_shaped',
        binding_mode: 'soft',
        name: null,
        output: { raw: '<minecraft:planks>' },
        output_resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks' },
        grid_w: 1,
        grid_h: 1,
        source: { kind: 'local_draft', path: 'draft:<minecraft:planks>' },
        matrix: [[{ raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } }]]
      },
      sourceText: 'recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);',
      createdByEmail: 'moderator@example.com',
      createdAt: 1770000000000,
      updatedAt: 1770000000000,
      name: 'Moderator planks template'
    },
    {
      id: 'template-2',
      outputRaw: '<minecraft:stick>',
      recipe: {
        recipe_uid: 'template-2',
        recipe_type: 'ct_shaped',
        binding_mode: 'soft',
        name: null,
        output: { raw: '<minecraft:stick>' },
        output_resolution: { display_name: 'Палка', icon_url: '/api/icons/stick' },
        grid_w: 1,
        grid_h: 1,
        source: { kind: 'local_draft', path: 'draft:<minecraft:stick>' },
        matrix: [[{ raw: '<minecraft:planks>', resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks', animated: false } }]]
      },
      sourceText: 'recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);',
      createdByEmail: 'root.user76@gmail.com',
      createdAt: 1770000000010,
      updatedAt: 1770000000010,
      name: 'Admin stick template'
    },
    {
      id: 'template-3',
      outputRaw: '<minecraft:planks>',
      recipe: {
        recipe_uid: 'template-3',
        recipe_type: 'ct_shaped',
        binding_mode: 'soft',
        name: null,
        output: { raw: '<minecraft:planks>' },
        output_resolution: { display_name: 'Дубовые доски', icon_url: '/api/icons/planks' },
        grid_w: 1,
        grid_h: 1,
        source: { kind: 'local_draft', path: 'draft:<minecraft:planks>' },
        matrix: [[{ raw: '<minecraft:stick>', resolution: { display_name: 'Палка', icon_url: '/api/icons/stick', animated: false } }]]
      },
      sourceText: 'recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);',
      createdByEmail: 'root.user76@gmail.com',
      createdAt: 1770000000020,
      updatedAt: 1770000000020,
      name: 'Admin planks template'
    }
  ];

  render(<App authUser={adminUser} onLogout={vi.fn()} />);

  selectDesktopWorkspace('recipe');

  const groupSelect = screen.getByLabelText('draft-item-group');
  fireEvent.change(groupSelect, { target: { value: 'author' } });

  expect(await screen.findByRole('button', { name: /moderator@example.com · .*Источник неизвестен/ })).toBeTruthy();
  expect(await screen.findByRole('button', { name: /root.user76@gmail.com · .*Источник неизвестен/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /,/ })).toBeFalsy();

  const groups = screen.getAllByRole('button', { name: /moderator@example\.com|root\.user76@gmail\.com/ });
  expect(groups.length).toBe(2);
});

test('draft source groups separate same output and MCP filter scopes preview, selection and cloud export', async()=>{
  const make=(id:string,outputRaw:string,sourceText:string,origin?:'mcp'|'manual'|'unknown')=>({
    id,outputRaw,origin,recipe:{recipe_uid:id,recipe_type:'ct_shaped',binding_mode:'soft',name:null,output:{raw:outputRaw},
      output_resolution:null,grid_w:1,grid_h:1,source:{kind:'local_draft',path:`draft:${outputRaw}`},matrix:[[{raw:null}]]},
    sourceText,createdByEmail:adminUser.email,createdAt:1770000000000,updatedAt:1770000000000,name:id
  });
  const raw='<minecraft:planks>';
  const manual='recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);';
  const mcp='recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);';
  const legacy='recipes.addShapeless(<minecraft:planks>, [<minecraft:stick>]);';
  mockRecipeDraftTemplates=[
    make('manual-planks',raw,manual,'manual'),
    make('mcp-planks',raw,mcp,'mcp'),
    make('legacy-planks',raw,legacy),
    make('manual-stick','<minecraft:stick>','recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);','manual')
  ];
  render(<App authUser={adminUser} onLogout={vi.fn()}/>);
  selectDesktopWorkspace('recipe');
  const sourceFilter=within(screen.getByRole('group',{name:'Источник черновиков'}));
  fireEvent.click(await screen.findByLabelText('draft-item-<minecraft:stick>'));
  fireEvent.click(screen.getByLabelText(`draft-item-${raw}`),{ctrlKey:true});
  expect(screen.getByLabelText('draft-selected-count').textContent).toContain('Выбрано: 2');
  fireEvent.click(screen.getByLabelText('draft-template-primary-mcp-planks'));
  fireEvent.click(screen.getByLabelText('draft-template-primary-manual-planks'));
  fireEvent.click(sourceFilter.getByRole('button',{name:'🤖 MCP'}));
  expect(await screen.findByLabelText(`draft-template-${raw}-mcp-planks`)).toBeTruthy();
  expect(screen.getByLabelText('draft-selected-count').textContent).toContain('Выбрано: 1');
  expect(screen.queryByLabelText('draft-item-<minecraft:stick>')).toBeNull();
  fireEvent.click(sourceFilter.getByRole('button',{name:'Все источники'}));
  const groupSelect=screen.getByLabelText('draft-item-group');
  fireEvent.change(groupSelect,{target:{value:'origin'}});
  const mcpGroup=within(screen.getByRole('group',{name:'🤖 MCP'}));
  const manualGroup=within(screen.getByRole('group',{name:'✍️ Вручную'}));
  const unknownGroup=within(screen.getByRole('group',{name:'❔ Источник неизвестен'}));
  expect(unknownGroup.getByLabelText(`draft-item-${raw}`)).toBeTruthy();
  expect(manualGroup.getByLabelText(`draft-item-${raw}`)).toBeTruthy();
  fireEvent.click(mcpGroup.getByLabelText(`draft-item-${raw}`));
  expect(sourceFilter.getByRole('button',{name:'🤖 MCP'}).getAttribute('aria-pressed')).toBe('true');
  expect(await screen.findByLabelText(`draft-template-${raw}-mcp-planks`)).toBeTruthy();
  expect(screen.queryByLabelText(`draft-template-${raw}-manual-planks`)).toBeNull();
  expect(screen.queryByLabelText(`draft-template-${raw}-legacy-planks`)).toBeNull();
  expect(screen.queryByLabelText('draft-item-<minecraft:stick>')).toBeNull();
  const current=screen.getByLabelText('draft-selected-count');
  expect(current.textContent).toContain('Выбрано: 1');
  fireEvent.click(screen.getByRole('button',{name:'Добавить рецепты в облако'}));
  const dialog=await screen.findByRole('dialog',{name:'draft-batch-cloud-save'});
  fireEvent.change(within(dialog).getByLabelText('draft-batch-cloud-filename'),{target:{value:'filtered_mcp.zs'}});
  fireEvent.click(within(dialog).getByRole('button',{name:'Добавить в облако'}));
  await waitFor(()=>{
    const call=(global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find(([url])=>url==='/api/admin/zs-cloud/files/upload');
    expect(call).toBeTruthy();
    const body=JSON.parse(String(call?.[1]?.body??'{}'));
    expect(body.mode).toBe('append');
    const text=body.text;
    expect(text).toContain(mcp);
    expect(text).not.toContain(manual);
    expect(text).not.toContain(legacy);
  });
});

test('NEI context menu can save a local custom item with a comment', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Custom item/ }));
  expect(screen.queryByRole('menuitem', { name: 'Выбрать custom item' })).toBeNull();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Локальный custom item' }));

  expect(screen.getByRole('dialog', { name: 'Редактор предмета' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('custom-item-name'), { target: { value: 'Разноцветные доски' } });
  fireEvent.change(screen.getByLabelText('custom-item-raw'), { target: { value: '<minecraft:planks:*>' } });
  fireEvent.change(screen.getByLabelText('custom-item-comment'), { target: { value: 'Для вариантов досок после вайпа' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить предмет' }));

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Редактор предмета' })).toBeFalsy());
  expect(window.localStorage.getItem('cubixrecipes:custom-items:v1:3f0a79b2')).toContain('Для вариантов досок после вайпа');
  const saveCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/items/custom' && init?.method === 'POST');
  expect(saveCalls.length).toBe(0);

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Custom item/ }));
  const pickerButton = await screen.findByRole('menuitem', { name: 'Выбрать custom item' }) as HTMLButtonElement;
  expect(pickerButton.disabled).toBe(false);
  fireEvent.click(pickerButton);
  const picker = screen.getByRole('menu', { name: 'Выбрать custom item' });
  expect(picker).toBeTruthy();
  expect(within(picker).getByRole('menuitem', { name: /Разноцветные доски/ })).toBeTruthy();
});

test('NEI context menu can save a backend custom item', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');

  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  fireEvent.click(await screen.findByRole('menuitem', { name: /^Custom item/ }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Backend custom item' }));

  fireEvent.change(screen.getByLabelText('custom-item-name'), { target: { value: 'Backend доски' } });
  fireEvent.change(screen.getByLabelText('custom-item-comment'), { target: { value: 'Нужно всем после обновления' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить предмет' }));

  await waitFor(() => {
    const saveCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/items/custom' && init?.method === 'POST');
    expect(saveCalls.length).toBeGreaterThan(0);
    expect(String(saveCalls[0][1]?.body)).toContain('Нужно всем после обновления');
  });
});

test('Ctrl right click edits the craft output item without saving a custom item', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const output = screen.getByLabelText('craft-output-slot');

  fireEvent.contextMenu(output, { ctrlKey: true, clientX: 120, clientY: 80 });
  expect(screen.getByRole('dialog', { name: 'Редактор предмета' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('custom-item-raw'), { target: { value: '<minecraft:stick>' } });
  fireEvent.click(screen.getByRole('button', { name: 'Применить к рецепту' }));

  await waitFor(() => expect(craftOutputRaw()).toBe('<minecraft:stick>'));
  const saveCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/items/custom' && init?.method === 'POST');
  expect(saveCalls.length).toBe(0);
});

test('R opens a recipe from a hovered craft-grid item and history can return', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'torch.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('torch.zs')).toBeTruthy();
  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });

  const firstCell = screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement;
  fireEvent.mouseEnter(firstCell);
  fireEvent.keyDown(window, { key: 'r' });

  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:planks>');
  });

  fireEvent.click(screen.getByLabelText('recipe-history-back'));

  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });
});

test('R opens a hovered NEI recipe even when search input keeps focus', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  enableHotkeyDebug();
  const search = screen.getByLabelText('nei-search') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'planks' } });

  const item = await screen.findByLabelText('nei-item-<minecraft:planks>');
  search.focus();
  fireEvent.mouseEnter(item);
  fireEvent.keyDown(search, { key: 'к', code: 'KeyR' });

  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:planks>');
  });
  expect(screen.getByLabelText('recipe-hotkey-debug')).toBeTruthy();
  expect(screen.getByText('keydown captured')).toBeTruthy();
});

test('craft board menu copies and pastes the craft body without replacing output', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const planksItem = await screen.findByLabelText('nei-item-<minecraft:planks>');
  fireEvent.mouseEnter(planksItem);
  fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });

  await waitFor(() => expect(craftOutputRaw()).toBe('<minecraft:planks>'));
  expect((screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement).dataset.itemRaw).toBe('<minecraft:stick>');

  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('copy-craft-body'));

  fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
  const exampleItem = await screen.findByLabelText('nei-item-<examplemod:item>');
  fireEvent.mouseEnter(exampleItem);
  fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
  await waitFor(() => expect(craftOutputRaw()?.toLowerCase()).toBe('<examplemod:item>'));
  expect((screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement).dataset.itemRaw).toBeUndefined();

  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('paste-craft-body'));

  await waitFor(() => expect(craftOutputRaw()?.toLowerCase()).toBe('<examplemod:item>'));
  expect((screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement).dataset.itemRaw).toBe('<minecraft:stick>');
});

test('R falls back to a local uploaded draft when backend search has no match', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  enableHotkeyDebug();
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = [
    'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);',
    'recipes.addShaped(<minecraft:stick>, [[<minecraft:planks>]]);'
  ].join('\n');
  const file = new File([source], 'local-drafts.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('local-drafts.zs')).toBeTruthy();
  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });

  const search = screen.getByLabelText('nei-search') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'stick' } });
  const item = await screen.findByLabelText('nei-item-<minecraft:stick>');
  fireEvent.mouseEnter(item);
  fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });

  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:stick>');
  });
  expect(screen.getByText('uploaded draft cache hit')).toBeTruthy();
  expect(screen.getByText('uploaded draft recipe applied')).toBeTruthy();
});

test('U opens paged recipe uses for a hovered craft-grid item', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:planks>]]);';
  const file = new File([source], 'torch.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('torch.zs')).toBeTruthy();
  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });

  const firstCell = screen.getByLabelText('craft-cell-0-0').closest('[data-craft-cell="true"]') as HTMLElement;
  fireEvent.mouseEnter(firstCell);
  fireEvent.keyDown(window, { key: 'г', code: 'KeyU' });

  const dialog = await screen.findByRole('dialog', { name: 'Использования предмета' });
  expect(dialog).toBeTruthy();
  expect(within(dialog).getByText('1/1')).toBeTruthy();
  await waitFor(() => {
    const usesCalls = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => url === '/api/recipes/uses');
    expect(String(usesCalls[0][1]?.body)).toContain('<minecraft:planks>');
  });
});

test('U includes local uploaded draft uses when backend search has no match', async () => {
  const { container } = render(<App authUser={adminUser} onLogout={vi.fn()} />);
  enableHotkeyDebug();
  const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
  const source = 'recipes.addShaped(<minecraft:torch>, [[<minecraft:stick>]]);';
  const file = new File([source], 'local-uses.zs', { type: 'text/plain' });
  Object.defineProperty(file, 'text', { value: vi.fn(async () => source) });

  fireEvent.change(fileInput, { target: { files: [file] } });
  expect(await screen.findByText('local-uses.zs')).toBeTruthy();
  await waitFor(() => {
    expect(craftOutputRaw()).toBe('<minecraft:torch>');
  });

  const search = screen.getByLabelText('nei-search') as HTMLInputElement;
  fireEvent.change(search, { target: { value: 'stick' } });
  const item = await screen.findByLabelText('nei-item-<minecraft:stick>');
  fireEvent.mouseEnter(item);
  fireEvent.keyDown(window, { key: 'u', code: 'KeyU' });

  const dialog = await screen.findByRole('dialog');
  expect(dialog).toBeTruthy();
  expect(within(dialog).getByText('1/1')).toBeTruthy();
  expect(screen.getByText('uploaded draft uses parsed')).toBeTruthy();
});

test('NEI starts collapsed, searches all mods and collapses after clearing', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const minecraft = await screen.findByTestId('nei-mod-minecraft');
  const example = await screen.findByTestId('nei-mod-examplemod');
  expect(screen.queryByLabelText('nei-pagination')).toBeNull();
  expect(screen.queryAllByLabelText(/^nei-item-/)).toHaveLength(0);
  fireEvent.click(minecraft);
  expect(screen.getByLabelText('nei-item-<minecraft:planks>')).toBeTruthy();
  expect(screen.queryByLabelText('nei-item-<examplemod:item>')).toBeNull();
  fireEvent.click(example);
  expect(screen.getByLabelText('nei-item-<examplemod:item>')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Свернуть всё' }));
  expect(screen.queryAllByLabelText(/^nei-item-/)).toHaveLength(0);
  fireEvent.click(minecraft);
  const search = screen.getByLabelText('nei-search');
  fireEvent.change(search, { target: { value: 'examplemod:item' } });
  expect(screen.getByLabelText('nei-pagination')).toBeTruthy();
  expect(screen.queryByTestId('nei-mod-minecraft')).toBeNull();
  expect(screen.getByLabelText('nei-item-<examplemod:item>')).toBeTruthy();
  fireEvent.change(search, { target: { value: '  ' } });
  expect(screen.getByTestId('nei-mod-minecraft').getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryAllByLabelText(/^nei-item-/)).toHaveLength(0);
});

test('NEI mod filter limits groups, supports empty selection, and persists per server', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  await screen.findByTestId('nei-mod-minecraft');

  fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
  const menu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
  fireEvent.click(within(menu).getByRole('button', { name: 'Только Examplemod' }));
  expect(screen.getByTestId('nei-mod-examplemod')).toBeTruthy();
  expect(screen.queryByTestId('nei-mod-minecraft')).toBeNull();

  const itemSearch = screen.getByLabelText('nei-search');
  fireEvent.change(itemSearch, { target: { value: 'planks' } });
  expect(screen.queryByLabelText('nei-item-<minecraft:planks>')).toBeNull();
  expect(screen.getByText('В выбранных модах предметы не найдены')).toBeTruthy();
  fireEvent.change(itemSearch, { target: { value: '' } });

  fireEvent.click(within(menu).getByRole('checkbox', { name: 'Examplemod' }));
  await waitFor(() => expect(screen.getAllByText('Моды не выбраны').length).toBeGreaterThanOrEqual(2));
  fireEvent.click(screen.getByRole('button', { name: 'Показать все моды' }));
  expect(screen.getByTestId('nei-mod-minecraft')).toBeTruthy();
  fireEvent.click(menu.querySelector('button.primary-button') as HTMLButtonElement);
  await new Promise((resolve) => window.setTimeout(resolve, 150));

  fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
  const selectedMenu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
  fireEvent.click(within(selectedMenu).getByRole('button', { name: 'Только Examplemod' }));
  fireEvent.click(selectedMenu.querySelector('button.primary-button') as HTMLButtonElement);
  await new Promise((resolve) => window.setTimeout(resolve, 150));
  cleanup();

  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  await screen.findByTestId('nei-mod-examplemod');
  expect(screen.queryByTestId('nei-mod-minecraft')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /Фильтр по модам/ }));
  const restoredMenu = screen.getByRole('dialog', { name: 'Фильтр по модам' });
  expect((within(restoredMenu).getByRole('checkbox', { name: 'Examplemod' }) as HTMLInputElement).checked).toBe(true);
  expect((within(restoredMenu).getByRole('checkbox', { name: 'Minecraft' }) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(restoredMenu.querySelector('button.primary-button') as HTMLButtonElement);
  await new Promise((resolve) => window.setTimeout(resolve, 150));
  cleanup();

  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="magic" />);
  await screen.findByTestId('nei-mod-minecraft');
  expect(screen.getByTestId('nei-mod-examplemod')).toBeTruthy();
});

test('hypercube mode opens six 3×3 workbench faces and returns to a regular grid', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  await screen.findByLabelText('craft-board-menu');
  fireEvent.click(screen.getByLabelText('craft-grid-18'));
  const board = document.querySelector('.recipe-craft-board.cube-board')!;
  expect(board.querySelectorAll('.grid-cell')).toHaveLength(54);
  expect((screen.getByLabelText('craft-binding-strict') as HTMLButtonElement).disabled).toBe(true);
  expect(document.querySelector('.recipe-builder-controls')).toBeNull();
  expect(document.querySelector('.mobile-craft-grid-size')).toBeNull();
  expect(board.querySelector('.cube-view-modes')).toBeNull();
  expect(board.querySelector('.craft-menu-grid-meta')).toBeTruthy();
  const menu=board.querySelector('.craft-board-menu') as HTMLDetailsElement;
  if(!menu.open) fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('Развёртка'));
  expect(board.querySelector('.cube-face-grid-net')).toBeTruthy();
  expect(board.querySelectorAll('.grid-cell')).toHaveLength(54);
  if(!menu.open) fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('3D-куб'));
  expect(board.querySelector('.cube-3d-preview')).toBeTruthy();
  expect(board.querySelectorAll('.grid-cell')).toHaveLength(54);
  fireEvent.click(screen.getByLabelText('craft-grid-3'));
  expect(document.querySelector('.recipe-craft-board')?.querySelectorAll('.grid-cell')).toHaveLength(9);
});

test('CubixCraft is selected in the same editor and uses the ordinary NEI with large slot quantities', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  await screen.findByLabelText('craft-board-menu');
  fireEvent.click(screen.getByLabelText('craft-grid--9'));
  const board = document.querySelector('.recipe-craft-board')!;
  expect(board.querySelectorAll('.grid-cell')).toHaveLength(81);
  expect(screen.getByLabelText('craft-mode-cubixcraft').getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByLabelText('cubixcraft-output-amount')).toBeTruthy();
  expect(screen.getByText('Сохранённые варианты CubixCraft')).toBeTruthy();
  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'examplemod' } });
  fireEvent.click(await screen.findByLabelText('nei-item-<examplemod:item>'));
  fireEvent.click(screen.getByLabelText('craft-cell-0-0'));
  fireEvent.click(await screen.findByLabelText('Количество 1,1'));
  const dialog = screen.getByRole('dialog',{ name: 'Количество предмета' });
  const quantity = within(dialog).getByRole('spinbutton');
  fireEvent.change(quantity, {target:{value:'10000001'}});
  fireEvent.keyDown(quantity, {key:'Enter'});
  await waitFor(()=>expect(screen.getByLabelText('Количество 1,1').textContent).toBe('×10000001'));
  const quantityVisibility = screen.getByLabelText('Показывать редакторы количества');
  fireEvent.click(quantityVisibility);
  expect(window.localStorage.getItem('cubixrecipes:craft-quantity-editors:v1')).toBe('false');
  expect(document.querySelector('.cell-quantity-badge.is-summary')?.textContent).toBe('×10000001');
  expect(document.querySelector('.cell-quantity-badge.is-summary')?.tagName).toBe('SPAN');
  fireEvent.click(quantityVisibility);
  expect(window.localStorage.getItem('cubixrecipes:craft-quantity-editors:v1')).toBe('true');
  expect(screen.getByLabelText('Количество 1,1').textContent).toBe('×10000001');
  fireEvent.click(screen.getByLabelText('craft-grid-9'));
  expect(screen.getByLabelText('craft-mode-shaped').getAttribute('aria-pressed')).toBe('true');
  expect(document.querySelector('.recipe-craft-board')?.querySelectorAll('.grid-cell')).toHaveLength(81);
});

test('repeated craft type switches never duplicate the CubixCraft variants panel or cost strip', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech" />);
  await screen.findByLabelText('craft-board-menu');
  for(let i=0;i<8;i++){
    fireEvent.click(screen.getByLabelText('craft-grid--9'));
    expect(screen.queryAllByText('Сохранённые варианты CubixCraft')).toHaveLength(1);
    expect(document.querySelectorAll('.recipe-cost-strip')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('craft-grid-3'));
    expect(screen.queryAllByText('Сохранённые варианты CubixCraft')).toHaveLength(0);
    expect(document.querySelectorAll('.recipe-cost-strip')).toHaveLength(1);
  }
});

test('CubixCraft direct mode and recipe parameters are available from the unified phone settings menu', async () => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 780 });
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  await screen.findByLabelText('craft-board-menu');
  fireEvent.click(screen.getByLabelText('craft-board-menu'));
  fireEvent.click(screen.getByLabelText('craft-grid--9'));
  expect(screen.getByLabelText('cubixcraft-output-amount')).toBeTruthy();
  expect(screen.getByLabelText('cubixcraft-recipe-group')).toBeTruthy();
  expect(document.querySelector('.recipe-craft-board')?.querySelectorAll('.grid-cell')).toHaveLength(81);
});


test('NEI item tooltip shows 64-item and exact tiny per-item minimums', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.change(await screen.findByLabelText('nei-search'), { target: { value: 'examplemod' } });
  await screen.findByLabelText('nei-item-<examplemod:item>');
  await waitFor(() => {
    expect(screen.getAllByText('Мин: 0,16 куб за 64 шт').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Мин: 0,0025 куб за 1 шт').length).toBeGreaterThan(0);
  });
});

test('NEI shows calculated price only when installed prices are absent', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const stick = await screen.findByLabelText('nei-item-<minecraft:stick>');
  await waitFor(() => expect(within(stick).getByText('Расчётная мин.: 0,1 куб + X за 1 шт')).toBeTruthy());
  expect(within(stick).queryByText(/за 64 шт/)).toBeNull();
  fireEvent.click(await screen.findByTestId('nei-mod-examplemod'));
  const example = await screen.findByLabelText('nei-item-<examplemod:item>');
  expect(within(example).getByText('Мин: 0,0025 куб за 1 шт')).toBeTruthy();
  expect(within(example).queryByText(/Расчётная мин\./)).toBeNull();
});

test('manual minimum price opens from NEI menu and saves a site-only proposal', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const item = await screen.findByLabelText('nei-item-<minecraft:stick>');
  await waitFor(() => expect(within(item).getByText('Расчётная мин.: 0,1 куб + X за 1 шт')).toBeTruthy());
  fireEvent.contextMenu(item, { clientX: 120, clientY: 80 });
  const priceAction = await screen.findByRole('menuitem', { name: /^Минимальная цена/ }) as HTMLButtonElement;
  await waitFor(() => expect(priceAction.disabled).toBe(false));
  fireEvent.click(priceAction);
  expect(document.querySelector('.nei-context-menu')).toBeFalsy();
  const dialog = within(await screen.findByRole('dialog', { name: 'Минимальная цена' }));
  expect(dialog.getByText('minecraft:stick')).toBeTruthy();
  expect(dialog.getByText(/Цена в игре не меняется/)).toBeTruthy();
  fireEvent.change(dialog.getByLabelText('Цена за 1 шт. (куб.)'), { target: { value: '0,75' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Сохранить цену' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Минимальная цена' })).toBeNull());
  const saves = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url, init]) => url === '/api/admin/manual-item-prices' && init?.method === 'POST');
  expect(saves).toHaveLength(1);
  expect(JSON.parse(String(saves[0][1].body))).toEqual({ registryName: 'minecraft:stick', meta: 0, nbt: null, flags: ['META'], price: 0.75, expected_revision: 0 });
  await waitFor(() => expect(within(item).getByText('Мин. (на сайте): 0,75 куб за 1 шт')).toBeTruthy());
  expect(within(item).queryByText(/Расчётная мин\./)).toBeNull();
});

test('ordinary tasks support emoji, checklist groups, fullscreen editor and nested tasks without a recipe', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  selectDesktopWorkspace('tasks');
  const board = await screen.findByLabelText('recipe-tasks-board');
  const panel = within(board.closest('.panel') as HTMLElement);
  fireEvent.click(panel.getByRole('button', { name: 'Новая задача' }));
  const create = within(await screen.findByRole('dialog', { name: 'Создание задачи' }));
  fireEvent.click(create.getByRole('button', {name:'Развернуть'}));
  expect(create.getByRole('button', {name:'Компактно'})).toBeTruthy();
  fireEvent.change(create.getByLabelText('Название'), {target:{value:'Обычная задача'}});
  fireEvent.click(create.getByRole('button', {name:'create-emoji'}));
  fireEvent.click(create.getByRole('button', {name:'Выбрать 🚀'}));
  fireEvent.click(create.getByRole('button', {name:'Добавить группу'}));
  fireEvent.change(create.getByLabelText('Название группы'), {target:{value:'Проверка'}});
  fireEvent.click(create.getByRole('button', {name:'Эмодзи группы 1'}));
  fireEvent.click(create.getByRole('button', {name:'Выбрать 🧪'}));
  fireEvent.click(create.getByRole('button', {name:'Добавить пункт'}));
  fireEvent.change(create.getByLabelText('Текст пункта'), {target:{value:'Проверить'}});
  fireEvent.click(create.getByRole('checkbox', {name:'Выполнено: Проверить'}));
  fireEvent.click(create.getByRole('button', {name:'Создать'}));
  await waitFor(()=>expect(mockRecipeTasks).toHaveLength(1));
  expect(mockRecipeTasks[0]).toMatchObject({title:'Обычная задача',itemRaw:'',emoji:'🚀',parentId:'',checklistGroups:[{title:'Проверка',emoji:'🧪',items:[{text:'Проверить',checked:true}]}]});
  const parent = await screen.findByLabelText('task-card-task-1');
  expect(within(parent).getByText('1/1')).toBeTruthy();
  fireEvent.click(parent);
  fireEvent.click(within(parent).getByRole('button',{name:'＋ Подзадача'}));
  const child = within(await screen.findByRole('dialog',{name:'Создание задачи'}));
  fireEvent.change(child.getByLabelText('Название'),{target:{value:'Подзадача'}});
  fireEvent.click(child.getByRole('button',{name:'Создать'}));
  await waitFor(()=>expect(mockRecipeTasks).toHaveLength(2));
  expect(mockRecipeTasks[0]).toMatchObject({title:'Подзадача',parentId:'task-1',itemRaw:''});
  expect(screen.queryByLabelText('task-card-task-2')).toBeFalsy();
  fireEvent.click(within(parent).getByRole('button',{name:'1 подзадач'}));
  expect(await screen.findByLabelText('task-card-task-2')).toBeTruthy();
  expect(screen.queryByLabelText('task-card-task-1')).toBeFalsy();
  fireEvent.click(screen.getByRole('button',{name:'← Все задачи'}));
  expect(await screen.findByLabelText('task-card-task-1')).toBeTruthy();
});

test('craft editor recalculates imported minimum price plus X as ingredients are placed', async () => {
  render(<App authUser={adminUser} onLogout={vi.fn()} />);
  const strip=await screen.findByRole('button',{name:'Стоимость крафта по минимальным ценам'});
  fireEvent.change(await screen.findByLabelText('nei-search'),{target:{value:'examplemod'}});
  fireEvent.click(await screen.findByLabelText('nei-item-<examplemod:item>'));
  fireEvent.click(screen.getByLabelText('craft-cell-0-0'));
  fireEvent.click(screen.getByLabelText('craft-cell-0-1'));
  await waitFor(()=>expect(strip.textContent).toContain('0,005 куб'));
  fireEvent.change(screen.getByLabelText('nei-search'),{target:{value:'minecraft:planks'}});
  fireEvent.click(await screen.findByLabelText('nei-item-<minecraft:planks>'));
  fireEvent.click(screen.getByLabelText('craft-cell-0-2'));
  await waitFor(()=>expect(strip.textContent).toContain('0,005 куб + X'));
  fireEvent.click(strip);
  expect(screen.getByRole('dialog',{name:'Расчёт стоимости рецепта'})).toBeTruthy();
});

test('NEI opens exact server wildcard recipe as unsaved copy, cancellation/history works, cloud save creates new recipe without overwrite',async()=>{
  mockServerRecipesEnabled=true;
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const ender=await screen.findByLabelText('nei-item-<minecraft:ender_chest>');
  await waitFor(()=>expect(within(ender).getByText('сервер')).toBeTruthy());
  const before=craftOutputRaw();
  vi.spyOn(window,'confirm').mockReturnValueOnce(false);
  fireEvent.mouseEnter(ender);
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  await waitFor(()=>expect(screen.getByText('Открытие серверного рецепта отменено.')).toBeTruthy());
  expect(craftOutputRaw()).toBe(before);
  expect(screen.queryByLabelText('Источник серверного рецепта')).toBeNull();
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  expect(await screen.findByLabelText('Источник серверного рецепта')).toBeTruthy();
  expect(craftOutputRaw()).toBe('<minecraft:ender_chest>');
  const cell=(r:number,c:number)=>(screen.getByLabelText(`craft-cell-${r}-${c}`).closest('[data-craft-cell="true"]') as HTMLElement).dataset.itemRaw;
  expect(cell(0,0)).toBe('<minecraft:obsidian:*>');
  expect(cell(1,1)).toBe('<minecraft:ender_eye>');
  expect(cell(2,2)).toBe('<minecraft:obsidian:*>');
  fireEvent.click(screen.getByLabelText('recipe-history-back'));
  expect(craftOutputRaw()).toBe(before);
  expect(screen.queryByLabelText('Источник серверного рецепта')).toBeNull();
  fireEvent.click(screen.getByLabelText('recipe-history-forward'));
  expect(screen.getByLabelText('Источник серверного рецепта')).toBeTruthy();
  const stick=await screen.findByLabelText('nei-item-<minecraft:stick>');
  fireEvent.click(stick);
  fireEvent.click(screen.getByLabelText('craft-cell-1-1'));
  expect(cell(1,1)).toBe('<minecraft:stick>');
  expect(screen.getByLabelText('Источник серверного рецепта')).toBeTruthy();
  openRecipeActions();fireEvent.click(screen.getByLabelText('save-cloud'));
  const dialog=await screen.findByRole('dialog',{name:'Сохранить рецепт в облако'});
  fireEvent.change(within(dialog).getByLabelText('cloud-save-filename'),{target:{value:'ender_copy.zs'}});
  fireEvent.click(within(dialog).getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(screen.queryByLabelText('Источник серверного рецепта')).toBeNull());
  const calls=(global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
  const create=calls.find(([url])=>url==='/api/recipes/create');
  const save=calls.find(([url])=>url==='/api/recipes/save-as');
  expect(create).toBeTruthy();
  expect(save).toBeTruthy();
  const body=JSON.parse(String(save?.[1]?.body??'{}'));
  expect(body.recipe_uid).toBe('created-recipe');
  expect(body.target_path).toBe('ender_copy.zs');
  expect(body.remove_template).toBeNull();
  expect(body.matrix[0][0]).toBe('<minecraft:obsidian:*>');
  expect(body.matrix[1][1]).toBe('<minecraft:stick>');
  expect(calls.filter(([url,init])=>String(url).startsWith('/api/server-recipes')&&init?.method!=='GET')).toHaveLength(0);
  expect(calls.some(([url])=>url==='/api/recipes/update')).toBe(false);
});

test('server-only unsupported recipe preserves current editor, no blank fabricated recipe',async()=>{
  mockServerRecipesEnabled=true;mockServerRecipeSupported=false;
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  const ender=await screen.findByLabelText('nei-item-<minecraft:ender_chest>');
  const before=craftOutputRaw();
  fireEvent.mouseEnter(ender);fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  expect(await screen.findByText(/Состав не поддерживается без потерь/)).toBeTruthy();
  expect(craftOutputRaw()).toBe(before);
  expect(screen.queryByLabelText('Источник серверного рецепта')).toBeNull();
});

test('saving a server copy to website drafts resets server provenance only after successful save',async()=>{
  mockServerRecipesEnabled=true;
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.mouseEnter(await screen.findByLabelText('nei-item-<minecraft:ender_chest>'));
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  expect(await screen.findByLabelText('Источник серверного рецепта')).toBeTruthy();
  openRecipeActions();fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(()=>expect(mockRecipeDraftTemplates).toHaveLength(1));
  await waitFor(()=>expect(screen.queryByLabelText('Источник серверного рецепта')).toBeNull());
  expect(mockRecipeDraftTemplates[0].origin).toBe('manual');
  expect(mockRecipeDraftTemplates[0].recipe.source.kind).toBe('local_draft');
  expect(mockRecipeDraftTemplates[0].sourceText).toContain('<minecraft:obsidian:*>');
  expect(mockRecipeDraftTemplates[0].sourceText).not.toContain('recipes.remove');
});

test('cloud recipe stays primary with server alternative available without preview until click',async()=>{
  mockServerRecipesEnabled=true;mockServerAlsoCloud=true;
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.mouseEnter(await screen.findByLabelText('nei-item-<minecraft:planks>'));
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  await waitFor(()=>expect(craftOutputRaw()).toBe('<minecraft:planks>'));
  expect(await screen.findByText('📡 Сервер: 1')).toBeTruthy();
  const calls=(global.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
  expect(calls.some(([url])=>String(url).startsWith('/api/server-recipes/editor-preview'))).toBe(false);
  fireEvent.click(screen.getByText('📡 Сервер: 1'));
  fireEvent.click(screen.getByRole('button',{name:/Открыть копию/}));
  expect(await screen.findByLabelText('Источник серверного рецепта')).toBeTruthy();
});

test('ordinary 1×2 cloud recipe displays square 2×2 while unmodified draft retains 1×2 source',async()=>{
  mockRectangularRecipe={rows:2,cols:1};
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.mouseEnter(await screen.findByLabelText('nei-item-<minecraft:planks>'));
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  await waitFor(()=>expect(craftOutputRaw()).toBe('<minecraft:planks>'));
  const board=document.querySelector('.recipe-craft-board.ordinary-board')!;
  expect(board.querySelectorAll('.grid-cell')).toHaveLength(4);
  expect(board.querySelector('.grid-wrap')?.getAttribute('data-grid-size')).toBe('2');
  expect(board.firstElementChild?.classList.contains('craft-board-menu')).toBe(true);
  expect(screen.getByLabelText('craft-grid-2').getAttribute('aria-pressed')).toBe('true');
  fireEvent.contextMenu(screen.getByLabelText('craft-cell-0-1'));
  openRecipeActions();fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(()=>expect(mockRecipeDraftTemplates).toHaveLength(1));
  expect(mockRecipeDraftTemplates[0].recipe).toMatchObject({grid_w:1,grid_h:2});
  expect(mockRecipeDraftTemplates[0].recipe.matrix.map((row:any[])=>row.map(cell=>cell.raw))).toEqual([['<minecraft:stick>'],['<minecraft:stick>']]);
});

test('ordinary 1×3 server recipe displays square 3×3 and only a padded-cell placement grows source',async()=>{
  mockServerRecipesEnabled=true;mockRectangularRecipe={rows:1,cols:3};
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(await screen.findByTestId('nei-mod-minecraft'));
  fireEvent.mouseEnter(await screen.findByLabelText('nei-item-<minecraft:ender_chest>'));
  fireEvent.keyDown(window,{key:'r',code:'KeyR'});
  expect(await screen.findByLabelText('Источник серверного рецепта')).toBeTruthy();
  expect(document.querySelector('.recipe-craft-board.ordinary-board')?.querySelectorAll('.grid-cell')).toHaveLength(9);
  const stick=await screen.findByLabelText('nei-item-<minecraft:stick>');
  fireEvent.click(stick);fireEvent.click(screen.getByLabelText('craft-cell-0-1'));
  openRecipeActions();fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(()=>expect(mockRecipeDraftTemplates).toHaveLength(1));
  expect(mockRecipeDraftTemplates[0].recipe).toMatchObject({grid_h:1,grid_w:3});
  expect(mockRecipeDraftTemplates[0].recipe.matrix[0].map((cell:any)=>cell.raw)).toEqual(['<minecraft:obsidian:*>','<minecraft:stick>','<minecraft:obsidian:*>']);
  if(!document.querySelector('.held-item-cursor'))fireEvent.click(stick);
  fireEvent.click(screen.getByLabelText('craft-cell-2-2'));
  openRecipeActions();fireEvent.click(screen.getByLabelText('save-draft-template'));
  await waitFor(()=>expect(mockRecipeDraftTemplates).toHaveLength(2));
  const square=mockRecipeDraftTemplates.find(x=>x.recipe.grid_h===3)!;
  expect(square.recipe.grid_w).toBe(3);
  expect(square.recipe.matrix.map((row:any[])=>row.map(cell=>cell.raw))).toEqual([['<minecraft:obsidian:*>','<minecraft:stick>','<minecraft:obsidian:*>'],[null,null,null],[null,null,'<minecraft:stick>']]);
});

test('Nick directory opens on desktop and phone, restores navigation and stops fetching after tab revocation',async()=>{
  const original=globalThis.fetch;
  const calls=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
    if(/^\/api\/nicks(?:\?|$)/.test(String(url)))return {ok:true,status:200,headers:new Headers({'content-type':'application/json'}),json:async()=>({items:[],count:0,has_more:false,next_cursor:null,total_matching:0})} as Response;
    return original(url,init);
  });
  vi.stubGlobal('fetch',calls);
  window.localStorage.setItem('active_server_id','hitech');
  const user={...defaultUser,permissions:['view','tab:editor','tab:nicks']};
  const isDirectory=(url:unknown)=>/^\/api\/nicks(?:\?|$)/.test(String(url));
  const first=render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  selectDesktopWorkspace('nicks');
  await waitFor(()=>expect(calls.mock.calls.some(([url])=>isDirectory(url))).toBe(true));
  expect(screen.queryByLabelText('debug-section-nickSettings')).toBeNull();
  selectDesktopWorkspace('editor');
  fireEvent.click(screen.getByLabelText('mobile-app-menu'));
  fireEvent.click(within(screen.getByLabelText('mobile-app-navigation')).getByRole('button',{name:'Ники'}));
  await waitFor(()=>expect(screen.getByTestId('workspace-tab-nicks').className).toContain('active'));
  fireEvent(window,new Event('pagehide'));
  expect(findLocalDraftPayload()?.state.workspaceTab).toBe('nicks');
  first.unmount();
  const resumed=render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  await waitFor(()=>expect(screen.getByTestId('workspace-tab-nicks').className).toContain('active'));
  resumed.unmount();
  calls.mockClear();
  render(<App authUser={{...user,permissions:['view','tab:editor','nicks:export']}} onLogout={vi.fn()} activeServerId="hitech"/>);
  await waitFor(()=>expect(screen.getByTestId('workspace-tab-editor').className).toContain('active'));
  expect(screen.queryByTestId('workspace-tab-nicks')).toBeNull();
  expect(calls.mock.calls.some(([url])=>isDirectory(url))).toBe(false);
});

test('global desktop search opens nested catalog tools and opens a setting without changing it',async()=>{
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));
  const box=screen.getByRole('textbox',{name:'Найти раздел или настройку'});
  fireEvent.change(box,{target:{value:'оредикт'}});
  // Russian synonym resolves actual submenu, not just its parent.
  fireEvent.change(box,{target:{value:'словарь руд'}});
  fireEvent.click(within(screen.getByRole('region',{name:'Результаты поиска'})).getByRole('button',{name:/OreDict/}));
  await waitFor(()=>expect(screen.getByText('Группы с несколькими вариантами')).toBeTruthy());
  fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));
  fireEvent.change(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{target:{value:'масштаб'}});
  fireEvent.keyDown(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{key:'Enter'});
  await waitFor(()=>expect(screen.getByRole('dialog',{name:'Настройки'})).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByLabelText('ui-scale'));
});
test('mobile global search opens accessible real tab and hides restricted targets',async()=>{
  const user={...defaultUser,permissions:['view','tab:editor','tab:nicks']};
  render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(screen.getByLabelText('mobile-app-menu'));
  const mobile=within(screen.getByLabelText('mobile-app-navigation'));
  const input=mobile.getByRole('textbox',{name:'Найти раздел или настройку'});
  fireEvent.change(input,{target:{value:'токен'}});
  expect(mobile.getByText('Ничего не найдено')).toBeTruthy();
  fireEvent.change(input,{target:{value:'никнейм'}});
  fireEvent.click(mobile.getByRole('button',{name:/Ники/}));
  await waitFor(()=>expect(screen.getByTestId('workspace-tab-nicks').className).toContain('active'));
  expect(screen.queryByLabelText('mobile-app-navigation')).toBeNull();
});

test('staff shop through actual App uses selected server NEI quote, saves exact 100 Cubix → 50 DC, and sends a request only',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  const raw='<minecraft:stone>', member='HiTech:fixture';
  let staff:any={revision:1,root:true,managed_servers:[],own:[member],members:[{id:member,nick:'Fixture',server:'HiTech',role:'Хелпер',source_role:'Хелпер',started:'2026-12-01',warnings:0,oral:0,plus:0,minus:0,balance:500,active:true,promotion_date:null,review_removal:false}],events:[],requests:[],items:[],settings:{mode:'sheet_to_site',write:{}},sync:null,source_ready:false,writer_ready:false};
  const original=globalThis.fetch;
  const mutations:any[]=[];
  vi.stubGlobal('fetch',vi.fn(async (input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(String(input),'https://fixture.invalid');
    const json=(data:unknown)=>new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
    if(url.pathname==='/api/itempanel/catalog')return json({entries:[{key:'minecraft:stone',canonical_key:'minecraft:stone',legacy_id:1,meta:0,has_nbt:false,display_ru:'Камень',display_en:'Stone',raw,nbt_raw:null,has_icon:false,sources:['csv']}],summary:{catalog_fingerprint:'staff-hitech'}});
    if(url.pathname==='/api/personnel')return json(staff);
    if(url.pathname==='/api/personnel/items/quote'){
      expect(url.searchParams.get('raw')).toBe(raw);
      expect(new Headers(init?.headers).get('X-Server-Id')).toBe('hitech');
      return json({raw,name:'Камень',registry_name:'minecraft:stone',meta:0,nbt:null,server_id:'hitech',cubix_price:100,price_dc:50,price_revision:1,price_updated_at:null,status:'exact'});
    }
    if(url.pathname==='/api/personnel/change'){
      const payload=JSON.parse(String(init?.body));mutations.push(payload);
      if(payload.op==='item')staff={...staff,revision:2,items:[{...payload.value,id:'shop-fixture'}]};
      else if(payload.op==='request')staff={...staff,revision:3,requests:[{id:'r-fixture',member_id:member,kind:'purchase',description:'Камень',status:'pending',created:'2026-12-28',decision:'',cost_dc:50,quantity:1,item_id:'shop-fixture',item_name:'Камень'}]};
      return json(staff);
    }
    return original(input,init);
  }));
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  selectDesktopWorkspace('staff');
  await screen.findByText('Fixture');
  fireEvent.click(screen.getByRole('button',{name:'Предметы'}));
  fireEvent.click(screen.getByRole('button',{name:/Добавить товар/}));
  fireEvent.click(screen.getByRole('button',{name:/Предмет NEI/}));
  await waitFor(()=>expect((screen.getByRole('button',{name:'Выбрать из NEI'}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Выбрать из NEI'}));
  fireEvent.click(await screen.findByRole('button',{name:/Камень/}));
  await waitFor(()=>expect((screen.getByRole('button',{name:'Сохранить'}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:'Сохранить'}));
  await waitFor(()=>expect(mutations[0]).toMatchObject({op:'item',revision:1,value:{raw,kind:'nei',server_id:'hitech',price_source:'cubix',price:50}}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Заявка'})).toBeTruthy());
  fireEvent.click(screen.getByRole('button',{name:'Заявка'}));
  await waitFor(()=>expect((screen.getByRole('button',{name:/Отправить заявку|Сохранить/}) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button',{name:/Отправить заявку|Сохранить/}));
  await waitFor(()=>expect(mutations[1]).toMatchObject({op:'request',revision:2,value:{member_id:member,kind:'purchase',item_id:'shop-fixture',quantity:1}}));
  expect(mutations.map(m=>m.op)).toEqual(['item','request']);
});


test('settings shortcuts and search lead to relocated technical preferences with no permission or data changes',async()=>{
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(screen.getByRole('button',{name:'Настройки'}));
  const dialog=screen.getByRole('dialog',{name:'Настройки'});
  fireEvent.click(within(dialog).getByRole('button',{name:/Иконки Профили/}));
  expect(screen.queryByRole('dialog',{name:'Настройки'})).toBeNull();
  expect(screen.getByLabelText('icon-settings-panel')).toBeTruthy();
  const gear=screen.getByLabelText('icon-settings-enabled') as HTMLInputElement;
  fireEvent.click(gear);expect(gear.checked).toBe(true);
  expect(window.localStorage.getItem('cubixrecipes_icon_settings_enabled')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));
  fireEvent.change(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{target:{value:'режим отладки'}});
  fireEvent.keyDown(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{key:'Enter'});
  await waitFor(()=>expect(screen.getByLabelText('hotkey-debug-enabled')).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByLabelText('hotkey-debug-enabled'));
  expect(screen.queryByRole('dialog',{name:'Настройки'})).toBeNull();
});
test('custom role without technical tab retains existing settings capability but no technical navigation',()=>{
  const user={...defaultUser,permissions:['view','tab:editor','settings:manage']};
  render(<App authUser={user} onLogout={vi.fn()} activeServerId="hitech"/>);
  fireEvent.click(screen.getByRole('button',{name:'Настройки'}));
  const dialog=screen.getByRole('dialog',{name:'Настройки'});
  expect(within(dialog).queryByRole('button',{name:/Отладка Журнал/})).toBeNull();
  fireEvent.click(within(dialog).getByRole('button',{name:/Дополнительные параметры/}));
  expect(within(dialog).getByLabelText('hotkey-debug-enabled')).toBeTruthy();
  expect(within(dialog).getByLabelText('icon-settings-enabled')).toBeTruthy();
  expect(screen.queryByTestId('workspace-tab-technical')).toBeNull();
});

test('owner maintenance moved out of routine Staff settings, global search opens only requested technical tool',async()=>{
  const original=globalThis.fetch;
  const privateCalls:string[]=[];
  globalThis.fetch=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    const path=new URL(String(input),'https://local.test').pathname;
    if(path==='/api/personnel')return Promise.resolve(new Response(JSON.stringify({revision:1,root:true,managed_servers:[],own:[],members:[],events:[],requests:[],items:[],settings:{mode:'sheet_to_site',write:{role:false,started:false,discipline:false,plus:false,minus:false,balance:false,logs:false}},sync:null,source_ready:true,writer_ready:false}),{status:200,headers:{'Content-Type':'application/json'}}));
    if(path==='/api/personnel/telegram/archive/status'){privateCalls.push(path);return Promise.resolve(new Response(JSON.stringify({archives:[],migration_enabled:false}),{status:200,headers:{'Content-Type':'application/json'}}));}
    if(path.includes('/api/personnel/telegram/')&&!path.endsWith('/link/status'))privateCalls.push(path);
    return original(input,init);
  });
  try{
    render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId='hitech'/>);
    selectDesktopWorkspace('staff');const nav=await screen.findByRole('navigation',{name:'Персонал'});fireEvent.click(within(nav).getByRole('button',{name:'Настройки'}));
    expect(screen.getByRole('heading',{name:'Синхронизация'})).toBeTruthy();expect(screen.queryByRole('heading',{name:'Прямое чтение таблицы'})).toBeNull();expect(screen.queryByRole('heading',{name:'Старые привязки Telegram'})).toBeNull();expect(screen.queryByRole('heading',{name:'Полный архив Telegram'})).toBeNull();expect(screen.queryByRole('heading',{name:'Защита данных'})).toBeNull();
    fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));fireEvent.change(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{target:{value:'полный архив telegram'}});fireEvent.keyDown(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{key:'Enter'});
    await screen.findByRole('button',{name:'Загрузить архивы'});expect(screen.getByLabelText('Интеграции персонала')).toBeTruthy();expect(screen.queryByRole('button',{name:'Проверить прямое чтение таблицы'})).toBeNull();expect(privateCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button',{name:'Загрузить архивы'}));await screen.findByText('Приём архива отключён');expect(privateCalls).toEqual(['/api/personnel/telegram/archive/status']);
    const diag=screen.getByRole('navigation',{name:'Диагностика'});fireEvent.click(within(diag).getByRole('button',{name:'Состояние'}));fireEvent.click(within(diag).getByRole('button',{name:'Персонал'}));expect(await screen.findByRole('button',{name:/Полный архив Telegram Контрольные/})).toBeTruthy();expect(screen.queryByRole('button',{name:'Загрузить архивы'})).toBeNull();
  }finally{globalThis.fetch=original;}
});
test('nonroot technical admin cannot see or search owner-only Staff maintenance',async()=>{
  render(<App authUser={{...adminUser,is_root_admin:false}} onLogout={vi.fn()} activeServerId='hitech'/>);
  selectDesktopWorkspace('technical');fireEvent.click(screen.getByLabelText('debug-section-overview'));
  expect(within(screen.getByRole('navigation',{name:'Диагностика'})).queryByRole('button',{name:'Персонал'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Поиск по приложению'}));fireEvent.change(screen.getByRole('textbox',{name:'Найти раздел или настройку'}),{target:{value:'полный архив telegram'}});
  expect(screen.getByText('Ничего не найдено')).toBeTruthy();expect(screen.queryByLabelText('Интеграции персонала')).toBeNull();
});


test('conditional draft menu dedup keeps actual integrated controls and unsaved craft, search focuses draft region',async()=>{
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId='hitech'/>);
  expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();expect(screen.getByLabelText('draft-item-search')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('cell-0-0'),{target:{value:'<minecraft:stone>'}});
  const before=(screen.getByLabelText('cell-0-0') as HTMLInputElement).value;
  selectDesktopWorkspace('recipe');
  expect(screen.getByTestId('workspace-tab-editor').className).toContain('active');await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText('draft-item-search')));
  expect((screen.getByLabelText('cell-0-0') as HTMLInputElement).value).toBe(before);
  expect(screen.getByLabelText('draft-multiselect-toggle')).toBeTruthy();expect(screen.getByLabelText('Источник черновиков')).toBeTruthy();
});
test('custom draft-only and read-only roles retain standalone entry and backend visibility rights',async()=>{
  const raw='<minecraft:planks>';mockRecipeDraftTemplates=[{id:'viewer-draft',outputRaw:raw,name:'Read-only fixture',sourceText:'recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);',createdByEmail:defaultUser.email,createdAt:1770000000000,updatedAt:1770000000000,recipe:{recipe_uid:'viewer-draft',recipe_type:'ct_shaped',binding_mode:'soft',name:null,output:{raw},output_resolution:null,grid_w:1,grid_h:1,source:{kind:'local_draft',path:'draft:fixture'},matrix:[[{raw:'<minecraft:stone>'}]]}}];
  const viewer={...defaultUser,permissions:['view','tab:recipe']};const readOnly=render(<App authUser={viewer} onLogout={vi.fn()} activeServerId='hitech'/>);expect(screen.getByTestId('workspace-tab-recipe').getAttribute('aria-label')).toBe('Крафты');expect(screen.queryByTestId('workspace-tab-editor')).toBeNull();expect(await screen.findByRole('heading',{name:'Только просмотр'})).toBeTruthy();expect(await screen.findByText('Read-only fixture')).toBeTruthy();readOnly.unmount();
  const creator={...moderatorUser,permissions:['view','tab:recipe','templates:create']};render(<App authUser={creator} onLogout={vi.fn()} activeServerId='hitech'/>);expect(screen.getByTestId('workspace-tab-recipe').getAttribute('aria-label')).toBe('Крафты');expect(screen.queryByTestId('workspace-tab-editor')).toBeNull();expect(await screen.findByLabelText('draft-item-search')).toBeTruthy();expect(screen.queryByRole('heading',{name:'Только просмотр'})).toBeNull();
});
test('role with both tabs but no templates:create retains unique readonly draft route',async()=>{
  render(<App authUser={{...defaultUser,permissions:['view','tab:editor','tab:recipe']}} onLogout={vi.fn()} activeServerId='hitech'/>);
  expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();expect(screen.getByRole('navigation',{name:'Разделы крафтов'})).toBeTruthy();selectDesktopWorkspace('recipe');expect(await screen.findByRole('heading',{name:'Только просмотр'})).toBeTruthy();expect(screen.getByTestId('workspace-tab-editor').className).toContain('active');fireEvent.click(within(screen.getByRole('navigation',{name:'Разделы крафтов'})).getByRole('button',{name:'Редактор'}));expect(screen.getByLabelText('cell-0-0')).toBeTruthy();
});
test('legacy URL and stored recipe workspace redirect to integrated draft focus without changing permissions',async()=>{
  window.history.replaceState({},'','/?workspace=recipe');
  let view=render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId='hitech'/>);
  expect(screen.getByTestId('workspace-tab-editor').className).toContain('active');expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText('draft-item-search')));expect(window.location.search).toBe('');
  fireEvent(window,new Event('pagehide'));let key='';for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith('cubixrecipes:local-draft:v1:'))key=k;}
  expect(key).not.toBe('');view.unmount();const payload=JSON.parse(localStorage.getItem(key)!);payload.state.workspaceTab='recipe';const raw=JSON.stringify(payload.state);let hash=2166136261;for(let i=0;i<raw.length;i++){hash^=raw.charCodeAt(i);hash=Math.imul(hash,16777619);}payload.craftHash=(hash>>>0).toString(16).padStart(8,'0');localStorage.setItem(key,JSON.stringify(payload));
  view=render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId='hitech'/>);expect(screen.getByTestId('workspace-tab-editor').className).toContain('active');await waitFor(()=>expect(document.activeElement).toBe(screen.getByLabelText('draft-item-search')));
  view.unmount();window.history.replaceState({},'','/?workspace=recipe');render(<App authUser={{...defaultUser,permissions:['view','tab:editor']}} onLogout={vi.fn()} activeServerId='hitech'/>);expect(screen.queryByTestId('workspace-tab-recipe')).toBeNull();expect(screen.queryByLabelText('draft-item-search')).toBeNull();
});

test('readonly draft export respects the existing scoped permission and exact backend revision',async()=>{
  const raw='<minecraft:planks>';mockRecipeDraftTemplates=[{id:'viewer-export',outputRaw:raw,name:'Export fixture',sourceText:'recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);',createdByEmail:defaultUser.email,createdAt:1770000000000,updatedAt:1770000000010,recipe:{recipe_uid:'viewer-export',recipe_type:'ct_shaped',binding_mode:'soft',name:null,output:{raw},output_resolution:null,grid_w:1,grid_h:1,source:{kind:'local_draft',path:'draft:fixture'},matrix:[[{raw:'<minecraft:stone>'}]]}}];
  const denied=render(<App authUser={{...defaultUser,permissions:['view','tab:recipe']}} onLogout={vi.fn()} activeServerId='hitech'/>);await screen.findByText('Export fixture');expect(screen.queryByRole('button',{name:'Скачать .zs'})).toBeNull();denied.unmount();
  render(<App authUser={{...defaultUser,permissions:['view','tab:recipe','files:download']}} onLogout={vi.fn()} activeServerId='hitech'/>);await screen.findByText('Export fixture');expect(screen.queryByTestId('workspace-tab-editor')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Скачать .zs'}));
  const fetchCalls=(globalThis.fetch as unknown as ReturnType<typeof vi.fn>);await waitFor(()=>expect(fetchCalls.mock.calls.some(([url,init])=>url==='/api/recipe-drafts/templates/export'&&init?.method==='POST')).toBe(true));const call=fetchCalls.mock.calls.find(([url])=>url==='/api/recipe-drafts/templates/export');expect(JSON.parse(String(call?.[1]?.body)).drafts).toEqual([{id:'viewer-export',expected_updated_at:1770000000010}]);await waitFor(()=>expect(URL.createObjectURL).toHaveBeenCalled());
});

test('actual draft cards show different authoritative input estimates without extra price requests or changed actions',async()=>{
  const output='<minecraft:planks>';const make=(id:string,type:string,matrix:string[][],amount=1)=>({id,outputRaw:output,name:id,createdAt:1770000000000,updatedAt:1770000000000,createdByEmail:adminUser.email,sourceText:'recipes.addShaped(<minecraft:planks>, [[<minecraft:stick>]]);',origin:'mcp' as const,recipe:{recipe_uid:id,recipe_type:type,binding_mode:'soft',name:null,output:{raw:output},output_resolution:null,output_amount:amount,grid_w:matrix[0].length,grid_h:matrix.length,source:{kind:'local_draft',path:'draft:'+id},matrix:matrix.map(row=>row.map(raw=>({raw})))}});
  mockRecipeDraftTemplates=[make('Variant A','hypercube',[['<examplemod:item> * 400']]),make('Variant B','ct_shaped',[['<minecraft:stick>']]),make('Variant C','ct_shaped',[['<examplemod:item>','<examplemod:item>']],4)];
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId='hitech'/>);selectDesktopWorkspace('recipe');fireEvent.click(await screen.findByLabelText('draft-item-'+output));const a=await screen.findByLabelText('draft-cost-Variant A'),b=await screen.findByLabelText('draft-cost-Variant B'),c=await screen.findByLabelText('draft-cost-Variant C');
  await waitFor(()=>expect(a.textContent).toContain('1 куб'));await waitFor(()=>expect(b.textContent).toContain('0,1 куб + X'));expect(c.textContent).toContain('0,005 куб');expect(c.textContent).toContain('0,00125 куб / шт.');
  const calls=()=> (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url])=>['/api/item-prices','/api/manual-item-prices','/api/item-prices/derived'].includes(String(url))).length;
  const before=calls();fireEvent.click(screen.getByLabelText('draft-template-'+output+'-Variant B'));fireEvent.click(screen.getByLabelText('draft-template-select-Variant B'));expect(screen.getByLabelText('draft-template-primary-Variant A')).toBeTruthy();expect(screen.getByLabelText('edit-draft-template-Variant C')).toBeTruthy();expect(calls()).toBe(before);
});

test('draft folders and reversible archive scope exact variants in the actual App',async()=>{
  const raw='<minecraft:planks>';
  const make=(id:string,folder:string)=>({id,outputRaw:raw,folder,origin:'manual',recipe:{recipe_uid:id,recipe_type:'ct_shaped',binding_mode:'soft',name:null,output:{raw},output_resolution:null,grid_w:1,grid_h:1,source:{kind:'local_draft',path:`draft:${raw}`},matrix:[[{raw:'<minecraft:stone>'}]]},sourceText:'recipes.addShaped(<minecraft:planks>, [[<minecraft:stone>]]);',createdByEmail:adminUser.email,createdAt:1770000000000,updatedAt:1770000000000,name:id});
  mockRecipeDraftTemplates=[make('first','Next wipe'),make('second','Legacy')];
  render(<App authUser={adminUser} onLogout={vi.fn()} activeServerId="hitech"/>);
  selectDesktopWorkspace('recipe');
  await screen.findByLabelText(`draft-item-${raw}`);
  fireEvent.change(screen.getByLabelText('Папка черновика'),{target:{value:JSON.stringify('Next wipe')}});
  fireEvent.click(await screen.findByLabelText(`draft-item-${raw}`));
  expect(await screen.findByLabelText(`draft-template-${raw}-first`)).toBeTruthy();
  expect(screen.queryByLabelText(`draft-template-${raw}-second`)).toBeNull();
  const actions=within(screen.getByLabelText('Организация выбранного рецепта'));
  fireEvent.click(actions.getByRole('button',{name:/В папку/}));
  fireEvent.change(actions.getByLabelText('Название папки'),{target:{value:'Review'}});
  fireEvent.click(actions.getByRole('button',{name:'Подтвердить'}));
  await waitFor(()=>expect(mockRecipeDraftTemplates.find(d=>d.id==='first').folder).toBe('Review'));
  fireEvent.change(screen.getByLabelText('Папка черновика'),{target:{value:JSON.stringify('Review')}});
  fireEvent.click(await screen.findByLabelText(`draft-item-${raw}`));
  const now=within(await screen.findByLabelText('Организация выбранного рецепта'));
  fireEvent.click(now.getByRole('button',{name:/В архив/}));fireEvent.click(now.getByRole('button',{name:'Подтвердить'}));
  await waitFor(()=>expect(mockRecipeDraftTemplates.find(d=>d.id==='first').archivedAt).toBeTruthy());
  expect(mockRecipeDraftTemplates.find(d=>d.id==='second').archivedAt).toBeFalsy();
  fireEvent.click(screen.getByRole('button',{name:/Архив 1/}));
  fireEvent.click(await screen.findByLabelText(`draft-item-${raw}`));
  expect(await screen.findByLabelText(`draft-template-${raw}-first`)).toBeTruthy();
  expect(screen.queryByLabelText('draft-detail-cloud')).toBeNull();
  expect((screen.getByLabelText('edit-selected-draft-template') as HTMLButtonElement).disabled).toBe(true);
  const archive=within(screen.getByLabelText('Организация выбранного рецепта'));
  fireEvent.click(archive.getByRole('button',{name:/Восстановить/}));fireEvent.click(archive.getByRole('button',{name:'Подтвердить'}));
  await waitFor(()=>expect(mockRecipeDraftTemplates.find(d=>d.id==='first').archivedAt).toBeNull());
  fireEvent.click(screen.getByRole('button',{name:/Активные 2/}));
  fireEvent.click(await screen.findByLabelText(`draft-item-${raw}`));
  expect(await screen.findByLabelText(`draft-template-${raw}-first`)).toBeTruthy();
  expect(screen.getByLabelText(`draft-template-${raw}-second`)).toBeTruthy();
});
