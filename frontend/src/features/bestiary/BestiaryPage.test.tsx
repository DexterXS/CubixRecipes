import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react';

import { BestiaryPage } from './BestiaryPage';
import { seed } from './catalog';
import type { Draft } from './cloud';

// Synthetic fixture exercising CubixBestiary syntax, with BOM/CRLF,
// a preserved commented example, and an opaque extension command.
const sample = [
  '\uFEFF// Синтетический тест мастерской.',
  'import mods.cubixbestiary.Bestiary;',
  'Bestiary.addDimension("qa_world", "Тестовый остров", <minecraft:ice>, 21);',
  'Bestiary.addBiome("qa_world", "qa_shore", "Синий берег", <minecraft:wool:3>);',
  'Bestiary.addMob("qa_world", "qa_shore", "SnowMan");',
  'Bestiary.setMobDescription("SnowMan", "Тестовый хранитель фонаря."); // leave comment',
  '// Bestiary.remove("mob/TestDummy");',
  'Bestiary.someFutureCommand("🚀", {data: "keep me"});',
  ''
].join('\r\n');

const page = (server = 'hitech', userKey = 'owner') => (
  <BestiaryPage singleBook={false} lang="ru" server={server} userKey={userKey} />
);
const key = (server = 'hitech', user = 'owner') =>
  'cubix:bestiary:v1:' + JSON.stringify([server, user]);
const workbook = (server = 'hitech', user = 'owner') =>
  JSON.parse(sessionStorage.getItem(key(server, user)) ?? '{}');
const click = (name: RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const field = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const selectAction = (value: string) =>
  fireEvent.change(screen.getByRole('combobox', { name: 'Действие' }), {
    target: { value }
  });
const category = (name: RegExp) =>
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Разделы книги' })).getByRole(
      'button',
      { name }
    )
  );
const response = (data: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => data }) as Response;
const draft = (
  id: string,
  filename: string,
  source: string,
  revision = 1
): Draft => ({
  id,
  filename,
  source,
  revision,
  size_bytes: new TextEncoder().encode(source).length,
  updated_at: '2026-12-23T19:00:00Z',
  created_at: '2026-12-23T19:00:00Z'
});
function inputFile(name: string, bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const file = new File([buffer], name, { type: 'text/plain' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer });
  fireEvent.change(screen.getByLabelText('Import .zs'), {
    target: { files: [file] }
  });
}
async function importSample() {
  inputFile('cubix-original.zs', new TextEncoder().encode(sample));
  await waitFor(() => expect(workbook().source).toBe(sample));
}
function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}

