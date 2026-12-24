import { seed } from './catalog';
export type Workbook = {
  filename: string;
  source: string;
  id: string | null;
  revision: number;
  dirty: boolean;
};
export const newWorkbook = (): Workbook => ({
  filename: 'cubixbestiary.zs',
  source: seed,
  id: null,
  revision: 0,
  dirty: false
});
export const maxBytes = 2 * 1024 * 1024;
export function getRecovery(key: string): Workbook {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return newWorkbook();
    const w = JSON.parse(raw);
    if (
      typeof w.filename === 'string' &&
      typeof w.source === 'string' &&
      w.source.length <= maxBytes &&
      typeof w.dirty === 'boolean' &&
      (w.id === null || typeof w.id === 'string') &&
      Number.isInteger(w.revision)
    )
      return w;
  } catch {}
  return newWorkbook();
}
export function decodeScript(bytes: ArrayBuffer): string {
  if (bytes.byteLength > maxBytes) throw Error('size');
  const text = new TextDecoder('utf-8', {
    fatal: true,
    ignoreBOM: true
  }).decode(bytes);
  if (text.includes('\0')) throw Error('binary');
  return text;
}
export function saveDownload(filename: string, source: string) {
  const url = URL.createObjectURL(
    new Blob([new TextEncoder().encode(source)], {
      // A script is a file attachment, not a generic .txt document on Android.
      type: 'application/octet-stream'
    })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}
// Native textarea normalizes line endings on every input; replace only the changed span.
export function editRaw(source: string, normalized: string) {
  const prev = source.replace(/\r\n?/g, '\n');
  if (prev === normalized) return source;
  let left = 0;
  while (
    left < prev.length &&
    left < normalized.length &&
    prev[left] === normalized[left]
  )
    left++;
  let right = 0;
  while (
    right < prev.length - left &&
    right < normalized.length - left &&
    prev[prev.length - right - 1] === normalized[normalized.length - right - 1]
  )
    right++;
  function offset(n: number) {
    let raw = 0;
    while (n--) {
      if (source[raw] === '\r' && source[raw + 1] === '\n') raw++;
      raw++;
    }
    return raw;
  }
  const from = offset(left),
    to = offset(prev.length - right);
  const newline = source.match(/\r\n|\n|\r/)?.[0] ?? '\n';
  return (
    source.slice(0, from) +
    normalized.slice(left, normalized.length - right).replace(/\n/g, newline) +
    source.slice(to)
  );
}
