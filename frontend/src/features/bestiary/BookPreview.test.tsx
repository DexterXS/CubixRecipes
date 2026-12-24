import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BookPreview } from './BookPreview';
import { appendResourceArticles } from './worldResources';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});

const script = [
  'import mods.cubixbestiary.Bestiary;',
  'Bestiary.addDimension("overworld", "Верхний мир", <minecraft:grass>, 0);',
  'Bestiary.addDimension("nether", "Нижний мир", <minecraft:netherrack>, -1);',
  'Bestiary.addBiome("overworld", "Plains", "Равнины", <minecraft:tallgrass:1>);',
  'Bestiary.addBiome("nether", "Hell", "Ад", <minecraft:netherrack>);',
  'Bestiary.addMob("nether", "Hell", "Ghast");',
  'Bestiary.addMob("overworld", "Plains", "Zombie");',
  'Bestiary.addMob("nether", "Hell", "Zombie");',
  'Bestiary.setMobName("Zombie", "Нежить");',
  'Bestiary.setMobDescription("Zombie", "Медленный мертвец");',
  'Bestiary.setMobHealth("Zombie", "20");',
  'Bestiary.addItem(<minecraft:diamond>, "Кристалл");',
  'Bestiary.addMobDrop("Zombie", <minecraft:rotten_flesh>, "обычно");',
  'Bestiary.addMob("overworld", "Plains", "Cow");',
  'Bestiary.addChest("treasure", "Клад");',
  'Bestiary.addChestItem("treasure", <minecraft:diamond>, 1, 3, 10);',
  'Bestiary.addArticle("rules", "Правила");',
  'Bestiary.addArticleHeading("rules", "Часть 1");',
  'Bestiary.addArticleText("rules", "Первый абзац");',
  'Bestiary.addArticleBreak("rules");',
  'Bestiary.addArticleText("rules", "Второй абзац");',
  'Bestiary.addTab("guides", "Гайды");',
  'Bestiary.addGroup("items", "guides", "Группа гайдов");',
  'Bestiary.addToTab("guides", "article/rules");',
  'Bestiary.addToGroup("guides", "article/rules");',
  'Bestiary.remove("mob/Zombie");',
  'Bestiary.hideInSections("article/rules");',
  'Bestiary.setMobImage("Zombie", "https://static.cubixworld.net/x.png");',
  '// Bestiary.addMob("overworld", "Plains", "FakeMob");',
  'Bestiary.future("untouched", {x:"value"});'
].join('\n');

function selectCategory(name: RegExp) {
  if(!screen.queryByRole('navigation',{name:'Разделы предпросмотра'}))fireEvent.click(screen.getByRole('button',{name:/⌂ Оглавление/}));
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Разделы предпросмотра' })).getByRole('button', { name }));
}
function open(name:RegExp){fireEvent.click(screen.getByRole('button',{name}));}
function detail() { return within(screen.getByRole('region', { name: 'Страница предпросмотра' })); }

