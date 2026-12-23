// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { RecipeCatalog } from './RecipeCatalog';

const api = vi.hoisted(() => ({ browse: vi.fn() }));
vi.mock('../../services/api/recipes', () => ({ browseRecipes: api.browse }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

test('shows filterable compact catalog and opens a selected recipe by uid', async () => {
  api.browse.mockResolvedValue({
    items: [{ recipe_uid: 'r-1', recipe_type: 'ct_shaped', output_raw: 'minecraft:bread', output_amount: 2, grid_w: 2, grid_h: 2, station: 'inventory' }],
    station: 'all', q: '', page: 1, page_size: 30, total: 1, pages: 1,
    category_counts: { all: 1, inventory: 1 }
  });
  const open = vi.fn();
  render(<RecipeCatalog onOpenRecipe={open} />);
  expect(screen.getByRole('button', { name: /Каталог рецептов/i }).getAttribute('aria-expanded')).toBe('true');
  await waitFor(() => expect(screen.getByText('minecraft:bread ×2')).toBeTruthy());
  expect(screen.getAllByText(/Подходит для инвентаря 2×2/).length).toBeGreaterThan(1);
  fireEvent.click(screen.getByRole('button', { name: /Открыть minecraft:bread/i }));
  await waitFor(() => expect(open).toHaveBeenCalledWith('r-1'));
  const header=screen.getByRole('button',{name:/Каталог рецептов/i});
  fireEvent.click(header);
  expect(header.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('button',{name:/Сервер/})).toBeNull();
  fireEvent.click(header);
  expect(screen.getByRole('button',{name:/Сервер/})).toBeTruthy();
});

test('renders real localized output and existing atlas/icon callback with exact item raw', async () => {
  api.browse.mockResolvedValue({
    items: [{ recipe_uid: 'r-2', recipe_type: 'ct_shaped', output_raw: '<minecraft:planks> * 4', display_ru: 'Доски', display_en: 'Planks', icon_url: '/api/icons/planks', output_amount: 4, grid_w: 1, grid_h: 1, station: 'inventory' }],
    station: 'all', q: '', page: 1, page_size: 30, total: 1, pages: 1
  });
  const renderIcon = vi.fn(() => <span data-testid="recipe-actual-icon" />);
  render(<RecipeCatalog onOpenRecipe={vi.fn()} renderOutputIcon={renderIcon} />);
  expect(screen.getByRole('button', { name: /Каталог рецептов/i }).getAttribute('aria-expanded')).toBe('true');
  await waitFor(() => expect(screen.getByText('Доски ×4')).toBeTruthy());
  expect(screen.getByText('<minecraft:planks>')).toBeTruthy();
  expect(screen.getByTestId('recipe-actual-icon')).toBeTruthy();
  expect(renderIcon).toHaveBeenCalledWith('<minecraft:planks>', '/api/icons/planks', 'Доски');
});

const snapshotRun = {run_id:'run-1',source:'minecraft:crafting',observed_at:'2026-12-23T00:00:00Z',finalized_at:'2026-12-23T01:00:00Z',expected_total:60,received:60,details_available:40,details_stored:30,uninspectable:20,complete:true,current:true};
const stack = {delegate:'minecraft:stick',count:4,damage:0};
const summary = {id:'r-server',source:'minecraft:crafting',type:'crafting',layout:'shaped',handlerClass:'test',result:stack,outputs:[{stack,chance:1}],detailsAvailable:true};
const row = {...summary,run_id:'run-1',has_detail:true,site_output_match:false,site_output_match_count:0};
const pending = {...row,id:'r-pending',result:{delegate:'minecraft:planks',count:2,damage:3},outputs:[],has_detail:false};
const hidden = {...row,id:'r-hidden',result:null,outputs:[],has_detail:false,detailsAvailable:false};
const reply = (value:unknown,status=200)=>Promise.resolve({ok:status<400,status,json:async()=>value} as Response);

test('switches read-only server snapshot, filters missing output, renders exact output and matrix, keeps cloud recipe behavior',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  const fetcher=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    const url=new URL(String(input),'https://test.example');
    expect(new Headers(init?.headers).get('X-Server-Id')).toBe('hitech');
    expect(init?.method).toBe('GET');
    if(url.pathname.endsWith('/status'))return reply({server_id:'hitech',sources:[snapshotRun],runs:[snapshotRun],coverage:'output comparison only'});
    if(url.pathname.endsWith('/detail'))return reply({run_id:'run-1',id:'r-server',summary,detail:{...summary,width:2,height:2,ingredients:[{alternatives:[{delegate:'minecraft:planks',count:2,damage:3},{delegate:'minecraft:planks',count:1,damage:0}],fluidAlternatives:[],consumed:true},null,null,{alternatives:[{delegate:'minecraft:coal',count:1,damage:0}],consumed:false}]},has_detail:true,site_output_match:false,site_output_match_count:0,coverage:'output only'});
    return reply({total:60,offset:Number(url.searchParams.get('offset'))||0,limit:30,items:[row,pending,hidden],coverage:'output comparison only'});
  });
  vi.stubGlobal('fetch',fetcher);
  api.browse.mockResolvedValue({items:[{recipe_uid:'cloud-1',recipe_type:'ct_shaped',output_raw:'minecraft:bread'}],station:'all',q:'',page:1,page_size:30,total:1,pages:1});
  const cloudOpen=vi.fn();
  const renderIcon=vi.fn(()=> <span data-testid="icon"/>);
  render(<RecipeCatalog activeServerId="hitech" onOpenRecipe={cloudOpen} renderOutputIcon={renderIcon} resolveOutputTitle={raw=>raw==='<minecraft:stick>'?'Палка':raw}/>);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  expect(await screen.findByRole('button',{name:/Открыть minecraft:bread/i})).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  expect(await screen.findByText('Состав сохранён',{exact:true})).toBeTruthy();
  expect(screen.getByText('Состав не загружен')).toBeTruthy();
  expect(screen.getByText('Состав недоступен')).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox',{name:/Нет совпадения выхода/}));
  fireEvent.change(screen.getByLabelText('Поиск рецептов сервера'),{target:{value:'stick'}});
  fireEvent.change(screen.getByLabelText('Мод рецепта сервера'),{target:{value:'minecraft'}});
  fireEvent.change(screen.getByLabelText('Источник рецептов сервера'),{target:{value:'minecraft:crafting'}});
  await waitFor(()=>expect(fetcher.mock.calls.some(([input])=>{
    const params=new URL(String(input),'https://test.example').searchParams;
    return params.get('q')==='stick'&&params.get('mod')==='minecraft'&&params.get('source')==='minecraft:crafting'&&params.get('missing_site')==='true'&&params.get('limit')==='30';
  })).toBe(true));
  fireEvent.click(await screen.findByRole('button',{name:'Просмотреть Палка ×4'}));
  const dialog=await screen.findByRole('dialog',{name:'Рецепт сервера'});
  expect(await screen.findByText('Состав · 2×2')).toBeTruthy();
  expect(dialog.querySelectorAll('.server-recipe-grid .server-recipe-slot')).toHaveLength(4);
  expect(screen.getByText('Один из вариантов')).toBeTruthy();
  expect(screen.getByText(/не расходуется/)).toBeTruthy();
  expect(within(dialog).getByText('<minecraft:planks:3> ×2')).toBeTruthy();
  expect(cloudOpen).not.toHaveBeenCalled();
  expect(dialog.querySelector('input, textarea, select')).toBeNull();
  expect(screen.queryByRole('button',{name:/Сохранить|Удалить/})).toBeNull();
  fireEvent.click(screen.getAllByRole('button',{name:'Закрыть'})[0]);
  fireEvent.click(screen.getByRole('button',{name:/Облако/}));
  fireEvent.click(await screen.findByRole('button',{name:/Открыть minecraft:bread/i}));
  await waitFor(()=>expect(cloudOpen).toHaveBeenCalledWith('cloud-1'));
});