describe('Bestiary workshop integration', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw Error('Unexpected request');
      })
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('category forms add, update and remove only the selected entry', async () => {
    render(page());
    expect(
      screen.getByRole('heading', { name: 'Мастерская бестиария' })
    ).toBeTruthy();
    expect(
      within(
        screen.getByRole('navigation', { name: 'Разделы книги' })
      ).getAllByRole('button')
    ).toHaveLength(9);
    field(/^ID записи/, 'world1');
    field(/^Название/, 'Новый мир');
    field(/^Предмет-значок/, '<minecraft:grass>');
    field(/^Номер измерения/, '8');
    click(/^☁ Сохранить$/);
    expect(screen.getByRole('status').textContent).toContain('Сначала нажмите');
    expect(fetch).not.toHaveBeenCalled();
    expect(workbook().source).toBe(seed);
    click(/Добавить в файл/);
    const added =
      'Bestiary.addDimension("world1", "Новый мир", <minecraft:grass>, 8);\n';
    await waitFor(() => expect(workbook().source).toBe(seed + added));

    category(/Мобы/);
    selectAction('addMob');
    field(/^ID мира/, 'world1');
    field(/^ID биома/, 'Plains');
    field(/^ID сущности/, 'Zombie');
    click(/Добавить в файл/);
    const mob = 'Bestiary.addMob("world1", "Plains", "Zombie");\n';
    await waitFor(() => expect(workbook().source).toBe(seed + added + mob));

    // Edit the selected entry; adding a mob name must not replace the preceding world.
    field(/^ID сущности/, 'Skeleton');
    click(/Применить к файлу/);
    const changed = mob.replace('Zombie', 'Skeleton');
    await waitFor(() => expect(workbook().source).toBe(seed + added + changed));
    click(/Убрать строку/);
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('только эту строку')
    );
    await waitFor(() =>
      expect(workbook().source).toBe(
        (seed + added + changed).replace(changed.trim(), '')
      )
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  test('actual .zs syntax import, structured Unicode emoji insertion and raw edit preserve surrounding bytes', async () => {
    render(page());
    await importSample();
    expect((screen.getByLabelText('Имя файла') as HTMLInputElement).value).toBe(
      'cubix-original.zs'
    );
    category(/Мобы/);
    const record = screen.getByRole('button', {
      name: /SnowMan Описание моба/
    });
    fireEvent.click(record);
    const description = screen.getByLabelText(
      /^Описание/
    ) as HTMLTextAreaElement;
    description.focus();
    description.setSelectionRange(
      description.value.length,
      description.value.length
    );
    fireEvent.select(description);
    click(/Эмодзи и цвета/);
    fireEvent.click(
      within(document.querySelector('.best-palette') as HTMLElement).getByRole(
        'button',
        { name: '🧟' }
      )
    );
    expect(description.value).toBe('Тестовый хранитель фонаря.🧟');
    click(/Применить к файлу/);
    const expected = sample.replace(
      'Тестовый хранитель фонаря.',
      'Тестовый хранитель фонаря.🧟'
    );
    await waitFor(() => expect(workbook().source).toBe(expected));

    click(/Исходник/);
    const raw = screen.getByLabelText('Исходный скрипт') as HTMLTextAreaElement;
    expect(raw.value).toBe(expected.replace(/\r\n/g, '\n'));
    fireEvent.change(raw, {
      target: {
        value: raw.value.replace('// leave comment', '// мой комментарий')
      }
    });
    expect(workbook().source).toBe(
      expected.replace('// leave comment', '// мой комментарий')
    );
    expect(workbook().source).toContain(
      'Bestiary.someFutureCommand("🚀", {data: "keep me"});'
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  test('file upload rejects non-ZenScript and invalid UTF-8 without replacing the unsaved recovery', async () => {
    render(page());
    await importSample();
    inputFile('README.md', new TextEncoder().encode('not a script'));
    expect(await screen.findByRole('status')).toHaveProperty(
      'textContent',
      expect.stringContaining('Выберите .zs')
    );
    expect(workbook().source).toBe(sample);
    inputFile('broken.zs', new Uint8Array([0xff, 0xfd]));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain('UTF-8')
    );
    expect(workbook().source).toBe(sample);
  });

  test('cloud create and open use only server-scoped auth API, then owner recovery survives conflict', async () => {
    const postDraft = draft('draft-1', 'Моя книга.zs', sample);
    const other = draft('draft-2', 'Другая книга.zs', seed, 2);
    const mock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const url = String(_url),
        method = init?.method;
      expect(init?.credentials).toBe('include');
      expect(init?.headers).toMatchObject({ 'X-Server-Id': 'hitech' });
      if (url.endsWith('/bestiary-drafts') && method === 'POST') {
        return response(
          { ...postDraft, ...JSON.parse(String(init?.body)) },
          201
        );
      }
      if (url.endsWith('/bestiary-drafts') && method === 'GET') {
        const { source: _, ...meta } = other;
        return response({ drafts: [meta] });
      }
      if (url.endsWith('/bestiary-drafts/draft-2') && method === 'GET')
        return response(other);
      if (url.endsWith('/bestiary-drafts/draft-1') && method === 'PUT')
        return response({}, 409);
      throw Error('Unexpected endpoint: ' + url);
    });
    vi.stubGlobal('fetch', mock);
    const view = render(page());
    await importSample();
    field(/^Имя файла$/, 'Моя книга.zs');
    click(/^☁ Сохранить$/);
    await waitFor(() => expect(workbook().id).toBe('draft-1'));
    expect(workbook()).toMatchObject({
      dirty: false,
      revision: 1,
      source: sample
    });
    expect(mock).toHaveBeenCalledWith(
      '/api/bestiary-drafts',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ filename: 'Моя книга.zs', source: sample })
      })
    );

    // Local edits survive an optimistic revision conflict.
    click(/Исходник/);
    const raw = screen.getByLabelText('Исходный скрипт') as HTMLTextAreaElement;
    fireEvent.change(raw, {
      target: { value: raw.value.replace('Тестовый остров', 'Мой мир') }
    });
    const unsaved = sample.replace('Тестовый остров', 'Мой мир');
    click(/^☁ Сохранить$/);
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toContain(
        'Черновик изменён'
      )
    );
    expect(workbook()).toMatchObject({
      source: unsaved,
      id: 'draft-1',
      revision: 1,
      dirty: true
    });
    expect(mock).toHaveBeenCalledWith(
      '/api/bestiary-drafts/draft-1',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          filename: 'Моя книга.zs',
          source: unsaved,
          revision: 1
        })
      })
    );
    // Recovery belongs to exactly this owner + server. A new component restores it.
    view.unmount();
    const mobile = render(page('mobile'));
    expect(workbook('mobile').source).toBe(seed);
    mobile.unmount();
    const stranger = render(page('hitech', 'someone-else'));
    expect(workbook('hitech', 'someone-else').source).toBe(seed);
    stranger.unmount();
    render(page());
    click(/Исходник/);
    expect(
      (screen.getByLabelText('Исходный скрипт') as HTMLTextAreaElement).value
    ).toBe(unsaved.replace(/\r\n/g, '\n'));

    click(/Мои книги/);
    await screen.findByRole('button', { name: /^📗 Другая книга.zs/ });
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    click(/^📗 Другая книга.zs/);
    expect(
      mock.mock.calls.filter(([url]) => String(url).endsWith('/draft-2'))
    ).toHaveLength(0);
    expect(workbook().source).toBe(unsaved);
    click(/^📗 Другая книга.zs/);
    await waitFor(() =>
      expect(workbook()).toMatchObject({
        id: 'draft-2',
        source: seed,
        revision: 2,
        dirty: false
      })
    );
  });

  test('conflict recovery can explicitly save an independent cloud copy', async () => {
    const source = sample.replace('Тестовый остров', 'Копия');
    sessionStorage.setItem(
      key(),
      JSON.stringify({
        filename: 'book.zs',
        source,
        id: 'existing',
        revision: 12,
        dirty: true
      })
    );
    const mock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') return response({}, 409);
      if (init?.method === 'POST')
        return response(draft('separate', 'book.zs', source, 1), 201);
      throw Error('Unexpected request');
    });
    vi.stubGlobal('fetch', mock);
    render(page());
    click(/^☁ Сохранить$/);
    await screen.findByRole('button', { name: 'Сохранить отдельную копию' });
    click(/Сохранить отдельную копию/);
    await waitFor(() =>
      expect(workbook()).toMatchObject({
        id: 'separate',
        revision: 1,
        source,
        dirty: false
      })
    );
    expect(mock).toHaveBeenLastCalledWith(
      '/api/bestiary-drafts',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ filename: 'book.zs', source })
      })
    );
  });

  test('cloud deletion requires confirmation and revision, preserves the locally open text', async () => {
    const stored = draft('existing', 'book.zs', sample, 9);
    const { source: _, ...metadata } = stored;
    sessionStorage.setItem(
      key(),
      JSON.stringify({
        filename: stored.filename,
        source: sample + '// unsaved',
        id: stored.id,
        revision: 9,
        dirty: true
      })
    );
    let deleted = false;
    const mock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'GET')
        return response({ drafts: deleted ? [] : [metadata] });
      expect(init?.method).toBe('DELETE');
      expect(url).toBe('/api/bestiary-drafts/existing?revision=9');
      expect(init?.headers).toMatchObject({ 'X-Server-Id': 'hitech' });
      deleted = true;
      return response(undefined, 204);
    });
    vi.stubGlobal('fetch', mock);
    render(page());
    click(/Мои книги/);
    const remove = await screen.findByRole('button', {
      name: 'Удалить черновик book.zs'
    });
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(remove);
    expect(
      mock.mock.calls.filter(([, init]) => init?.method === 'DELETE')
    ).toHaveLength(0);
    expect(deleted).toBe(false);
    fireEvent.click(remove);
    await waitFor(() =>
      expect(workbook()).toMatchObject({
        id: null,
        revision: 0,
        dirty: true,
        source: sample + '// unsaved'
      })
    );
    expect(window.confirm).toHaveBeenLastCalledWith(
      expect.stringContaining('версия 9')
    );
    expect(await screen.findByText('Черновик удалён из облака.')).toBeTruthy();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Удалить черновик book.zs' })
      ).toBeNull()
    );
  });

  test('an update preserves the book recovery and vetoes reload until staged fields are applied', async()=>{
    render(page());
    await importSample();
    category(/Мобы/);
    fireEvent.click(screen.getByRole('button',{name:/SnowMan Описание моба/}));
    field(/^Описание/,'Новое описание');
    const before=workbook().source;
    expect(window.dispatchEvent(new CustomEvent('cubixrecipes:flush-recovery',{cancelable:true,detail:{reason:'update'}}))).toBe(false);
    expect(workbook().source).toBe(before);
    click(/Применить к файлу/);
    expect(window.dispatchEvent(new CustomEvent('cubixrecipes:flush-recovery',{cancelable:true,detail:{reason:'update'}}))).toBe(true);
    expect(workbook().source).toContain('Новое описание');
    expect(workbook().dirty).toBe(true);
  });

  test('download preserves exact imported UTF-8 bytes and explicit filename; no cloud request', async () => {
    render(page());
    await importSample();
    field(/^Имя файла$/, 'Мой бестиарий.zs');
    const blob = vi.fn((_data: Blob) => 'blob:unit-test');
    const revoke = vi.fn();
    const priorCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const priorRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: blob
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revoke
    });
    let download = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      download = this.download;
    });
    try {
      vi.useFakeTimers();
      click(/Скачать .zs/);
      expect(blob).toHaveBeenCalledOnce();
      expect(download).toBe('Мой бестиарий.zs');
      // Android can append .txt to downloads advertised as text/plain.
      expect(blob.mock.calls[0][0].type).toBe('application/octet-stream');
      vi.runAllTimers();
      vi.useRealTimers();
      const saved = await readBlob(blob.mock.calls[0][0]);
      expect(Array.from(new Uint8Array(saved))).toEqual(
        Array.from(new TextEncoder().encode(sample))
      );
      expect(revoke).toHaveBeenCalledWith('blob:unit-test');
      expect(workbook().dirty).toBe(true);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      if (priorCreate)
        Object.defineProperty(URL, 'createObjectURL', priorCreate);
      else Reflect.deleteProperty(URL, 'createObjectURL');
      if (priorRevoke)
        Object.defineProperty(URL, 'revokeObjectURL', priorRevoke);
      else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });
  test('one book model: imported resources, edited source, cloud save and exported file are identical',async()=>{
    let stored:Draft|undefined;
    vi.stubGlobal('fetch',vi.fn(async(_url:RequestInfo|URL,init?:RequestInit)=>{
      const url=String(_url);
      if(init?.method==='POST'&&url.endsWith('/bestiary-drafts')){
        const body=JSON.parse(String(init.body));
        stored=draft('resource-book',body.filename,body.source);return response(stored,201);
      }
      if(init?.method==='GET'&&url.endsWith('/bestiary-drafts')){
        if(!stored)return response({drafts:[]});const {source:_,...meta}=stored;return response({drafts:[meta]});
      }
      if(init?.method==='GET'&&url.endsWith('/bestiary-drafts/resource-book'))return response(stored);
      throw Error('Unexpected endpoint '+url);
    }));
    render(page());
    const source=sample+'Bestiary.addDimension("mine","Майнинг",null,6);\r\n';
    inputFile('cubix-original.zs',new TextEncoder().encode(source));
    await waitFor(()=>expect(workbook().source).toBe(source));
    click(/Заполнить книгу: 1 статей/);
    await waitFor(()=>expect(workbook().source).toContain('Bestiary.addArticle("cubix_world_resources_6", "Ресурсы: Майнинг"'));
    expect(workbook().source.startsWith(source)).toBe(true);
    expect(workbook().dirty).toBe(true);
    expect(screen.queryByRole('button',{name:/Заполнить книгу/})).toBeNull();
    click(/Исходник/);
    const raw=screen.getByLabelText('Исходный скрипт') as HTMLTextAreaElement;
    // Changes in the source edit the same records the resource preview uses.
    fireEvent.change(raw,{target:{value:raw.value.replace('Угольная руда','МОЙ УГОЛЬ')}});
    const canonical=workbook().source;
    expect(canonical).toContain('МОЙ УГОЛЬ');
    click(/^☁ Сохранить$/);
    await waitFor(()=>expect(workbook().dirty).toBe(false));
    expect(stored?.source).toBe(canonical);
    const blob=vi.fn((_blob:Blob)=> 'blob:resourcebook');
    const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;
    URL.createObjectURL=blob;URL.revokeObjectURL=vi.fn();
    const anchor=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
    try{
      click(/Скачать .zs/);
      expect(new TextDecoder('utf-8',{ignoreBOM:true}).decode(await readBlob(blob.mock.calls[0][0] as unknown as Blob))).toBe(canonical);
    }finally{URL.createObjectURL=oldCreate;URL.revokeObjectURL=oldRevoke;anchor.mockRestore();}
    click(/Просмотр/);
    click(/Миры/);click(/Ресурсы мира: Майнинг/);click(/Удобный просмотр/);
    expect(screen.getByText(/МОЙ УГОЛЬ/)).toBeTruthy();
    expect(screen.queryByText(/Угольная руда —/)).toBeNull();
  });

});

