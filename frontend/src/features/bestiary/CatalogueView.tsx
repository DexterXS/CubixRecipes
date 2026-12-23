import { useState, useMemo } from 'react';
import {
  categories,
  commandByName,
  commands,
  type Category,
  type Lang
} from './catalog';
import { EntryForm } from './EntryForm';
import { initialValues } from './formLogic';
import { scanBestiary, removeCall, type BestiaryCall } from './script';
type Selection = { at: number | null; name: string; prefill?: string[] };
function entryKey(c: BestiaryCall) {
  const arg = c.args[c.name === 'addMob' ? 2 : 0];
  return arg?.text ?? arg?.raw ?? '';
}
const related: Partial<Record<Category, string[]>> = {
  mobs: ['setMobDescription', 'setMobHealth', 'addMobDrop'],
  chests: ['addChestItem', 'setChestPlace'],
  traders: ['addTrade', 'setTraderPlace'],
  articles: ['addArticleText', 'addArticleHeading', 'addArticleImage'],
  items: ['setItemImage']
};
export function CatalogueView({
  source,
  lang,
  patch,
  goRaw,
  allowSwitch,
  setStaged
}: {
  source: string;
  lang: Lang;
  patch: (s: string) => void;
  goRaw: () => void;
  allowSwitch: () => boolean;
  setStaged: (b: boolean) => void;
}) {
  const ru = lang === 'ru';
  const [cat, setCat] = useState<Category>('worlds');
  const [search, find] = useState('');
  const [limit, more] = useState(40);
  const [sel, select] = useState<Selection>({ at: null, name: 'addDimension' });
  const [serial, rekey] = useState(0);
  const calls = useMemo(() => scanBestiary(source), [source]);
  const known = calls.filter((c) => commandByName.has(c.name));
  const scoped = known.filter(
    (c) => commandByName.get(c.name)!.category === cat
  );
  const query = search.trim().toLowerCase();
  const found = scoped.filter(
    (c) =>
      !query ||
      [
        commandByName.get(c.name)![lang],
        c.name,
        ...c.args.map((a) => a.text ?? a.raw)
      ].some((s) => s.toLowerCase().includes(query))
  );
  const catInfo = categories.find((c) => c[0] === cat)!;
  const spec = commandByName.get(sel.name)!;
  const selected =
    sel.at === null
      ? null
      : (calls.find((c) => c.start === sel.at && c.name === sel.name) ?? null);
  const change = (v: Selection) => {
    select(v);
    rekey((x) => x + 1);
    setStaged(false);
  };
  const start = (name: string, seed?: string) => {
    if (!allowSwitch()) return;
    const spec = commandByName.get(name)!;
    const values = initialValues(spec, null);
    if (seed) values[0] = seed;
    change({ at: null, name, prefill: values });
  };
  const setCategory = (c: Category) => {
    if (c === cat || !allowSwitch()) return;
    setCat(c);
    find('');
    more(40);
    change({ at: null, name: commands.find((x) => x.category === c)!.name });
  };
  const relatedEntries = selected
    ? scoped.filter(
        (c) => entryKey(c) === entryKey(selected) && c.start !== selected.start
      )
    : [];
  return (
    <div className="best-catalog">
      <nav
        className="best-cats"
        aria-label={ru ? 'Разделы книги' : 'Book sections'}
      >
        {categories.map(([id, emoji, r, e]) => (
          <button
            type="button"
            key={id}
            aria-pressed={cat === id}
            onClick={() => setCategory(id)}
          >
            <span>{emoji}</span>
            {ru ? r : e}
            <small>
              {
                known.filter((c) => commandByName.get(c.name)!.category === id)
                  .length
              }
            </small>
          </button>
        ))}
      </nav>
      <div className="best-grid">
        <section className="best-list best-box">
          <div className="best-list-head">
            <div className="best-kicker">{ru ? 'ОГЛАВЛЕНИЕ' : 'CONTENTS'}</div>
            <h2>
              {catInfo[1]} {catInfo[ru ? 2 : 3]}
            </h2>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => {
              find(e.target.value);
              more(40);
            }}
            aria-label={ru ? 'Поиск записей' : 'Find entries'}
            placeholder={
              ru ? 'Поиск по названию или ID…' : 'Search by name or ID…'
            }
          />
          <div className="best-records">
            {found.slice(0, limit).map((c) => (
              <button
                type="button"
                key={c.start}
                aria-pressed={c.start === selected?.start}
                onClick={() =>
                  allowSwitch() && change({ at: c.start, name: c.name })
                }
              >
                <strong>{entryKey(c) || c.name}</strong>
                <span>
                  {commandByName.get(c.name)![lang]} · {ru ? 'стр.' : 'L'}{' '}
                  {c.line}
                </span>
              </button>
            ))}
          </div>
          {found.length === 0 && (
            <p className="best-empty">
              {query
                ? ru
                  ? 'Совпадений нет.'
                  : 'No matches.'
                : ru
                  ? 'Здесь пока нет записей. Выберите действие в редакторе.'
                  : 'No entries yet. Choose an editor action.'}
            </p>
          )}
          {limit < found.length && (
            <button type="button" onClick={() => more(limit + 40)}>
              {ru ? 'Показать ещё' : 'Show more'}
            </button>
          )}
          {calls.length !== known.length && (
            <button type="button" onClick={goRaw}>
              {ru ? 'Неизвестные команды' : 'Unknown commands'} ·{' '}
              {calls.length - known.length} ↗
            </button>
          )}
        </section>
        <div className="best-desk">
          <div className="best-selector">
            <label>
              {ru ? 'Действие' : 'Action'}{' '}
              <select
                aria-label={ru ? 'Действие' : 'Action'}
                value={spec.name}
                onChange={(e) => start(e.target.value)}
              >
                {commands
                  .filter((c) => c.category === cat)
                  .map((c) => (
                    <option value={c.name} key={c.name}>
                      {c[lang]}
                    </option>
                  ))}
              </select>
            </label>
            <button type="button" onClick={() => start(spec.name)}>
              ＋ {ru ? 'Новая' : 'New'}
            </button>
          </div>
          <div className="best-box">
            <EntryForm
              key={serial}
              spec={spec}
              call={selected}
              suggested={sel.prefill}
              source={source}
              lang={lang}
              onStaged={setStaged}
              onChange={(next) => {
                const origin = selected?.start ?? source.length;
                const rec = scanBestiary(next).find(
                  (c) => c.start >= origin && c.name === spec.name
                );
                if (!rec)
                  throw Error(
                    ru
                      ? 'Не удалось проверить строку; файл не изменён.'
                      : 'Entry could not be verified; document unchanged.'
                  );
                patch(next);
                change({ at: rec.start, name: spec.name });
              }}
              onDelete={() => {
                if (
                  selected &&
                  window.confirm(
                    ru
                      ? 'Убрать только эту строку из черновика?'
                      : 'Remove this single statement from the draft?'
                  )
                ) {
                  patch(removeCall(source, selected));
                  change({ at: null, name: spec.name });
                }
              }}
            />
          </div>
          {selected && (
            <aside className="best-summary">
              <div className="best-kicker">
                {ru ? 'СТРАНИЦА КНИГИ' : 'BOOK PAGE'}
              </div>
              <h3>
                {catInfo[1]} {entryKey(selected)}
              </h3>
              <div className="best-row">
                {(related[cat] ?? []).map((name) => (
                  <button
                    key={name}
                    onClick={() => start(name, entryKey(selected))}
                  >
                    ＋ {commandByName.get(name)![lang]}
                  </button>
                ))}
              </div>
              {relatedEntries.slice(0, 6).map((c) => (
                <p key={c.start}>
                  <b>{commandByName.get(c.name)![lang]}:</b>{' '}
                  {c.args
                    .slice(1)
                    .map((a) => a.text ?? a.raw)
                    .join(' · ')}
                </p>
              ))}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
