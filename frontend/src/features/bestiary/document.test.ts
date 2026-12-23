import { beforeEach, describe, expect, test } from 'vitest';
import {
  decodeScript,
  editRaw,
  getRecovery,
  maxBytes,
  newWorkbook
} from './document';

function bytes(source: string): ArrayBuffer {
  return new TextEncoder().encode(source).buffer as ArrayBuffer;
}

beforeEach(() => {
  sessionStorage.clear();
});

describe('Bestiary document fidelity', () => {
  test('imports exact UTF-8 bytes including BOM, CRLF, emoji, unknown expressions, and missing final newline', () => {
    const source =
      '\uFEFF//📚 \r\nimport mods.cubixbestiary.Bestiary;\r\nBestiary.future({x:"Привет"});';
    const imported = decodeScript(bytes(source));
    expect(imported).toBe(source);
    expect([...new TextEncoder().encode(imported)]).toEqual([
      ...new TextEncoder().encode(source)
    ]);
  });
  test('invalid UTF-8, binary NUL and oversize inputs are rejected', () => {
    expect(() => decodeScript(new Uint8Array([0xc3, 0x28]).buffer)).toThrow();
    expect(() => decodeScript(bytes('a\u0000b'))).toThrow('binary');
    expect(() => decodeScript(new ArrayBuffer(maxBytes + 1))).toThrow('size');
  });
  test('unchanged textarea value keeps exact mixed newline representation', () => {
    const source = '\uFEFFa\r\nb\nc\rd';
    expect(editRaw(source, '\uFEFFa\nb\nc\nd')).toBe(source);
  });
  test('local edit leaves all other raw line endings, comments and BOM untouched', () => {
    const source =
      '\uFEFF//📖\r\nBestiary.addMob("a", "b", "Zombie");\n// raw\rOtherCode();';
    const normalized = source
      .replace(/\r\n?/g, '\n')
      .replace('"Zombie"', '"Creeper"');
    expect(editRaw(source, normalized)).toBe(
      source.replace('"Zombie"', '"Creeper"')
    );
  });
  test('inserted newline follows the original style, untouched old lines remain intact', () => {
    expect(editRaw('a\r\nb\rc', 'a\nnew\nb\nc')).toBe('a\r\nnew\r\nb\rc');
  });
  test('recovery is scoped to the supplied key and corrupt stored data falls back to empty workbook', () => {
    const w = { ...newWorkbook(), source: '// saved locally\r\n', dirty: true };
    sessionStorage.setItem('serverA/accountA', JSON.stringify(w));
    sessionStorage.setItem('serverB/accountB', 'not JSON');
    expect(getRecovery('serverA/accountA')).toEqual(w);
    expect(getRecovery('serverB/accountB')).toEqual(newWorkbook());
    expect(getRecovery('serverA/accountB')).toEqual(newWorkbook());
  });
});
