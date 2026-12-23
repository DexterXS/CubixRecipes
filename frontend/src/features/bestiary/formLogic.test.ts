import { describe, expect, test } from 'vitest';
import { commandByName, seed } from './catalog';
import { applyEntry, initialValues, argExpressions } from './formLogic';
import { scanBestiary } from './script';

const spec = (name: string) => commandByName.get(name)!;
const add = (name: string, values: string[]) =>
  applyEntry(seed, spec(name), values, null, 'en');

describe('Bestiary documented signatures', () => {
  test('omits trailing optional values; preserves documented null hole', () => {
    expect(add('addDimension', ['overworld', 'Верхний мир', '', '0'])).toBe(
      seed + 'Bestiary.addDimension("overworld", "Верхний мир", null, 0);\n'
    );
    expect(add('addItem', ['<minecraft:ender_eye>', '', ''])).toBe(
      seed + 'Bestiary.addItem(<minecraft:ender_eye>);\n'
    );
    expect(
      add('addBiome', [
        'overworld',
        'Plains',
        'Равнины',
        '',
        'https://static.cubixworld.net/forum/x.jpeg'
      ])
    ).toContain(
      'Bestiary.addBiome("overworld", "Plains", "Равнины", null, "https://static.cubixworld.net/forum/x.jpeg");'
    );
  });

  test('supports emoji, Cyrillic, newlines and embedded quotes without code injection', () => {
    const actual = add('addArticleText', [
      'rules',
      'Правило 📖\n§6"Привет"); alert();'
    ]);
    const [call] = scanBestiary(actual);
    expect(call.args).toHaveLength(2);
    expect(call.args[1].text).toBe('Правило 📖\n§6"Привет"); alert();');
    expect(scanBestiary(actual)).toHaveLength(1);
  });

  test('literal hp and damage are text, not forcibly converted to numbers', () => {
    expect(add('setMobHealth', ['Zombie', '3 фазы по 50k'])).toContain(
      '"3 фазы по 50k"'
    );
    expect(add('setMobAttack', ['Zombie', '≈300 HP'])).toContain('"≈300 HP"');
  });

  test('permits documented field clearing but not invalid blank IDs', () => {
    expect(add('setMobTime', ['Zombie', ''])).toContain(
      'Bestiary.setMobTime("Zombie", "");'
    );
    expect(add('setChestPlace', ['dungeonChest', ''])).toContain(
      'Bestiary.setChestPlace("dungeonChest", "");'
    );
    expect(() => add('setMobHealth', ['', '100'])).toThrow();
    expect(() => add('setTraderClone', ['', '1', 'Bob'])).toThrow();
  });

  test('validates chance, min max, integral sizes and placement', () => {
    expect(
      add('addChestItem', ['treasure', '<minecraft:diamond>', '1', '3', '2.5'])
    ).toContain(', 1, 3, 2.5);');
    expect(() =>
      add('addChestItem', ['treasure', '<minecraft:diamond>', '1', '2', '101'])
    ).toThrow();
    expect(() =>
      add('addChestItem', ['treasure', '<minecraft:diamond>', '3', '1', '10'])
    ).toThrow();
    expect(() =>
      add('addArticleImage', [
        'guide',
        'https://static.cubixworld.net/img.png',
        'full',
        '-1',
        '1',
        ''
      ])
    ).toThrow();
    expect(() =>
      add('addArticleImage', [
        'guide',
        'https://static.cubixworld.net/img.png',
        'sideways',
        '',
        '',
        ''
      ])
    ).toThrow();
    expect(() => add('addDimension', ['x', 'world', '', '0.5'])).toThrow();
  });

  test('accepts only documented host for generated image links', () => {
    const valid = 'https://static.cubixworld.net/forum/picture.jpg';
    expect(add('setMobImage', ['Zombie', valid])).toContain(valid);
    for (const invalid of [
      'http://static.cubixworld.net/x',
      'https://static.cubixworld.net.evil.example/x',
      'https://user@static.cubixworld.net/x',
      'https://static.cubixworld.net:8000/x',
      'data:image/png;base64,abc'
    ]) {
      expect(() => add('setMobImage', ['Zombie', invalid])).toThrow();
    }
  });

  test('supports alternatives in ingredient slots but not in single item records', () => {
    const alternatives = '<minecraft:emerald> | <minecraft:diamond>';
    expect(add('addMobDrop', ['Zombie', alternatives, 'rare'])).toContain(
      alternatives
    );
    expect(
      add('addTrade', ['smith', '<ore:ingotIron> * 2', 'null', alternatives])
    ).toContain(alternatives);
    expect(add('addItem', ['<ProjRed|Core:part:*>', 'name', ''])).toContain(
      '<ProjRed|Core:part:*>'
    );
    expect(() => add('addItem', [alternatives, 'name', ''])).toThrow();
    expect(() =>
      add('setItemImage', [alternatives, 'https://static.cubixworld.net/x'])
    ).toThrow();
    expect(() => add('remove', [alternatives])).toThrow();
  });

  test('rejects invalid ingredient syntax, no-payment trades, energy NBT', () => {
    expect(() =>
      add('addItem', ['<minecraft:apple>); attack();', '', ''])
    ).toThrow();
    expect(() =>
      add('addTrade', ['smith', 'null', 'null', '<minecraft:emerald>'])
    ).toThrow();
    expect(() =>
      add('addMobDrop', [
        'Zombie',
        '<IC2:itemBatCrystal>.withTag({charge:100})',
        ''
      ])
    ).toThrow();
  });

  test('reapplying unchanged imported records retains exact original bytes, optional omissions and unsupported source', () => {
    const source =
      '\uFEFF// комментарий\r\nimport mods.cubixbestiary.Bestiary;\r\n' +
      'Bestiary.addChest( "strongholdLibrary", "Библиотека крепости" ); // keep this\r\n' +
      'Bestiary.addTrade("smith", <minecraft:coal> * 16, null, <minecraft:emerald>);\r\n' +
      'Bestiary.futureUnknown({k: "untouched"});\r\n';
    for (const call of scanBestiary(source)) {
      if (!commandByName.has(call.name)) continue;
      const command = spec(call.name);
      expect(
        applyEntry(source, command, initialValues(command, call), call, 'ru')
      ).toBe(source);
    }
    const [call] = scanBestiary(source);
    const command = spec(call.name);
    const values = initialValues(command, call);
    values[1] = 'Новая библиотека 📚';
    expect(applyEntry(source, command, values, call, 'ru')).toBe(
      source.replace('"Библиотека крепости"', '"Новая библиотека 📚"')
    );
  });

  test('new field appends without normalizing earlier source', () => {
    const source =
      'Bestiary.addArticleImage("fishing", "https://static.cubixworld.net/x"  ); // comment';
    const [call] = scanBestiary(source);
    const command = spec(call.name);
    const values = initialValues(command, call);
    values[5] = 'Карта';
    expect(applyEntry(source, command, values, call, 'ru')).toBe(
      'Bestiary.addArticleImage("fishing", "https://static.cubixworld.net/x", null, null, null, "Карта"  ); // comment'
    );
  });

  test('entry identifier is emitted as string, explicit item as expression', () => {
    expect(
      argExpressions(spec('addToTab'), ['end_trip', 'mob/Enderman'], null, 'en')
    ).toEqual(['"end_trip"', '"mob/Enderman"']);
    expect(
      argExpressions(
        spec('addToTab'),
        ['end_trip', '<minecraft:ender_eye>'],
        null,
        'en'
      )
    ).toEqual(['"end_trip"', '<minecraft:ender_eye>']);
  });
});
