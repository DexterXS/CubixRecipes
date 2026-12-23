import { describe, expect, test } from 'vitest';
import {
  scanBestiary,
  quoteString,
  replaceArgument,
  removeCall,
  appendCall,
  appendArgument,
  scriptWarnings
} from './script';

describe('lossless Bestiary source editing', () => {
  const script =
    '\uFEFF// Бестиарий\r\nimport mods.cubixbestiary.Bestiary;\r\n\r\n' +
    '// Bestiary.addMob("a", "b", "c");\r\n' +
    'Bestiary.setMobDescription( "Zombie", "Привет, мир; \\"Друг\\"" ); // ghost\r\n' +
    'Bestiary.newFutureCommand("new", {k: "keep me"});\r\n' +
    '  Bestiary.addItem(<ProjRed|Core:part:*>.withTag({display:{Name:"Cool, yes"}}) * 2, "§2Супер");\r\n';

  test('tracks confirmed calls, raw expressions, line positions and Unicode', () => {
    const calls = scanBestiary(script);
    expect(calls.map((c) => c.name)).toEqual([
      'setMobDescription',
      'newFutureCommand',
      'addItem'
    ]);
    expect(calls[0].line).toBe(5);
    expect(calls[0].args[1].text).toBe('Привет, мир; "Друг"');
    expect(calls[1].editable).toBe(false);
    expect(calls[2].args[0].kind).toBe('item');
    for (const call of calls)
      for (const arg of call.args)
        expect(script.slice(arg.start, arg.end)).toBe(arg.raw);
  });

  test('replaces ONLY selected argument, preserving BOM, line endings, comments and unknown calls', () => {
    const [call] = scanBestiary(script);
    const newRaw = quoteString('Другая строка\n🙂');
    const changed = replaceArgument(script, call, 1, newRaw);
    expect(changed).toBe(
      script.slice(0, call.args[1].start) +
        newRaw +
        script.slice(call.args[1].end)
    );
    expect(scanBestiary(changed)[0].args[1].text).toBe('Другая строка\n🙂');
    expect(() => replaceArgument(changed, call, 1, '"stale"')).toThrow();
  });

  test('appends a parameter without removing original trailing spaces', () => {
    const source = 'Bestiary.addChest("chest", "Имя"  ); // comment';
    expect(
      appendArgument(source, scanBestiary(source)[0], '<minecraft:chest>')
    ).toBe(
      'Bestiary.addChest("chest", "Имя", <minecraft:chest>  ); // comment'
    );
  });

  test('appends command without altering source prefix; respects CRLF and final line comment', () => {
    const source =
      '\uFEFFimport mods.cubixbestiary.Bestiary;\r\n// EOF comment';
    const changed = appendCall(source, 'addArticleText', [
      quoteString('guide'),
      quoteString('Hello')
    ]);
    expect(changed).toBe(
      source + '\r\nBestiary.addArticleText("guide", "Hello");\r\n'
    );
    expect(scanBestiary(changed)).toHaveLength(1);
    expect(appendCall('\uFEFF', 'addArticleBreak', ['"guide"'])).toBe(
      '\uFEFFBestiary.addArticleBreak("guide");\n'
    );
  });

  test('explicit call removal leaves all neighboring source untouched', () => {
    const [call] = scanBestiary(script);
    expect(removeCall(script, call)).toBe(
      script.slice(0, call.start) + script.slice(call.end)
    );
  });

  test('never reads commented-out examples, string content, nested or conditional calls', () => {
    const source = [
      '/* Bestiary.addMob("a", "b", "c"); */',
      '# Bestiary.addMob("x", "y", "z");',
      'var s = "Bestiary.addMob(fake);";',
      'if (true) Bestiary.addMob("a", "b", "c");',
      'function foo(){ Bestiary.addMob("a","b","c"); }',
      'Bestiary.setMobDescription("Zombie", "https://example.test/x, y");'
    ].join('\n');
    expect(scanBestiary(source).map((c) => c.name)).toEqual([
      'setMobDescription'
    ]);
  });

  test('dynamic and unsupported expressions are opaque, form rejects injection', () => {
    const source =
      'Bestiary.addMob("world", "biome", pickMob());\nBestiary.addItem(<minecraft:apple>, "ok");';
    const [opaque, editable] = scanBestiary(source);
    expect(opaque.editable).toBe(false);
    expect(() => replaceArgument(source, opaque, 0, '"other"')).toThrow();
    expect(() =>
      replaceArgument(source, editable, 1, '"ok"); exec(); //')
    ).toThrow();
    expect(() => appendCall(source, 'addMob);attack();', ['"ok"'])).toThrow();
    expect(() =>
      appendCall(source, 'addMob', ['"ok", dangerousCall()'])
    ).toThrow();
  });

  test('nested NBT, alternation and ore dictionary references stay one literal argument', () => {
    const source =
      'Bestiary.addTrade("smith", <ore:ingotIron> * 2 | <minecraft:iron_ingot>, null, <minecraft:paper>.withTag({display:{Lore:["one, two","three"]},levels:[1,2],Flag:1b}));';
    const [call] = scanBestiary(source);
    expect(call.args).toHaveLength(4);
    expect(call.args.map((a) => a.kind)).toEqual([
      'string',
      'item',
      'null',
      'item'
    ]);
    expect(call.editable).toBe(true);
  });

  test('comments embedded in args are preserved but not structured-editable', () => {
    const source = 'Bestiary.addItem(<minecraft:apple> /* keep it */, "ok");';
    const [call] = scanBestiary(source);
    expect(call.editable).toBe(false);
    expect(() => replaceArgument(source, call, 1, '"other"')).toThrow();
  });

  test('refuses to append into unfinished comments, strings and dynamic blocks', () => {
    for (const source of [
      '/* never closed',
      '"never closed',
      'if (true) {',
      'var x =',
      'Bestiary.addMob("a"'
    ]) {
      expect(() =>
        appendCall(source, 'addArticleBreak', ['"guide"'])
      ).toThrow();
    }
  });

  test('blocks golden-rule energy NBT even in unknown/raw calls and nested/alternative expressions without mutation', () => {
    const source =
      'Bestiary.unknown(<IC2:itemBatCrystal:1>.withTag ( {display:{Name:"Saved"}, charge:50} ));';
    expect(scriptWarnings(source)).toHaveLength(1);
    expect(
      scriptWarnings(
        'Bestiary.addItem(<IC2:itemBatCrystal>.withTag({extra:{"EuEnergy":42}}), "name");'
      )
    ).toHaveLength(1);
    expect(
      scriptWarnings(
        'Bestiary.addTrade("x", <ore:ingotIron> | <IC2:itemBatCrystal>.withTag({charge:1}), null, <minecraft:apple>);'
      )
    ).toHaveLength(1);
    expect(
      scriptWarnings(
        '// ' +
          source +
          '\nBestiary.addItem(<minecraft:apple>.withTag({display:{Name:"charge:50"}}), "energy");'
      )
    ).toHaveLength(0);
    expect(() =>
      appendCall('', 'addItem', ['<IC2:itemBatCrystal>.withTag({charge:1})'])
    ).toThrow();
  });
});
