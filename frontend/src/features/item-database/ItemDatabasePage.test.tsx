import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ItemDatabasePage } from './ItemDatabasePage';
import { getItemCatalog, searchItemIntelligence, getBasicEnrichmentStatus } from '../../services/api';
import type { ResourceCatalogItem, ResourceModProfile, ResourceProfile, ResourceProgression } from '../../services/api/resourceCatalog';

vi.mock('../../services/api', () => ({
  getItemCatalog: vi.fn(async () => ({ entries: [] })),
  getItemIntelligenceSummary: async () => ({ items_total: 0 }),
  getItemIntelligenceSchema: async () => ({ groups: [] }),
  getItemPanelAtlas: async () => null,
  getModIconAtlasManifest: async () => null,
  getAtlasV2Index: async () => null,
  getBasicEnrichmentStatus: vi.fn(async () => null),
  searchItemIntelligence: vi.fn(async () => ({ items: [], total: 0, has_more: false })),
  getItemIntelligenceMods: async () => ({ mods: [] }),
  catalogBootstrapPending: () => false
}));
const early: ResourceProgression = {revision:0,manual:false,automatic_stage:1,stage:1,stage_id:'start',label:'Старт',confidence:'high',confidence_score:0.9,reasons:['Базовый материал'],limitations:['Не учитывает все крафты']};
const late: ResourceProgression = {revision:0,manual:false,automatic_stage:5,stage:5,stage_id:'late',label:'Позднее развитие',confidence:'medium',confidence_score:0.62,reasons:['Технологическая пластина'],limitations:['Рецепты не полностью индексированы']};
const unknownStage: ResourceProgression = {revision:0,manual:false,automatic_stage:0,stage:0,stage_id:'unknown',label:'Неизвестно',confidence:'unknown',confidence_score:null,reasons:[],limitations:[]};
const base: ResourceCatalogItem = { raw: '<minecraft:stick>', name: 'Палка', display_ru: 'Палка', display_en: 'Stick', mod: 'minecraft', meta: 0, tags: ['wood'], category: 'component', has_icon: false, icon_url: null, progression:early };
const second: ResourceCatalogItem = { ...base, raw: '<minecraft:planks>', name: 'Доски', display_ru: 'Доски', progression:unknownStage };
const tech: ResourceCatalogItem = { ...base, raw: '<ic2addon:plate>', name: 'Техническая пластина', mod: 'ic2addon', progression:late };
const modProfile = (id: string): ResourceModProfile => id === 'minecraft' ? {id,domain:'vanilla',family:'minecraft',relation:'base',parent_mods:[],related_mods:[],source:'curated'} : id === 'ic2addon' ? {id,domain:'technology',family:'ic2',relation:'addon',parent_mods:['IC2'],related_mods:['GregTech'],source:'curated'} : {id,domain:null,family:null,relation:'unknown',parent_mods:[],related_mods:[],source:'unknown'};
const mobile: ResourceCatalogItem = { ...base, raw: '<mobile:item>', name: 'Мобильный предмет', mod: 'mobile', progression:undefined };
let storedTags: string[];
let progressionOverrides: Map<string, ResourceProgression>;
const currentItem = (item:ResourceCatalogItem):ResourceCatalogItem => ({...item,progression:progressionOverrides.get(item.raw) ?? item.progression});
function profileFor(item: ResourceCatalogItem, revision = 0): ResourceProfile {
  return {
    item: { ...item, registry: item.raw.slice(1,-1), ore_groups: [], mod_profile: modProfile(item.mod) },
    global: { progression:item.progression, category: item.category, material: null, form: null, colors: [], roles: [], tags: storedTags, purpose: null, rarity: null, provenance: {}, accessibility: {tier:'craftable_and_ingredient',source:'indexed_recipe_graph'}, vector: {'material:wood': 2}, ...(item.raw === second.raw ? { appearance: {source:'nei_icon_exact',palette:[{color:'brown',shade:'dark_brown',hex:'#805020',share:0.7}]} } : item.raw===mobile.raw ? {appearance:{source:'nei_icon_fallback',palette:[{color:'blue',shade:'dark_blue',hex:'#1450aa',share:0.6}]}} : {}) },
    local: { price: { status: item.raw === base.raw ? 'unknown' : 'derived_partial', price: item.raw === base.raw ? null : 1.5 }, recipe_counts: { produced: 1, used: 2 },
      produced_by: [{ uid: 'r1', raw: item.raw, name: item.name, recipe_type: 'shaped', station: 'crafting' }], used_in: [], notes: null },
    annotation: { revision, tags: storedTags, purpose: null, local_notes: null, rarity: null, color: null, form: null }
  };
}
const respond = (value: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => value } as Response);
let fetcher: ReturnType<typeof vi.fn>;
function mockResourceCall(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new URL(String(input), 'https://test.example');
  const server = new Headers(init?.headers).get('X-Server-Id');
  if (request.pathname === '/api/resource-catalog') {
    const q = request.searchParams.get('q') || '';
    const mod = request.searchParams.get('mod') || '';
    const tag = request.searchParams.get('tag') || '';
    const domain = request.searchParams.get('domain') || '';
    const family = request.searchParams.get('family') || '';
    const stage = request.searchParams.get('stage');
    const offset = Number(request.searchParams.get('offset')) || 0;
    const items = (server === 'mobile' ? [mobile] : [base,second,tech]).map(currentItem).filter(item => item.name.includes(q) && (!mod || item.mod === mod) && (!tag || storedTags.includes(tag)) && (!domain || modProfile(item.mod).domain === domain) && (!family || modProfile(item.mod).family === family) && (stage===null || (item.progression?.stage ?? 0)===Number(stage)));
    return respond({ total: q || mod || tag || domain || family || stage!==null ? items.length : 220, progression_counts:{'0':1,'1':1,'5':1}, offset, limit: 100, items,
      mods: [{ ...modProfile('minecraft'), count: 2 }, { ...modProfile('mobile'), count: 1 }, { ...modProfile('ic2addon'), count: 1 }],
      domains: [{id:'vanilla',count:2},{id:'technology',count:1}], families:[{id:'minecraft',count:2},{id:'ic2',count:1}], tags: [{ id: 'wood', count: 2 }, { id: 'tool', count: 1 }],
      coverage: { catalog_items: 220, tagged_items: 2, source: 'nei', recipe_scope: 'server', fields:{colors:14,rarity:3},enrichment:{status:'running',processed:30,total:220,observed:14,fallback:3} } });
  }
  if (request.pathname.endsWith('/profile')) {
    const raw = request.searchParams.get('raw');
    return respond(profileFor(currentItem([base,second,mobile,tech].find(item => item.raw === raw)!)));
  }
  if (request.pathname.endsWith('/similar')) {
    const raw = request.searchParams.get('raw');
    return respond({ raw, items: request.searchParams.get('mode') === 'visual' ? [{...currentItem(tech), score:.73,shared_tags:['display_color:brown']}] : raw === base.raw ? [{ ...currentItem(second), score: 0.6, shared_tags: ['wood'] }] : [], method: 'tags' });
  }
  if (request.pathname.endsWith('/progression')) {
    const patch=JSON.parse(String(init?.body));
    const original=[base,second,tech].find(item=>item.raw===patch.raw)!;
    const previous=currentItem(original).progression!;
    if(patch.expected_revision!==previous.revision) return respond({detail:'Conflict'},409);
    const automatic=original.progression!;
    progressionOverrides.set(patch.raw,{...automatic,revision:previous.revision!+1,manual:patch.stage!==null,stage:patch.stage??automatic.stage,label:patch.stage===null?automatic.label:undefined});
    return respond(profileFor(currentItem(original)));
  }
  if (request.pathname.endsWith('/annotation')) {
    const patch = JSON.parse(String(init?.body));
    storedTags = patch.tags;
    return respond(profileFor(base, 1));
  }
  return respond({ detail: 'Unexpected endpoint' }, 404);
}
beforeEach(() => {
  storedTags = ['wood'];
  progressionOverrides = new Map();
  window.localStorage.clear();
  vi.clearAllMocks();
  fetcher = vi.fn(mockResourceCall);
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });

