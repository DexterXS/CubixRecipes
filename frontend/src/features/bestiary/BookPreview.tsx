import { useMemo, useState } from 'react';
import { categories, commandByName, type Category, type Lang } from './catalog';
import { scanBestiary, type BestiaryCall } from './script';
import './bookPreview.css';

type Props = { source: string; filename: string; lang: Lang; onEdit: () => void };
type Page = {
  key: string;
  id: string;
  category: Category;
  name: string;
  description: string;
  records: BestiaryCall[];
};
type Book = {
  pages: Map<Category, Page[]>;
  known: number;
  unknown: number;
  opaque: number;
};

function argument(call: BestiaryCall, index: number) {
  const arg = call.args[index];
  return arg?.kind === 'null' ? '' : arg?.text ?? arg?.raw ?? '';
}

function identity(call: BestiaryCall, category: Category): { key: string; id: string } {
  const args = call.args;
  const a = argument(call, 0), b = argument(call, 1);
  // Dynamic identities are deliberately left as distinct authored records.
  if (!call.editable) return { key: 'raw@' + call.start, id: a || call.name };
  if (category === 'biomes') return { key: JSON.stringify([a, b]), id: a + ' / ' + b };
  if (category === 'mobs' && call.name === 'addMob') {
    const id = argument(call, 2);
    return { key: id, id };
  }
  if (category === 'groups') {
    const group = call.name === 'addGroup' || call.name === 'addToGroup';
    const id = call.name === 'addGroup' ? b : a;
    return { key: (group ? 'group/' : 'tab/') + id, id: (group ? 'group/' : 'tab/') + id };
  }
  if (!args.length || !a) return { key: 'record@' + call.start, id: call.name };
  return { key: a, id: a };
}

function buildBook(source: string): Book {
  const byCategory = new Map<Category, Map<string, Page>>();
  let known = 0, unknown = 0, opaque = 0;
  for (const call of scanBestiary(source)) {
    const command = commandByName.get(call.name);
    if (!command) { unknown++; continue; }
    known++;
    if (!call.editable) opaque++;
    const category = command.category;
    let group = byCategory.get(category);
    if (!group) { group = new Map(); byCategory.set(category, group); }
    const { key, id } = identity(call, category);
    let page = group.get(key);
    if (!page) {
      page = { key, id, category, name: id, description: '', records: [] };
      group.set(key, page);
    }
    page.records.push(call);
    if (!call.editable) continue;
    // A title/summary is an authored value in the document, not a computed
    // in-game property or an assertion that the record exists at runtime.
    const nameAt = ['addDimension', 'addChest', 'addTrader', 'addTraderMarket', 'addTab', 'addArticle', 'setMobName'].includes(call.name) ? 1 :
      ['addBiome', 'addGroup'].includes(call.name) ? 2 : -1;
    const descAt = ['setMobDescription', 'setMobLore', 'addItem', 'addArticleText'].includes(call.name) ? 1 :
      ['addChest', 'addTrader', 'addTraderMarket'].includes(call.name) ? 3 : -1;
    if (nameAt >= 0 && argument(call, nameAt)) page.name = argument(call, nameAt);
    // Keep an actual excerpt for the index, while preserving all source
    // records (including repeated overrides) in the selected page.
    if (descAt >= 0 && !page.description) page.description = argument(call, descAt);
  }
  const pages = new Map<Category, Page[]>();
  byCategory.forEach((value, category) => pages.set(category, Array.from(value.values())));
  return { pages, known, unknown, opaque };
}

function Record({ call, lang }: { call: BestiaryCall; lang: Lang }) {
  const spec = commandByName.get(call.name)!;
  if (!call.editable) {
    return <article className="bookp-record bookp-opaque">
      <b>{spec[lang]}</b>
      <small>{lang === 'ru' ? 'Выражение в исходнике · строка' : 'Source expression · line'} {call.line}</small>
      <code>{call.name}({call.args.map(arg => arg.raw).join(', ')})</code>
    </article>;
  }
  if (call.name === 'addArticleHeading') return <h3 className="bookp-heading"><small>{lang === 'ru' ? 'Подзаголовок' : 'Heading'}</small>{argument(call, 1)}</h3>;
  if (call.name === 'addArticleText') return <p className="bookp-paragraph">{argument(call, 1)}</p>;
  if (call.name === 'addArticleBreak') return <div className="bookp-pagebreak"><span>◆ {lang === 'ru' ? 'Разрыв страницы' : 'Page break'}</span></div>;
  return <article className="bookp-record">
    <div className="bookp-record-head"><span>{spec[lang]}</span><small>{lang === 'ru' ? 'стр.' : 'L'} {call.line}</small></div>
    {!!call.args.length && <dl className="bookp-data">
      {call.args.map((arg, index) => {
        if (arg.kind === 'null') return null;
        const field = spec.fields[index];
        const value = argument(call, index);
        return <div key={index}><dt>{field ? field[lang] : (lang === 'ru' ? 'Аргумент ' : 'Argument ') + (index + 1)}</dt>
          <dd className={arg.kind === 'item' ? 'bookp-code' : ''}>{value || (lang === 'ru' ? '(пустая строка)' : '(empty string)')}</dd></div>;
      })}
    </dl>}
  </article>;
}