describe('read-only bestiary preview', () => {
  test('shows actual draft data, switches sections, groups mob records and searches', () => {
    render(<BookPreview source={script} filename="cubixbestiary.zs" lang="ru" onEdit={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Верхний мир' })).toBeTruthy();
    expect(screen.queryByText('FakeMob')).toBeNull();
    expect(screen.getByText('Неизвестных команд: 1')).toBeTruthy();
    selectCategory(/Мобы/);
    open(/Нежить Zombie/);
    expect(detail().getByRole('heading', { name: /Нежить/ })).toBeTruthy();
    expect(detail().getByRole('button',{name:'Ад'})).toBeTruthy();
    open(/^Детали$/);
    expect(detail().getByText('20')).toBeTruthy();
    expect(detail().getByText('Медленный мертвец')).toBeTruthy();
    expect(detail().getByText('<minecraft:rotten_flesh>')).toBeTruthy();
    expect(detail().getByText('https://static.cubixworld.net/x.png')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
    open(/Предыдущая страница/);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Cow' } });
    open(/Корова Cow · Команд/);
    expect(detail().getByRole('heading', { name: /Корова/ })).toBeTruthy();
    expect(detail().queryByText('<minecraft:rotten_flesh>')).toBeNull();
  });

  test('visibility directives are represented as authored records, never applied to preview', () => {
    render(<BookPreview source={script} filename="x.zs" lang="ru" onEdit={() => {}} />);
    selectCategory(/Мобы/);
    open(/Нежить Zombie/);
    expect(detail().getByRole('heading', { name: 'Нежить' })).toBeTruthy();
    selectCategory(/Видимость/);
    open(/mob\/Zombie Команд/);
    expect(detail().getByText('Убрать запись из книги')).toBeTruthy();
    expect(detail().getByRole('heading', { name: /mob\/Zombie/ })).toBeTruthy();
    expect(screen.getByText(/Автогенерация, скрытие и удаление в игре не выполняются/)).toBeTruthy();
  });

  test('shows article paragraphs and breaks in original order; differentiates tabs from groups sharing ID', () => {
    render(<BookPreview source={script} filename="x.zs" lang="ru" onEdit={() => {}} />);
    selectCategory(/Статьи/);
    open(/Правила rules/);
    open(/Удобный просмотр/);
    const first = detail().getByText('Первый абзац');
    const pageBreak = detail().getByText(/Разрыв страницы/);
    const second = detail().getByText('Второй абзац');
    expect(first.compareDocumentPosition(pageBreak) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pageBreak.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    selectCategory(/Группы и вкладки/);
    open(/Гайды tab\/guides/);
    expect(detail().getByRole('heading', { name: 'Гайды' })).toBeTruthy();
    open(/Предыдущая страница/);
    fireEvent.click(screen.getByRole('button', {name: /Группа гайдов/}));
    expect(detail().getByRole('heading', { name: 'Группа гайдов' })).toBeTruthy();
    expect(detail().getByText(/В группу · Статья/)).toBeTruthy();
    expect(detail().queryByText('Во вкладку')).toBeNull();
  });

  test('empty source displays blank book and a prominent callback to edit', () => {
    const onEdit = vi.fn();
    render(<BookPreview source="import mods.cubixbestiary.Bestiary;" filename="new.zs" lang="en" onEdit={onEdit} />);
    expect(screen.getByText('A blank page')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Edit book/ }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('commands')).toBeTruthy();
  });

  test('world to biome to mob traverses exact authored references and icons',()=>{
    const renderIcon=vi.fn((raw:string)=><span data-testid="actual-icon">{raw}</span>);
    const resolveItemName=vi.fn((raw:string)=>raw==='<minecraft:diamond>'?'Алмаз':null);
    render(<BookPreview source={script} filename="x.zs" lang="ru" onEdit={()=>{}} renderIcon={renderIcon} resolveItemName={resolveItemName}/>);
    selectCategory(/Миры/);
    expect(renderIcon).toHaveBeenCalledWith('<minecraft:grass>');
    open(/Верхний мир overworld/);
    expect(screen.getByRole('button',{name:/Равнины overworld/})).toBeTruthy();
    expect(screen.queryByRole('button',{name:/Ад nether/})).toBeNull();
    expect(renderIcon).toHaveBeenCalledWith('<minecraft:tallgrass:1>');
    open(/Равнины overworld/);
    expect(screen.getByRole('button',{name:/Корова Cow · Команд/})).toBeTruthy();
    expect(screen.queryByRole('button',{name:/Ghast Команд/})).toBeNull();
    open(/Нежить Zombie/);
    expect(detail().getByRole('heading',{name:'Условия появления'})).toBeTruthy();
    open(/^Детали$/);
    expect(detail().getByText('20')).toBeTruthy();
    expect(renderIcon).toHaveBeenCalledWith('<minecraft:rotten_flesh>');
    selectCategory(/Предметы/);
    expect(screen.getByRole('button',{name:/Алмаз/})).toBeTruthy();
  });

  test('materializes only exact location references and keeps declaration counts distinct',()=>{
    const source = [
      'Bestiary.addBiome("known", "Forest", "Лес");',
      'Bestiary.addMob("known", "Forest", "Cow");',
      'Bestiary.addMob("unknown", "Cave", "Zombie");',
      'Bestiary.addMob("unknown", "Cave", "Zombie");',
      'Bestiary.addMob("other", "Cave", "Creeper");',
      'Bestiary.addMob("bad", expression(), "Spider");',
      'Bestiary.addMob("bad2", "Cave", entity());',
      'Bestiary.addMob("bad3", null, "Spider");',
      'Bestiary.addMob("bad4", "Cave", null);',
      'Bestiary.addMob("bad5", "Cave", 12);',
      'Bestiary.addMob("bad6", "", "Spider");',
      'Bestiary.addMob("bad7", "Cave", "");',
      '// Bestiary.addMob("comment", "Cave", "Zombie");',
      'Bestiary.setMobName("Creeper", "Подрывник");'
    ].join('\n');
    render(<BookPreview source={source} filename="refs.zs" lang="ru" onEdit={()=>{}}/>);
    selectCategory(/Миры/);
    expect(screen.getAllByRole('button',{name:/Из связи/})).toHaveLength(3);
    expect(screen.queryByRole('button',{name:/bad|comment/})).toBeNull();
    open(/unknown Из связи/);
    expect(screen.getAllByRole('button',{name:/Cave unknown \/ Cave · Из связи/})).toHaveLength(1);
    open(/Cave unknown \/ Cave · Из связи/);
    open(/Зомби Zombie · Команд: 2/);
    expect(detail().getByRole('heading',{name:'Зомби'})).toBeTruthy();
    expect(detail().getByText('Каталог: боевой пропуск')).toBeTruthy();
    expect(detail().getAllByText('🌍 Связь в черновике')).toHaveLength(2);
    selectCategory(/Миры/);
    open(/Сведения: unknown/);
    expect(detail().getAllByText('Нет объявления в черновике; ниже исходные связи.')).toBeTruthy();
    selectCategory(/Миры/);
    open(/^known Из связи$/);
    expect(screen.getByRole('button',{name:/Лес known \/ Forest · Команд: 1/})).toBeTruthy();
    open(/Лес known \/ Forest/);
    expect(screen.getByRole('button',{name:/Корова Cow · Команд: 1/})).toBeTruthy();
    selectCategory(/Миры/);
    open(/other Из связи/);
    open(/Cave other \/ Cave · Из связи/);
    open(/Подрывник Creeper/);
    expect(detail().queryByText(/Каталог:/)).toBeNull();
  });

  test('world resources exist in the book only after actual article import, and reflect source edits',()=>{
    const source='Bestiary.addDimension("custom","Мой мир",null,-233);\nBestiary.addDimension("similar","Кристальный хаос",null,123);';
    const renderIcon=vi.fn((raw:string)=><span>{raw}</span>);
    const onEdit=vi.fn();
    const props={filename:'refs.zs',lang:'ru' as const,onEdit,renderIcon};
    const view=render(<BookPreview source={source} {...props}/>);
    selectCategory(/Миры/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    open(/Мой мир custom/);
    expect(screen.queryByText(/Орихалковая руда/)).toBeNull();
    const imported=appendResourceArticles('hitech',source);
    view.rerender(<BookPreview source={imported} {...props}/>);
    open(/Ресурсы мира/);
    open(/Удобный просмотр/);
    expect(detail().getByText(/Орихалковая руда/)).toBeTruthy();
    expect(detail().getByText(/Официальный источник/)).toBeTruthy();
    const card=detail().getByText(/Орихалковая руда/).closest('details')!;
    expect(card.open).toBe(false);
    fireEvent.click(card.querySelector('summary')!);
    expect(card.querySelector('a')?.href).toBe('https://cubixworld.net/autumn-update-2026');
    expect(renderIcon).toHaveBeenCalledWith('<draconicrevolt:der_orichalcumore>');
    const modified=imported.replace('Орихалковая руда —','МОЯ НОВАЯ РУДА —');
    view.rerender(<BookPreview source={modified} {...props}/>);
    expect(detail().getByText(/МОЯ НОВАЯ РУДА/)).toBeTruthy();
    expect(detail().queryByText(/Орихалковая руда —/)).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
    open(/Предыдущая страница/);
    expect(screen.getByRole('button',{name:/Ресурсы мира/})).toBeTruthy();
    view.rerender(<BookPreview source={source} {...props}/>);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
  });

  test('world shortcut opens the same authored article as the article index; no catalog fallback on any server',()=>{
    const source=[
      'Bestiary.addDimension("dup","Дубль",null,-233);',
      'Bestiary.addDimension("dup","Дубль",null,-236);',
      'Bestiary.addDimension("nether","Ад",null,-1);',
      'Bestiary.addBiome("nether","Hell","Биом ада");',
      'Bestiary.addMob("nether","Hell","Zombie");',
      'Bestiary.addArticle("cubix_world_resources_minus_233","Моя статья");',
      'Bestiary.addArticleText("cubix_world_resources_minus_233","Только мои данные");'
    ].join('\n');
    const imported=appendResourceArticles('hitech',source);
    render(<BookPreview source={imported} filename="refs.zs" lang="ru" onEdit={()=>{}}/>);
    selectCategory(/Миры/);
    open(/Дубль dup/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    selectCategory(/Миры/);
    open(/Ресурсы мира: Ад/);
    open(/Удобный просмотр/);
    expect(detail().getByText(/Адский камень/)).toBeTruthy();
    open(/^Ад$/);
    expect(screen.getByRole('button',{name:/Биом ада nether/})).toBeTruthy();
    selectCategory(/Статьи/);
    open(/Ресурсы: Ад/);
    expect(detail().getByText(/Адский камень/)).toBeTruthy();
    cleanup();
    render(<BookPreview source={source} filename="refs.zs" lang="ru" onEdit={()=>{}}/>);
    selectCategory(/Миры/);
    open(/Ад nether/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    selectCategory(/Статьи/);
    open(/Моя статья/);
    expect(detail().getByText('Только мои данные')).toBeTruthy();
  });

  test('page flip returns real slices, mobile renders one leaf',()=>{
    const source=Array.from({length:25},(_,i)=>'Bestiary.addItem(<minecraft:item'+i+'>);').join('\n');
    render(<BookPreview source={source} filename="many.zs" lang="ru" onEdit={()=>{}}/>);
    expect(document.querySelectorAll('.bookp-sheet')).toHaveLength(2);
    selectCategory(/Предметы/);
    expect(screen.getAllByRole('button',{name:/minecraft:item/})).toHaveLength(12);
    open(/Следующая страница/);
    expect(screen.getByRole('button',{name:/minecraft:item12>/})).toBeTruthy();
    expect(screen.queryByRole('button',{name:/minecraft:item0>/})).toBeNull();
    open(/Предыдущая страница/);
    expect(screen.getByRole('button',{name:/minecraft:item0>/})).toBeTruthy();
    cleanup();
    vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
    render(<BookPreview source={source} filename="many.zs" lang="ru" onEdit={()=>{}}/>);
    expect(document.querySelectorAll('.bookp-sheet')).toHaveLength(1);
    expect(document.querySelector('.bookp-spine')).toBeNull();
    selectCategory(/Предметы/);
    expect(screen.getAllByRole('button',{name:/minecraft:item/})).toHaveLength(6);
  });
  test('game article view formats native color codes and explicit page breaks without website-only cards',()=>{
    vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
    const source=['Bestiary.addArticle("native","Книга");','Bestiary.addArticleHeading("native","Заголовок");','Bestiary.addArticleText("native","§lВажный текст§r");','Bestiary.addArticleBreak("native");','Bestiary.addArticleText("native","Вторая страница");'].join('\n');
    render(<BookPreview source={source} filename="book.zs" lang="ru" onEdit={()=>{}}/>);
    selectCategory(/Статьи/);open(/Книга native/);
    expect(screen.getByRole('button',{name:/Вид в игре/}).getAttribute('aria-pressed')).toBe('true');
    expect(detail().getByText('Важный текст').style.fontWeight).toBe('700');
    expect(detail().queryByText('Вторая страница')).toBeNull();
    open(/Следующая страница/);expect(detail().getByText('Вторая страница')).toBeTruthy();
    expect(detail().queryByText('Важный текст')).toBeNull();
  });

});

test('verified spawn articles appear directly in the biome chapter without inventing world bindings',()=>{
  const source=script+'\nBestiary.addArticle("cubix_biome_spawn_1", "Равнины (ID 1)");\nBestiary.addArticleText("cubix_biome_spawn_1", "Зомби: вес 100; группа 1–4");\n';
  render(<BookPreview source={source} filename="cubixbestiary.zs" lang="ru" onEdit={()=>{}}/>);
  selectCategory(/Биомы.*1 спавн/);
  open(/Равнины \(ID 1\).*Реестр спавна/);
  expect(detail().getByText('Зомби: вес 100; группа 1–4')).toBeTruthy();
  expect(detail().getByRole('heading',{name:'Равнины (ID 1)'})).toBeTruthy();
});