test('active resource database uses NEI resources and never seeds old item intelligence, archive explicitly read-only', async () => {
  window.localStorage.setItem('active_server_id', 'mobile');
  render(<ItemDatabasePage activeServerId="mobile" />);
  expect(await screen.findByRole('heading', { name: 'Мобильный предмет' })).toBeTruthy();
  expect(screen.getByText('🎨 Цвет иконки')).toBeTruthy();
  expect(screen.getByText('≈ прибл.')).toBeTruthy();
  expect(screen.getByText(/Не подтверждает цвет точного варианта/)).toBeTruthy();
  expect(screen.getByText('Не показатель редкости.')).toBeTruthy();
  expect(screen.getByText('Есть получение и использование')).toBeTruthy();
  expect(screen.getByText(/Анализ иконок · 30/)).toBeTruthy();
  expect(screen.getByText('Покрытие свойств')).toBeTruthy();
  expect(screen.queryByText(/Stage A/)).toBeNull();
  expect(getItemCatalog).not.toHaveBeenCalled();
  expect(searchItemIntelligence).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Архив production/ }));
  await waitFor(() => expect(searchItemIntelligence).toHaveBeenCalledWith(expect.objectContaining({ serverId: 'production' })));
  expect(await screen.findByText('Только чтение')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Загрузить цены/ })).toBeNull();
  expect(getItemCatalog).not.toHaveBeenCalled();
  expect(getBasicEnrichmentStatus).toHaveBeenCalledWith('production');
  fireEvent.click(screen.getByRole('button', { name: /Вернуться в базу ресурсов/ }));
  expect(await screen.findByRole('heading', { name: 'Мобильный предмет' })).toBeTruthy();
});

