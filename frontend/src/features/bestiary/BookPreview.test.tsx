import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BookPreview } from './BookPreview';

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
    expect(detail().getByText('В группу')).toBeTruthy();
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

  test('world resources are supplementary PC data matched only by exact dimension ID',()=>{
    const source = 'Bestiary.addDimension("custom", "Мой мир", null, -233);\nBestiary.addDimension("similar", "Кристальный хаос", null, 123);\nBestiary.addDimension("crystal", "Кристаллы", null, -236);';
    const renderIcon=vi.fn((raw:string)=><span>{raw}</span>);
    const onEdit=vi.fn();
    render(<BookPreview source={source} filename="refs.zs" lang="ru" server="hitech" onEdit={onEdit} renderIcon={renderIcon}/>);
    selectCategory(/Миры/);
    open(/Мой мир custom/);
    open(/Ресурсы мира · 1/);
    const guide=within(screen.getByRole('region',{name:'Справочник ресурсов'}));
    expect(guide.getByText('Орихалковая руда')).toBeTruthy();
    expect(guide.getByText('Официальный источник')).toBeTruthy();
    expect(guide.getAllByRole('link',{name:/Источник/}).every(node=>node.getAttribute('href')==='https://cubixworld.net/autumn-update-2026')).toBe(true);
    expect(renderIcon).toHaveBeenCalledWith('<draconicrevolt:der_orichalcumore>');
    expect(onEdit).not.toHaveBeenCalled();
    open(/Предыдущая страница/);
    expect(screen.getByRole('button',{name:/Ресурсы мира · 1/})).toBeTruthy();
    selectCategory(/Миры/);
    open(/Кристаллы crystal/);
    open(/Ресурсы мира · 1/);
    expect(screen.getByText('Точный ID неизвестен')).toBeTruthy();
    selectCategory(/Миры/);
    open(/Кристальный хаос similar/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    cleanup();
    render(<BookPreview source={source} filename="refs.zs" lang="ru" server="hitech-mobile" onEdit={onEdit}/>);
    selectCategory(/Миры/);
    open(/Мой мир custom/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
  });

  test('conflicting or nonnumeric declarations are never enriched; Nether guide paginates independently',()=>{
    const source=[
      'Bestiary.addDimension("dup", "Дубль", null, -233);',
      'Bestiary.addDimension("dup", "Дубль", null, -236);',
      'Bestiary.addDimension("string_id", "Строка", null, "-233");',
      'Bestiary.addDimension("nether", "Ад", null, -1);',
      'Bestiary.addBiome("nether","Hell","Биом ада");',
      'Bestiary.addMob("nether","Hell","Zombie");',
    ].join('\n');
    render(<BookPreview source={source} filename="refs.zs" lang="ru" server="hitech" onEdit={()=>{}}/>);
    selectCategory(/Миры/);
    open(/Дубль dup/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    selectCategory(/Миры/);
    open(/Строка string_id/);
    expect(screen.queryByRole('button',{name:/Ресурсы мира/})).toBeNull();
    selectCategory(/Миры/);
    open(/Ад nether/);
    open(/Ресурсы мира · 46/);
    expect(screen.getByText('Адский камень')).toBeTruthy();
    open(/Следующая страница/);
    expect(screen.queryByText('Адский камень')).toBeNull();
    expect(screen.getByText('2 / 8')).toBeTruthy();
    open(/^Ад$/);
    expect(screen.getByRole('button',{name:/Биом ада nether/})).toBeTruthy();
    open(/Биом ада nether/);
    expect(screen.getByRole('button',{name:/Зомби/})).toBeTruthy();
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
});