describe('one canonical HiTech book',()=>{
  beforeEach(()=>{sessionStorage.clear();vi.spyOn(window,'confirm').mockReturnValue(true);});
  afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
  const canonicalId='b'.repeat(32);
  test('opens the latest cloud source on mount and defaults to preview without personal shelf', async()=>{
    const old=draft(canonicalId,'cubixbestiary.zs',seed,7);
    const fresh=draft(canonicalId,'cubixbestiary.zs',sample,9);
    sessionStorage.setItem(key(),JSON.stringify({...old,dirty:false}));
    const mock=vi.fn(async(url:RequestInfo|URL)=>String(url).endsWith('/bestiary-drafts')?response({drafts:[fresh,draft('a'.repeat(32),'archive.zs',seed)]}):response(fresh));
    vi.stubGlobal('fetch',mock);
    render(<BestiaryPage lang="ru" server="hitech" userKey="owner"/>);
    await waitFor(()=>expect(workbook()).toMatchObject({id:canonicalId,revision:9,source:sample,dirty:false}));
    expect(screen.queryByRole('button',{name:/Мои книги/})).toBeNull();
    expect(screen.queryByRole('button',{name:/С нуля/})).toBeNull();
    expect(screen.getByRole('button',{name:/📖 Просмотр/}).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading',{name:'Тестовый остров'})).toBeTruthy();
    expect(mock).toHaveBeenCalledWith('/api/bestiary-drafts/'+canonicalId,expect.objectContaining({method:'GET'}));
  });
  test('keeps unsaved recovery and uses same revision when importing/saving',async()=>{
    const fresh=draft(canonicalId,'cubixbestiary.zs',sample,9);
    const local=sample+'// unsaved';
    sessionStorage.setItem(key(),JSON.stringify({...fresh,source:local,dirty:true}));
    const mock=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
      if(init?.method==='PUT'){expect(JSON.parse(String(init.body))).toEqual({filename:'cubixbestiary.zs',source:local,revision:9});return response(draft(canonicalId,'cubixbestiary.zs',local,10));}
      return response({drafts:[fresh]});
    });
    vi.stubGlobal('fetch',mock);
    render(<BestiaryPage lang="ru" server="hitech" userKey="owner"/>);
    await waitFor(()=>expect((screen.getByRole('button',{name:/☁ Сохранить/}) as HTMLButtonElement).disabled).toBe(false));
    expect(workbook().source).toBe(local);
    click(/^☁ Сохранить$/);
    await waitFor(()=>expect(workbook()).toMatchObject({id:canonicalId,revision:10,source:local,dirty:false}));
    expect(mock.mock.calls.filter(([,init])=>init?.method==='POST')).toHaveLength(0);
  });
});