test('renders unknown values truthfully, switches similar item, filters and requests pages of 100', async () => {
  window.localStorage.setItem('active_server_id', 'hitech');
  render(<ItemDatabasePage activeServerId="hitech" />);
  const card = within(await screen.findByLabelText('Карточка предмета'));
  expect(await card.findByRole('heading', { name: 'Палка' })).toBeTruthy();
  expect(card.getByText('Цена неизвестна')).toBeTruthy();
  expect(card.getAllByText('Неизвестно').length).toBeGreaterThan(1);
  expect(card.getByText('Верстак 3×3')).toBeTruthy();
  const openRecipe = vi.fn();
  window.addEventListener('cubixrecipes:open-resource-recipe', openRecipe);
  fireEvent.click(card.getByRole('button', { name: /Палка Верстак/ }));
  expect(openRecipe).toHaveBeenCalledWith(expect.objectContaining({ detail: { uid: 'r1', serverId: 'hitech' } }));
  window.removeEventListener('cubixrecipes:open-resource-recipe', openRecipe);
  fireEvent.click(await card.findByRole('button', { name: /Доски/ }));
  expect(await card.findByRole('heading', { name: 'Доски' })).toBeTruthy();
  expect(card.getByText('1,5 куб + X / шт.')).toBeTruthy();
  expect(card.getByText('🎨 Цвет иконки')).toBeTruthy();
  expect(card.getByText('коричневый')).toBeTruthy();
  fireEvent.click(screen.getByText('Покрытие свойств'));
  const refresh = screen.getByRole('button',{name:/Обновить сведения/});
  fireEvent.click(refresh);
  await waitFor(()=>expect((refresh as HTMLButtonElement).disabled).toBe(false));
  expect(card.getByRole('heading',{name:'Доски'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Следующая страница' }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => String(url).includes('offset=100') && String(url).includes('limit=100'))).toBe(true));
  fireEvent.change(screen.getByLabelText('Поиск предметов'), { target: { value: 'Палка' } });
  fireEvent.change(screen.getByLabelText('Мод'), { target: { value: 'minecraft' } });
  fireEvent.change(screen.getByLabelText('Ярлык'), { target: { value: 'wood' } });
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => {
    const p = new URL(String(url), 'https://test.example').searchParams;
    return p.get('q') === 'Палка' && p.get('mod') === 'minecraft' && p.get('tag') === 'wood' && p.get('offset') === '0';
  })).toBe(true));
  expect(await card.findByRole('heading', { name: 'Палка' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Изменить/ })).toBeNull();
});