test('server composition pending and unsupported are explicit, not invented',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  const fetcher=vi.fn((input:RequestInfo|URL)=>{
    const url=new URL(String(input),'https://test.example');
    if(url.pathname.endsWith('/status'))return reply({server_id:'hitech',sources:[snapshotRun],runs:[snapshotRun],coverage:'output only'});
    if(url.pathname.endsWith('/detail')){
      const r=url.searchParams.get('id')==='r-pending'?pending:hidden;
      return reply({run_id:'run-1',id:r.id,summary:r,detail:null,has_detail:false,site_output_match:false,site_output_match_count:0,coverage:'output only'});
    }
    return reply({total:2,offset:0,limit:30,items:[pending,hidden],coverage:'output only'});
  });
  vi.stubGlobal('fetch',fetcher);
  api.browse.mockResolvedValue({items:[],station:'all',q:'',page:1,page_size:30,total:0,pages:1});
  render(<RecipeCatalog activeServerId="hitech" onOpenRecipe={vi.fn()} />);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  fireEvent.click(await screen.findByRole('button',{name:/Просмотреть <minecraft:planks:3> ×2/}));
  expect(await screen.findByText('Состав ещё не загружен в снимок.')).toBeTruthy();
  expect(document.querySelector('.server-recipe-grid')).toBeNull();
  fireEvent.click(screen.getAllByRole('button',{name:'Закрыть'})[0]);
  fireEvent.click(await screen.findByRole('button',{name:/Просмотреть Выход не раскрыт/}));
  expect(await screen.findByText('Обработчик сервера не раскрывает состав этого рецепта.')).toBeTruthy();
  expect(screen.getByText('Результат не раскрыт: сравнить выходы невозможно.')).toBeTruthy();
  expect(document.querySelector('.server-recipe-grid')).toBeNull();
});