export function BookPreview({ source, filename, lang, onEdit }: Props) {
  const ru = lang === 'ru';
  const book = useMemo(() => buildBook(source), [source]);
  const first = categories.find(([cat]) => book.pages.get(cat)?.length)?.[0] ?? 'worlds';
  const [picked, setPicked] = useState<Category | null>(null);
  const category = picked ?? first;
  const [query, setQuery] = useState('');
  const [pageKey, setPageKey] = useState<string | null>(null);
  const [limit, setLimit] = useState(40);
  const [recordLimit, setRecordLimit] = useState(40);
  const pages = book.pages.get(category) ?? [];
  const needle = query.trim().toLocaleLowerCase();
  const shown = useMemo(() => pages.filter(page => !needle ||
    [page.name, page.id, page.description, ...page.records.flatMap(call =>
      [call.name, commandByName.get(call.name)?.[lang] ?? '', ...call.args.map(arg => arg.text ?? arg.raw)]
    )].some(value => value.toLocaleLowerCase().includes(needle))), [pages, needle, lang]);
  const selected = shown.find(page => page.key === pageKey) ?? shown[0] ?? null;
  const section = categories.find(([cat]) => cat === category)!;
  return <section className="bookp" aria-label={ru ? 'Просмотр бестиария' : 'Bestiary preview'}>
    <header className="bookp-cover">
      <div className="bookp-cover-icon" aria-hidden="true">📖</div>
      <div className="bookp-cover-text">
        <small>CUBIXWORLD · {ru ? 'ПОЛЕВОЙ СПРАВОЧНИК' : 'FIELD GUIDE'}</small>
        <h2>{ru ? 'Бестиарий' : 'Bestiary'}</h2>
        <p>{filename} · {ru ? 'Команд в черновике:' : 'Draft commands:'} {book.known}</p>
      </div>
      <button className="bookp-edit" type="button" onClick={onEdit}>✎ {ru ? 'Редактировать' : 'Edit book'}</button>
    </header>
    <p className="bookp-disclaimer">
      {ru ? 'Предпросмотр записей черновика, не содержимого игры. Автогенерация, скрытие и удаление в игре не выполняются.' :
        'Preview of draft records, not game contents. Automatic content, hiding and removal are not evaluated.'}
      {!!book.unknown && <span>{ru ? 'Неизвестных команд:' : 'Unknown commands:'} {book.unknown}</span>}
      {!!book.opaque && <span>{ru ? 'Записей с выражениями:' : 'Expression records:'} {book.opaque}</span>}
    </p>
    <nav className="bookp-tabs" aria-label={ru ? 'Разделы предпросмотра' : 'Preview sections'}>
      {categories.map(([id, emoji, r, e]) =>
        <button type="button" key={id} aria-pressed={category === id}
          onClick={() => { setPicked(id); setPageKey(null); setQuery(''); setLimit(40); setRecordLimit(40); }}>
          <span aria-hidden="true">{emoji}</span> {ru ? r : e} <small>{book.pages.get(id)?.length ?? 0}</small>
        </button>
      )}
    </nav>
    <div className="bookp-spread">
      <aside className="bookp-index">
        <div className="bookp-overline">{ru ? 'ОГЛАВЛЕНИЕ' : 'CONTENTS'}</div>
        <h3>{section[1]} {section[ru ? 2 : 3]}</h3>
        <label><span className="bookp-sr-only">{ru ? 'Поиск в этом разделе' : 'Search this section'}</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPageKey(null); setLimit(40); setRecordLimit(40); }} placeholder={ru ? 'Поиск в разделе…' : 'Search this section…'}/></label>
        <p className="bookp-index-count">{ru ? 'Записей черновика:' : 'Draft entries:'} {shown.length} / {pages.length}</p>
        <div className="bookp-index-list">
          {shown.slice(0, limit).map(page => <button key={page.key} type="button" aria-pressed={selected?.key === page.key} onClick={() => { setPageKey(page.key); setRecordLimit(40); }}>
            <strong>{page.name}</strong>
            <small>{page.name !== page.id && <>{page.id} · </>}{ru ? 'Команд:' : 'Commands:'} {page.records.length}</small>
            {!!page.description && <span>{page.description}</span>}
          </button>)}
          {!shown.length && <p className="bookp-empty">{needle ? (ru ? 'Совпадений нет.' : 'No matches.') :
            (ru ? 'В этом разделе пока нет записей.' : 'This section has no draft entries yet.')}</p>}
          {limit < shown.length && <button type="button" onClick={() => setLimit(limit + 40)}>{ru ? 'Показать ещё' : 'Show more'}</button>}
        </div>
      </aside>
      <section className="bookp-leaf" aria-label={ru ? 'Страница предпросмотра' : 'Preview page'}>
        {selected ? <>
          <div className="bookp-overline">{ru ? 'СТРАНИЦА ЧЕРНОВИКА' : 'DRAFT PAGE'} · {selected.records.length}</div>
          <div className="bookp-title"><span aria-hidden="true">{section[1]}</span><div><h3>{selected.name}</h3>{selected.name !== selected.id && <code>{selected.id}</code>}</div></div>
          <div className="bookp-records">{selected.records.slice(0, recordLimit).map(call => <Record key={call.start} call={call} lang={lang}/>)}
            {recordLimit < selected.records.length && <button type="button" onClick={() => setRecordLimit(v => v + 40)}>{ru ? 'Показать ещё команды' : 'Show more commands'}</button>}</div>
          <footer className="bookp-page-number">◆ {pages.indexOf(selected) + 1} / {pages.length} ◆</footer>
        </> : <div className="bookp-placeholder"><span aria-hidden="true">📜</span><h3>{ru ? 'Чистая страница' : 'A blank page'}</h3><p>{ru ? 'Выберите другой раздел или добавьте записи в редакторе.' : 'Select another section or add entries in the editor.'}</p><button type="button" onClick={onEdit}>{ru ? 'Добавить записи' : 'Add entries'}</button></div>}
      </section>
    </div>
  </section>;
}