test('filters by direction and family, groups mods by direction and shows an addon classification and collapsed vector', async () => {
  window.localStorage.setItem('active_server_id','hitech');
  render(<ItemDatabasePage activeServerId="hitech" />);
  await screen.findByRole('heading', { name: 'Палка' });
  const direction = screen.getByLabelText('Направление') as HTMLSelectElement;
  const families = screen.getByLabelText('Семейство модов') as HTMLSelectElement;
  const mods = screen.getByLabelText('Мод') as HTMLSelectElement;
  expect(mods.querySelector('optgroup[label="⚙️ Технические"]')).toBeTruthy();
  fireEvent.change(direction,{target:{value:'technology'}});
  await screen.findByRole('heading', {name:'Техническая пластина'});
  expect([...families.options].map(option=>option.value)).toEqual(['','ic2']);
  fireEvent.change(families,{target:{value:'ic2'}});
  await waitFor(()=>expect(fetcher.mock.calls.some(([url]) => {
    const p = new URL(String(url),'https://test.example').searchParams;
    return p.get('domain') === 'technology' && p.get('family') === 'ic2' && p.get('offset') === '0';
  })).toBe(true));
  const card = within(await screen.findByLabelText('Карточка предмета'));
  const classification = within(await card.findByLabelText('Классификация мода'));
  expect(classification.getByText('Аддон')).toBeTruthy();
  expect(classification.getByText(/IC2/)).toBeTruthy();
  expect(classification.getByText(/GregTech/)).toBeTruthy();
  const vector = card.getByText(/Смысловой вектор/).closest('details')!;
  expect(vector.open).toBe(false);
  expect([...mods.options].map(option=>option.value)).toEqual(['','ic2addon']);
  fireEvent.click(screen.getByRole('button',{name:'Сбросить'}));
  expect(direction.value).toBe('');
  expect(families.value).toBe('');
  expect(mods.value).toBe('');
});

test('edits annotations using exact revision and server header, exposes current tech price navigation', async () => {
  window.localStorage.setItem('active_server_id', 'hitech');
  const navigate = vi.fn();
  window.addEventListener('cubixrecipes:open-item-prices', navigate);
  render(<ItemDatabasePage activeServerId="hitech" canEdit canManagePrices />);
  fireEvent.click(await screen.findByRole('button', { name: /Изменить/ }));
  const dialog = within(screen.getByRole('dialog', { name: 'Редактировать описание' }));
  fireEvent.change(dialog.getByLabelText('Ярлыки (через запятую)'), { target: { value: 'wood, tool, tool' } });
  fireEvent.change(dialog.getByLabelText('Назначение'), { target: { value: 'Рукоять' } });
  expect((dialog.getByLabelText('Категория') as HTMLInputElement).value).toBe('component');
  fireEvent.click(dialog.getByRole('button',{name:'Закрепить значение: category'}));
  fireEvent.change(dialog.getByLabelText('Материал'),{target:{value:'wood'}});
  fireEvent.change(dialog.getByLabelText('Роли (через запятую)'),{target:{value:'crafting_material, tool_component'}});
  fireEvent.click(dialog.getByRole('button', { name: 'Сохранить' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const call = fetcher.mock.calls.find(([url, init]) => String(url).endsWith('/annotation') && init.method === 'PATCH')!;
  expect(new Headers(call[1].headers).get('X-Server-Id')).toBe('hitech');
  expect(JSON.parse(call[1].body)).toMatchObject({ raw: base.raw, expected_revision: 0, tags: ['wood','tool'], purpose: 'Рукоять',category:'component',material:'wood',roles:['crafting_material','tool_component'] });
  expect(await screen.findByRole('button', { name: '#tool' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Мин\. цены/ }));
  expect(navigate).toHaveBeenCalled();
  window.removeEventListener('cubixrecipes:open-item-prices', navigate);
});

test('annotation revision conflict is visible and requires explicit reload', async () => {
  window.localStorage.setItem('active_server_id','hitech');
  fetcher.mockImplementation((input: RequestInfo | URL, init?: RequestInit) =>
    String(input).endsWith('/annotation') ? respond({ detail: 'conflict' },409) : mockResourceCall(input,init));
  render(<ItemDatabasePage activeServerId="hitech" canEdit />);
  fireEvent.click(await screen.findByRole('button', {name:/Изменить/}));
  const dialog = within(screen.getByRole('dialog',{name:'Редактировать описание'}));
  fireEvent.change(dialog.getByLabelText('Назначение'),{target:{value:'Локальный черновик'}});
  fireEvent.click(dialog.getByRole('button',{name:'Сохранить'}));
  expect(await dialog.findByRole('alert')).toBeTruthy();
  expect((dialog.getByRole('button',{name:'Сохранить'}) as HTMLButtonElement).disabled).toBe(true);
  expect((dialog.getByLabelText('Назначение') as HTMLTextAreaElement).value).toBe('Локальный черновик');
  fireEvent.click(dialog.getByRole('button',{name:'Обновить карточку'}));
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull());
});

test('discard responses from old server even when transport ignores abort', async () => {
  window.localStorage.setItem('active_server_id', 'hitech');
  let release: () => void = () => {};
  fetcher.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/resource-catalog?') && new Headers(init?.headers).get('X-Server-Id') === 'hitech') {
      return new Promise<Response>(resolve => { release = () => resolve({ ok: true, status: 200, json: async () => ({ total: 1, items: [base], coverage: { catalog_items: 1, tagged_items: 1 }, mods: [], tags: [] }) } as Response); });
    }
    return mockResourceCall(input, init);
  });
  const view = render(<ItemDatabasePage activeServerId="hitech" />);
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => String(url).includes('/resource-catalog?'))).toBe(true));
  window.localStorage.setItem('active_server_id','mobile');
  view.rerender(<ItemDatabasePage activeServerId="mobile" />);
  expect(await screen.findByRole('heading', { name: 'Мобильный предмет' })).toBeTruthy();
  release();
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Палка' })).toBeNull());
  expect(screen.getByRole('heading', { name: 'Мобильный предмет' })).toBeTruthy();
});

