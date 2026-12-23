import { useEffect, useRef, useState } from 'react';
import { type Command, type Lang } from './catalog';
import { applyEntry, initialValues } from './formLogic';
import type { BestiaryCall } from './script';
const accents = [
  '✨',
  '🌿',
  '🔥',
  '❄️',
  '💎',
  '🧟',
  '🕷️',
  '💀',
  '🛡️',
  '❤️',
  '🗝️',
  '📜',
  '⭐',
  '🌙',
  '⚒️',
  '👑',
  '§6',
  '§a',
  '§c',
  '§r'
];
export function EntryForm({
  spec,
  call,
  source,
  lang,
  suggested,
  onChange,
  onStaged,
  onDelete
}: {
  spec: Command;
  call: BestiaryCall | null;
  source: string;
  lang: Lang;
  suggested?: string[];
  onChange: (value: string) => void;
  onStaged: (dirty: boolean) => void;
  onDelete: () => void;
}) {
  const ru = lang === 'ru';
  const [values, set] = useState(() => suggested ?? initialValues(spec, call));
  const [error, fail] = useState('');
  const [palette, pick] = useState(false);
  const target = useRef<{ index: number; start: number; end: number } | null>(
    null
  );
  const node = useRef<HTMLFormElement>(null);
  const locked = Boolean(
    call && (!call.editable || call.args.length > spec.fields.length)
  );
  const baseline = initialValues(spec, call);
  const dirty = values.some((v, i) => v !== baseline[i]);
  useEffect(() => {
    onStaged(dirty);
    return () => onStaged(false);
  }, [dirty, onStaged]);
  const setOne = (i: number, v: string) => {
    fail('');
    set((old) => old.map((x, j) => (j === i ? v : x)));
  };
  const track = (i: number, t: HTMLInputElement | HTMLTextAreaElement) => {
    if (['str', 'text'].includes(spec.fields[i].kind))
      target.current = {
        index: i,
        start: t.selectionStart ?? values[i].length,
        end: t.selectionEnd ?? values[i].length
      };
  };
  function addSymbol(symbol: string) {
    const at =
      target.current ??
      (() => {
        const index = spec.fields.findIndex((f) =>
          ['desc', 'name', 'text', 'heading', 'note', 'caption'].includes(f.id)
        );
        return index >= 0
          ? { index, start: values[index].length, end: values[index].length }
          : null;
      })();
    if (!at) return;
    const value = values[at.index];
    const cursor = at.start + symbol.length;
    setOne(at.index, value.slice(0, at.start) + symbol + value.slice(at.end));
    target.current = { index: at.index, start: cursor, end: cursor };
    requestAnimationFrame(() => {
      const el = node.current?.querySelector<
        HTMLInputElement | HTMLTextAreaElement
      >('[data-field-index="' + at.index + '"]');
      el?.focus();
      el?.setSelectionRange(cursor, cursor);
    });
  }
  return (
    <form
      className="best-form"
      ref={node}
      onSubmit={(e) => {
        e.preventDefault();
        try {
          onChange(applyEntry(source, spec, values, call, lang));
        } catch (e) {
          fail(e instanceof Error ? e.message : String(e));
        }
      }}
    >
      <header className="best-titleline">
        <div>
          <div className="best-kicker">
            {call
              ? ru
                ? 'ПРАВКА ЗАПИСИ'
                : 'EDIT ENTRY'
              : ru
                ? 'НОВАЯ ЗАПИСЬ'
                : 'NEW ENTRY'}
          </div>
          <h2>{spec[lang]}</h2>
        </div>
        <code>{spec.name}</code>
      </header>
      {locked && (
        <p className="best-warn">
          {ru
            ? 'В строке есть выражение или неизвестные аргументы. Для точной правки откройте «Исходник».'
            : 'Complex expression or unknown arguments: use Source to edit this line.'}
        </p>
      )}
      <fieldset disabled={locked}>
        <div className="best-fields">
          {spec.fields.map((f, i) => {
            const text = f.optional ? (ru ? 'необязательно' : 'optional') : '';
            const shared = {
              id: 'best-input-' + i,
              'data-field-index': i,
              value: values[i] ?? '',
              placeholder:
                f.hint ??
                (f.kind === 'url'
                  ? 'https://static.cubixworld.net/…'
                  : ru
                    ? 'Введите значение…'
                    : 'Enter value…')
            };
            return (
              <label
                className={
                  ['text', 'url', 'item', 'entry'].includes(f.kind)
                    ? 'best-wide'
                    : ''
                }
                key={f.id}
              >
                <span>
                  {f[lang]} <small>{text}</small>
                </span>
                {f.kind === 'position' ? (
                  <select
                    {...shared}
                    onChange={(e) => setOne(i, e.target.value)}
                  >
                    {['', 'left', 'right', 'center', 'full'].map((v) => (
                      <option key={v} value={v}>
                        {v || '—'}
                      </option>
                    ))}
                  </select>
                ) : f.kind === 'text' ? (
                  <textarea
                    {...shared}
                    rows={3}
                    onSelect={(e) => track(i, e.currentTarget)}
                    onChange={(e) => {
                      setOne(i, e.target.value);
                      track(i, e.target);
                    }}
                  />
                ) : (
                  <input
                    {...shared}
                    type="text"
                    inputMode={f.kind === 'number' ? 'decimal' : 'text'}
                    onFocus={(e) => track(i, e.target)}
                    onSelect={(e) => track(i, e.currentTarget)}
                    onChange={(e) => {
                      setOne(i, e.target.value);
                      track(i, e.target);
                    }}
                  />
                )}
              </label>
            );
          })}
        </div>
        {spec.fields.some((f) =>
          ['name', 'desc', 'text', 'heading', 'caption', 'note'].includes(f.id)
        ) && (
          <div className="best-palette">
            <button
              type="button"
              aria-expanded={palette}
              onClick={() => pick(!palette)}
            >
              😊 {ru ? 'Эмодзи и цвета' : 'Emoji & colours'}
            </button>
            {palette && (
              <div>
                {accents.map((a) => (
                  <button
                    type="button"
                    key={a}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addSymbol(a)}
                  >
                    {a}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="best-warn">
          {error}
        </p>
      )}
      {spec.name === 'remove' && (
        <small className="best-warn">
          {ru
            ? 'Это добавляет инструкцию remove в файл. Сам сайт не удаляет ничего в игре.'
            : 'This writes a remove instruction to the file, not to the game.'}
        </small>
      )}
      <footer className="best-row">
        <button type="submit" className="best-primary" disabled={locked}>
          {call ? '✓ ' : '＋ '}
          {call
            ? ru
              ? 'Применить к файлу'
              : 'Apply to file'
            : ru
              ? 'Добавить в файл'
              : 'Add to file'}
        </button>
        {call && !locked && (
          <button type="button" onClick={onDelete}>
            🗑 {ru ? 'Убрать строку' : 'Remove line'}
          </button>
        )}
      </footer>
    </form>
  );
}
