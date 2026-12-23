import { splitTopLevelAlternatives } from '../recipe-editor/recipeIngredientRaw';
import type { Command, Lang } from './catalog';
import {
  appendArgument,
  appendCall,
  quoteString,
  replaceArgument,
  scanBestiary,
  type BestiaryCall
} from './script';
const allowedUrl = (v: string) => {
  try {
    const u = new URL(v);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'static.cubixworld.net' &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.pathname.length > 1
    );
  } catch {
    return false;
  }
};
export function initialValues(spec: Command, call: BestiaryCall | null) {
  return spec.fields.map((f, i) => {
    const a = call?.args[i];
    if (!a) return f.id === 'buy2' ? 'null' : '';
    return a.kind === 'string' ? (a.text ?? a.raw) : a.raw;
  });
}
export function argExpressions(
  spec: Command,
  values: string[],
  original: BestiaryCall | null,
  lang: Lang
) {
  const ru = lang === 'ru';
  const base = initialValues(spec, original);
  let length = spec.fields.length;
  while (
    length > 0 &&
    spec.fields[length - 1].optional &&
    values[length - 1] === '' &&
    length > (original?.args.length ?? 0)
  )
    length--;
  const result = spec.fields.slice(0, length).map((field, i) => {
    const v = values[i] ?? '';
    const arg = original?.args[i];
    if (arg && v === base[i]) return arg.raw;
    const err = (ruMsg: string, enMsg: string) => {
      throw Error(field[lang] + ': ' + (ru ? ruMsg : enMsg));
    };
    if (v === '' && field.optional) return 'null';
    const canClear =
      i === 1 &&
      [
        'setMobTime',
        'setMobHeight',
        'setMobHealth',
        'setMobAttack',
        'setChestPlace',
        'setTraderPlace'
      ].includes(spec.name);
    if (!v.trim() && !canClear) err('заполните поле', 'value is required');
    if (field.kind === 'number') {
      if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v) || !Number.isFinite(Number(v)))
        err('нужно число', 'enter a number');
      if (
        ['width', 'picHeight', 'min', 'max', 'cloneTab', 'dimId'].includes(
          field.id
        ) &&
        !Number.isInteger(Number(v))
      )
        err('нужно целое число', 'enter an integer');
      if (
        ['width', 'picHeight', 'min', 'max'].includes(field.id) &&
        Number(v) < 0
      )
        err('значение меньше нуля', 'value must be nonnegative');
      if (field.id === 'chance' && (Number(v) < 0 || Number(v) > 100))
        err('от 0 до 100', 'range 0–100');
      return v;
    }
    if (field.kind === 'url' && !allowedUrl(v))
      err(
        'нужна ссылка https://static.cubixworld.net/…',
        'use https://static.cubixworld.net/…'
      );
    if (
      field.kind === 'position' &&
      !['left', 'right', 'center', 'full'].includes(v)
    )
      err('left, right, center или full', 'left, right, center or full');
    if (
      field.kind === 'item' ||
      (field.kind === 'entry' && v.trim().startsWith('<'))
    ) {
      if (
        v.trim() === 'null' &&
        (field.optional || field.id === 'buy2' || field.id === 'buy1')
      )
        return 'null';
      const raw = v.trim();
      const test = 'Bestiary.item(' + raw + ');';
      const calls = scanBestiary(test);
      const candidate = calls[0];
      if (
        calls.length !== 1 ||
        !candidate ||
        candidate.end !== test.length ||
        candidate.args.length !== 1 ||
        candidate.args[0].kind !== 'item' ||
        !candidate.editable
      )
        err(
          'нужно выражение предмета, например <minecraft:diamond>',
          'enter an item expression, e.g. <minecraft:diamond>'
        );
      if (
        !['addMobDrop', 'addChestItem', 'addTrade'].includes(spec.name) &&
        splitTopLevelAlternatives(raw).length > 1
      )
        err(
          'укажите один предмет без альтернатив',
          'use a single item without alternatives'
        );
      return raw;
    }
    return quoteString(v);
  });
  const val = (id: string) => values[spec.fields.findIndex((f) => f.id === id)];
  if (
    spec.name === 'addChestItem' &&
    val('min') &&
    val('max') &&
    Number(val('min')) > Number(val('max'))
  )
    throw Error(ru ? 'Минимум больше максимума.' : 'Minimum exceeds maximum.');
  if (
    spec.name === 'addTrade' &&
    val('buy1') === 'null' &&
    val('buy2') === 'null'
  )
    throw Error(
      ru ? 'Нужна хотя бы одна цена.' : 'At least one payment is required.'
    );
  return result;
}
export function applyEntry(
  source: string,
  spec: Command,
  values: string[],
  call: BestiaryCall | null,
  lang: Lang
): string {
  const args = argExpressions(spec, values, call, lang);
  if (!call) return appendCall(source, spec.name, args);
  if (!call.editable || call.args.length > spec.fields.length)
    throw Error(
      lang === 'ru'
        ? 'Эту запись можно менять только в исходнике.'
        : 'Edit this entry in source mode.'
    );
  let next = source,
    current = call;
  args.forEach((value, i) => {
    if (i < current.args.length && value === current.args[i].raw) return;
    next =
      i >= current.args.length
        ? appendArgument(next, current, value)
        : replaceArgument(next, current, i, value);
    const patched = scanBestiary(next).find((c) => c.start === call.start);
    if (!patched) throw Error('Could not verify edited call');
    current = patched;
  });
  return next;
}