test('reports unavailable source without displaying misleading zero counts', async () => {
  fetcher.mockImplementation(() => respond({ detail: 'Сервер недоступен' }, 503));
  render(<ItemDatabasePage activeServerId="hitech" />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.getByText('База временно недоступна')).toBeTruthy();
  expect(screen.queryByText('0 / 0')).toBeNull();
  expect(screen.queryByText('0 предметов')).toBeNull();
});

test('background coverage refresh preserves similar-item card outside current page', async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  fetcher.mockImplementation(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const response=await mockResourceCall(input,init);
    if(new URL(String(input),'https://test.example').pathname==='/api/resource-catalog'){
      const data=await response.json();
      return respond({...data,items:[base]});
    }
    return response;
  });
  render(<ItemDatabasePage activeServerId="hitech"/>);
  const card=within(await screen.findByLabelText('Карточка предмета'));
  expect(await card.findByRole('heading',{name:'Палка'})).toBeTruthy();
  fireEvent.click(await card.findByRole('button',{name:/Доски/}));
  expect(await card.findByRole('heading',{name:'Доски'})).toBeTruthy();
  fireEvent.click(screen.getByText('Покрытие свойств'));
  const refresh=screen.getByRole('button',{name:/Обновить сведения/}) as HTMLButtonElement;
  fireEvent.click(refresh);
  // Card stays visible while the request runs and after the updated list.
  expect(card.getByRole('heading',{name:'Доски'})).toBeTruthy();
  await waitFor(()=>expect(refresh.disabled).toBe(false));
  expect(card.getByRole('heading',{name:'Доски'})).toBeTruthy();
});

test('icon palette shows proportional observed colors, filters global hues and shades, and uses visual similarity separately', async () => {
  window.localStorage.setItem('active_server_id','hitech');
  render(<ItemDatabasePage activeServerId="hitech" />);
  const card = within(await screen.findByLabelText('Карточка предмета'));
  fireEvent.click(await card.findByRole('button',{name:/Доски/}));
  await card.findByRole('heading',{name:'Доски'});
  const palette = within(card.getByLabelText('Цвет иконки'));
  expect(palette.getByText('70%')).toBeTruthy();
  expect(palette.getByText('#805020')).toBeTruthy();
  expect(palette.getByText('Остальные оттенки: ≈ 30%')).toBeTruthy();
  expect(palette.queryByText(/Неизвестно/)).toBeNull();
  fireEvent.click(card.getByRole('button',{name:'🎨 По цвету'}));
  expect(await card.findByText(/≈ 73%/)).toBeTruthy();
  expect(card.getByRole('heading',{name:'Доски'})).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => String(url).includes('mode=visual'))).toBe(true);
  fireEvent.click(palette.getByRole('button',{name:'Найти по цвету: коричневый'}));
  await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>new URL(String(url),'https://test.example').searchParams.get('tag')==='display_color:brown')).toBe(true));
  // Reopen the known palette to prove shade filters use the full typed ID.
  fireEvent.click(screen.getByRole('button',{name:'Сбросить'}));
  await card.findByRole('heading',{name:'Палка'});
  fireEvent.click(await screen.findByRole('button',{name:/Доски.*minecraft/}));
  const shadePalette = within(await card.findByLabelText('Цвет иконки'));
  fireEvent.click(await shadePalette.findByRole('button',{name:/тёмный · коричневый/}));
  await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>new URL(String(url),'https://test.example').searchParams.get('tag')==='display_shade:dark_brown')).toBe(true));
});