test('no published snapshot leaves cloud available',async()=>{
  window.localStorage.setItem('active_server_id','mobile');
  vi.stubGlobal('fetch',vi.fn(async()=>reply({server_id:'mobile',sources:[],runs:[{...snapshotRun,complete:false,received:20}],coverage:'coverage'})));
  api.browse.mockResolvedValue({items:[],station:'all',q:'',page:1,page_size:30,total:0,pages:1});
  render(<RecipeCatalog activeServerId="mobile" onOpenRecipe={vi.fn()} />);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  expect(await screen.findByText(/ещё нет опубликованного снимка/)).toBeTruthy();
  expect(screen.getByText(/20 \/ 60 получено/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/Облако/}));
  expect(await screen.findByLabelText('Поиск рецептов')).toBeTruthy();
});

test('ignores a stale snapshot response when the active server changes',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  let release:()=>void=()=>{};
  const fetcher=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    const id=new Headers(init?.headers).get('X-Server-Id');
    if(id==='hitech')return new Promise<Response>(resolve=>{release=()=>resolve({ok:true,status:200,json:async()=>({server_id:'hitech',sources:[snapshotRun],runs:[snapshotRun],coverage:'coverage'})} as Response);});
    return reply({server_id:'mobile',sources:[],runs:[],coverage:'coverage'});
  });
  vi.stubGlobal('fetch',fetcher);
  api.browse.mockResolvedValue({items:[],station:'all',q:'',page:1,page_size:30,total:0,pages:1});
  const view=render(<RecipeCatalog activeServerId="hitech" onOpenRecipe={vi.fn()} />);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalled());
  window.localStorage.setItem('active_server_id','mobile');
  view.rerender(<RecipeCatalog activeServerId="mobile" onOpenRecipe={vi.fn()} />);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  expect(await screen.findByText(/ещё нет опубликованного снимка/)).toBeTruthy();
  release();
  await waitFor(()=>expect(screen.queryByText('Рецептов:')).toBeNull());
  expect(screen.getByText(/ещё нет опубликованного снимка/)).toBeTruthy();
});

