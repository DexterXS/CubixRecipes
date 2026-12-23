import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { BookPreview } from './BookPreview';

afterEach(cleanup);

const script = [
  'import mods.cubixbestiary.Bestiary;',
  'Bestiary.addDimension("overworld", "Верхний мир", null, 0);',
  'Bestiary.addBiome("overworld", "Plains", "Равнины");',
  'Bestiary.addMob("overworld", "Plains", "Zombie");',
  'Bestiary.addMob("nether", "Hell", "Zombie");',
  'Bestiary.setMobName("Zombie", "Нежить");',
  'Bestiary.setMobDescription("Zombie", "Медленный мертвец");',
  'Bestiary.setMobHealth("Zombie", "20");',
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
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Разделы предпросмотра' })).getByRole('button', { name }));
}
function detail() { return within(screen.getByRole('region', { name: 'Страница предпросмотра' })); }

describe('read-only bestiary preview', () => {
  test('shows actual draft data, switches sections, groups mob records and searches', () => {
    render(<BookPreview source={script} filename="cubixbestiary.zs" lang="ru" onEdit={() => {}} />);
    expect(screen.getByRole('heading', { name: 'Верхний мир' })).toBeTruthy();
    expect(screen.queryByText('FakeMob')).toBeNull();
    expect(screen.getByText('Неизвестных команд: 1')).toBeTruthy();
    selectCategory(/Мобы/);
    expect(detail().getByRole('heading', { name: /Нежить/ })).toBeTruthy();
    expect(detail().getByText('20')).toBeTruthy();
    expect(detail().getByText('Медленный мертвец')).toBeTruthy();
    expect(detail().getByText('<minecraft:rotten_flesh>')).toBeTruthy();
    expect(detail().getByText('Hell')).toBeTruthy();
    expect(detail().getByText('https://static.cubixworld.net/x.png')).toBeTruthy();
    expect(document.querySelector('img')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Cow' } });
    expect(detail().getByRole('heading', { name: /Cow/ })).toBeTruthy();
    expect(detail().queryByText('<minecraft:rotten_flesh>')).toBeNull();
  });

  test('visibility directives are represented as authored records, never applied to preview', () => {
    render(<BookPreview source={script} filename="x.zs" lang="ru" onEdit={() => {}} />);
    selectCategory(/Мобы/);
    expect(detail().getByRole('heading', { name: 'Нежить' })).toBeTruthy();
    selectCategory(/Видимость/);
    expect(detail().getByText('Убрать запись из книги')).toBeTruthy();
    expect(detail().getByRole('heading', { name: 'mob/Zombie' })).toBeTruthy();
    expect(screen.getByText(/Автогенерация, скрытие и удаление в игре не выполняются/)).toBeTruthy();
  });

  test('shows article paragraphs and breaks in original order; differentiates tabs from groups sharing ID', () => {
    render(<BookPreview source={script} filename="x.zs" lang="ru" onEdit={() => {}} />);
    selectCategory(/Статьи/);
    const first = detail().getByText('Первый абзац');
    const pageBreak = detail().getByText(/Разрыв страницы/);
    const second = detail().getByText('Второй абзац');
    expect(first.compareDocumentPosition(pageBreak) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pageBreak.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    selectCategory(/Группы и вкладки/);
    expect(detail().getByRole('heading', { name: 'Гайды' })).toBeTruthy();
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
    expect(screen.getByText(/Draft commands: 0/)).toBeTruthy();
  });
});