test('research-backed item description exposes its exact source and distinguishes server scope',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  fetcher.mockImplementation((input:RequestInfo|URL,init?:RequestInit)=>{
    if(String(input).includes('/profile?')){const p=profileFor(base);p.global.purpose='Используется для изготовления инструментов.';p.global.provenance.purpose='source-verified item documentation';p.global.research={purpose:p.global.purpose,scope:'upstream_1.7.10',tags:['function:manual_crafting'],sources:['https://example.com/version1710'],evidence:'Документация.'};return respond(p);}
    return mockResourceCall(input,init);
  });
  render(<ItemDatabasePage activeServerId="hitech"/>);
  expect(await screen.findByText('Используется для изготовления инструментов.')).toBeTruthy();
  expect(screen.getByText(/Назначение проверено по источникам/)).toBeTruthy();
  expect(screen.getByRole('link',{name:'Источник 1 ↗'}).getAttribute('href')).toBe('https://example.com/version1710');
});

test('filters all seven progression stages and unknown through the server and displays confidence evidence', async () => {
  window.localStorage.setItem('active_server_id','hitech');
  render(<ItemDatabasePage activeServerId="hitech" />);
  await screen.findByRole('heading', {name:'Палка'});
  const filter = screen.getByRole('combobox',{name:'Этап развития'}) as HTMLSelectElement;
  expect([...filter.options].map(option=>option.value)).toEqual(['','1','2','3','4','5','6','7','0']);
  expect(screen.getByRole('option',{name:'5. Позднее развитие (1)'})).toBeTruthy();
  expect(fetcher.mock.calls.some(([url]) => new URL(String(url),'https://test.example').searchParams.has('stage'))).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Следующая страница'}));
  await waitFor(()=>expect(fetcher.mock.calls.some(([url])=>String(url).includes('offset=100'))).toBe(true));
  fireEvent.change(filter,{target:{value:'5'}});
  await screen.findByRole('heading',{name:'Техническая пластина'});
  expect(fetcher.mock.calls.some(([url])=>{const p=new URL(String(url),'https://test.example').searchParams;return p.get('stage')==='5'&&p.get('offset')==='0'})).toBe(true);
  expect(screen.getByText('Этап 5 · Позднее развитие')).toBeTruthy();
  expect(screen.getByText('Уверенность: Средняя · 62%')).toBeTruthy();
  fireEvent.click(screen.getByText(/Почему такой этап/));
  expect(screen.getByText('Рецепты не полностью индексированы')).toBeTruthy();
  fireEvent.change(filter,{target:{value:'0'}});
  await screen.findByRole('heading',{name:'Доски'});
  expect(screen.getByText('Этап неизвестен')).toBeTruthy();
  expect(fetcher.mock.calls.some(([url])=>new URL(String(url),'https://test.example').searchParams.get('stage')==='0')).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Сбросить'}));
  await screen.findByRole('heading',{name:'Палка'});
  expect(filter.value).toBe('');
  await waitFor(()=>expect(fetcher.mock.calls.filter(([url])=>String(url).includes('/resource-catalog?')).slice(-1).every(([url])=>!new URL(String(url),'https://test.example').searchParams.has('stage'))).toBe(true));
});