test('detail enables safe editor conversion even when list details were stale; wildcard displays base icon and callback gets exact identity',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  const stale={...row,has_detail:false};
  const previewRecipe={recipe_uid:'new-recipe',recipe_type:'ct_shaped',binding_mode:'strict',grid_w:1,grid_h:1,matrix:[[{raw:'<minecraft:obsidian:*>',resolution:null}]],output:{raw:'<minecraft:stick>'},output_amount:4,source:{kind:'server_snapshot',path:null},remove_template:null};
  const preview={supported:true,reason:null,reason_code:null,server_id:'hitech',run_id:row.run_id,id:row.id,recipe:previewRecipe};
  const fetcher=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    expect(init?.method).toBe('GET');
    const url=new URL(String(input),'https://test.example');
    if(url.pathname.endsWith('/status'))return reply({server_id:'hitech',sources:[snapshotRun],runs:[snapshotRun],coverage:'coverage'});
    if(url.pathname.endsWith('/editor-preview'))return reply(preview);
    if(url.pathname.endsWith('/detail'))return reply({run_id:row.run_id,id:row.id,summary,detail:{...summary,width:1,height:1,ingredients:[{alternatives:[{delegate:'minecraft:obsidian',damage:32767,count:1}],consumed:true}]},has_detail:true,site_output_match:false,coverage:'coverage'});
    return reply({total:1,offset:0,limit:30,items:[stale],coverage:'coverage'});
  });
  vi.stubGlobal('fetch',fetcher);
  api.browse.mockResolvedValue({items:[],station:'all',q:'',page:1,page_size:30,total:0,pages:1});
  const onOpenServerRecipe=vi.fn(()=>true);
  const icon=vi.fn(()=> <span/>);
  render(<RecipeCatalog activeServerId="hitech" onOpenRecipe={vi.fn()} onOpenServerRecipe={onOpenServerRecipe} renderOutputIcon={icon} resolveOutputTitle={raw=>raw==='<minecraft:obsidian>'?'Обсидиан':raw}/>);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  fireEvent.click(await screen.findByRole('button',{name:/Просмотреть <minecraft:stick> ×4/}));
  const dialog=within(await screen.findByRole('dialog',{name:'Рецепт сервера'}));
  expect(await dialog.findByText('<minecraft:obsidian:*>')).toBeTruthy();
  expect(icon).toHaveBeenCalledWith('<minecraft:obsidian>',undefined,'Обсидиан');
  fireEvent.click(await dialog.findByRole('button',{name:'Открыть в редакторе'}));
  await waitFor(()=>expect(onOpenServerRecipe).toHaveBeenCalledWith(preview));
  expect(screen.queryByRole('dialog',{name:'Рецепт сервера'})).toBeNull();
  expect(fetcher.mock.calls.some(([url])=>String(url).includes('/editor-preview?run_id=run-1&id=r-server'))).toBe(true);
});

test('unsupported editor preview exposes reason and never calls open callback',async()=>{
  window.localStorage.setItem('active_server_id','hitech');
  vi.stubGlobal('fetch',vi.fn((input:RequestInfo|URL)=>{
    const url=new URL(String(input),'https://test.example');
    if(url.pathname.endsWith('/status'))return reply({server_id:'hitech',sources:[snapshotRun],runs:[snapshotRun],coverage:'coverage'});
    if(url.pathname.endsWith('/editor-preview'))return reply({supported:false,reason:'Нельзя сохранить условие',reason_code:'condition',server_id:'hitech',run_id:row.run_id,id:row.id,recipe:null});
    if(url.pathname.endsWith('/detail'))return reply({run_id:row.run_id,id:row.id,summary,detail:{...summary,width:1,height:1,ingredients:[]},has_detail:true,site_output_match:false,coverage:'coverage'});
    return reply({total:1,offset:0,limit:30,items:[row],coverage:'coverage'});
  }));
  api.browse.mockResolvedValue({items:[],station:'all',q:'',page:1,page_size:30,total:0,pages:1});
  const onOpenServerRecipe=vi.fn(()=>true);
  render(<RecipeCatalog activeServerId="hitech" onOpenRecipe={vi.fn()} onOpenServerRecipe={onOpenServerRecipe}/>);
  expect(screen.getByRole('button',{name:/Каталог рецептов/i}).getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:/Сервер/}));
  fireEvent.click(await screen.findByRole('button',{name:/Просмотреть <minecraft:stick> ×4/}));
  const dialog=within(await screen.findByRole('dialog',{name:'Рецепт сервера'}));
  expect(await dialog.findByText(/Нельзя сохранить условие/)).toBeTruthy();
  expect(dialog.queryByRole('button',{name:'Открыть в редакторе'})).toBeNull();
  expect(onOpenServerRecipe).not.toHaveBeenCalled();
});