test('admin edits list stage without selecting row, changes it, then restores automatic via card',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  render(<ItemDatabasePage activeServerId="hitech" canEdit/>);
  await screen.findByRole('heading',{name:'Палка'});
  const chooseStage=()=>screen.getByRole('combobox',{name:'Изменить этап: Доски'});
  fireEvent.click(chooseStage());
  expect(screen.getByRole('heading',{name:'Палка'})).toBeTruthy();
  fireEvent.change(chooseStage(),{target:{value:'4'}});
  await waitFor(()=>expect((chooseStage() as HTMLSelectElement).value).toBe('4'));
  expect(screen.getByRole('heading',{name:'Палка'})).toBeTruthy();
  fireEvent.change(chooseStage(),{target:{value:'6'}});
  await waitFor(()=>expect((chooseStage() as HTMLSelectElement).value).toBe('6'));
  fireEvent.click(screen.getByRole('button',{name:/Доски.*minecraft:planks/}));
  await screen.findByRole('heading',{name:'Доски'});
  expect(screen.getByText('Задано вручную · Автооценка: неизвестно')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox',{name:'Изменить этап: Доски (карточка)'}),{target:{value:'auto'}});
  await waitFor(()=>expect((chooseStage() as HTMLSelectElement).value).toBe('auto'));
  const calls=fetcher.mock.calls.filter(([url])=>String(url).endsWith('/progression')).map(([,init])=>JSON.parse(String(init.body)));
  expect(calls).toEqual([{raw:second.raw,stage:4,expected_revision:0},{raw:second.raw,stage:6,expected_revision:1},{raw:second.raw,stage:null,expected_revision:2}]);
});

test('stage filter removes changed items; unauthorized users cannot edit',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  const {rerender}=render(<ItemDatabasePage activeServerId="hitech"/>);
  await screen.findByRole('heading',{name:'Палка'});
  expect(screen.queryByRole('combobox',{name:'Изменить этап: Доски'})).toBeNull();
  rerender(<ItemDatabasePage activeServerId="hitech" canEdit/>);
  fireEvent.change(screen.getByRole('combobox',{name:'Этап развития'}),{target:{value:'0'}});
  await screen.findByRole('heading',{name:'Доски'});
  fireEvent.change(screen.getByRole('combobox',{name:'Изменить этап: Доски'}),{target:{value:'2'}});
  await waitFor(()=>expect(screen.queryByRole('combobox',{name:'Изменить этап: Доски'})).toBeNull());
  expect(await screen.findByText('По этому запросу ничего не найдено.')).toBeTruthy();
});


test('manual stage revision conflict refreshes and never retries automatically',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  render(<ItemDatabasePage activeServerId="hitech" canEdit/>);
  await screen.findByRole('heading',{name:'Палка'});
  progressionOverrides.set(second.raw,{...unknownStage,stage:3,manual:true,revision:1});
  fireEvent.change(screen.getByRole('combobox',{name:'Изменить этап: Доски'}),{target:{value:'4'}});
  expect((await screen.findByRole('alert')).textContent).toContain('Этап изменён другим пользователем');
  await waitFor(()=>expect((screen.getByRole('combobox',{name:'Изменить этап: Доски'}) as HTMLSelectElement).value).toBe('3'));
  expect(fetcher.mock.calls.filter(([url])=>String(url).endsWith('/progression'))).toHaveLength(1);
});

test('removing the last filtered item on a page returns to the previous valid page',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  fetcher.mockImplementation(async(input: RequestInfo|URL, init?:RequestInit)=>{
    const request=new URL(String(input),'https://test.example');
    const original=await mockResourceCall(input,init);
    if(request.pathname==='/api/resource-catalog' && request.searchParams.get('stage')==='0') {
      const page=Number(request.searchParams.get('offset'))||0;
      const removed=progressionOverrides.has(second.raw);
      return respond({...await original.json(),total:removed?100:101,items:page===0?[base]:removed?[]:[currentItem(second)]});
    }
    return original;
  });
  render(<ItemDatabasePage activeServerId="hitech" canEdit/>);
  await screen.findByRole('heading',{name:'Палка'});
  fireEvent.change(screen.getByRole('combobox',{name:'Этап развития'}),{target:{value:'0'}});
  await waitFor(()=>expect(screen.getByText('Найдено: 101')).toBeTruthy());
  fireEvent.click(screen.getByRole('button',{name:'Следующая страница'}));
  await screen.findByRole('heading',{name:'Доски'});
  fireEvent.change(screen.getByRole('combobox',{name:'Изменить этап: Доски'}),{target:{value:'3'}});
  await waitFor(()=>expect(screen.getByText('Найдено: 100')).toBeTruthy());
  await screen.findByRole('heading',{name:'Палка'});
  expect(fetcher.mock.calls.filter(([url])=>String(url).includes('/resource-catalog?')).slice(-1).every(([url])=>new URL(String(url),'https://test.example').searchParams.get('offset')==='0')).toBe(true);
});
