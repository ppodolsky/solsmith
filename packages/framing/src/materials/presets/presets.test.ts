import { describe, expect, it } from 'vitest';
import { FT3 } from '@buildkit/geometry/units';
import { vec } from '@buildkit/geometry/vec3';
import { readModel, readPreset } from '../../file/file';
import { fromFile, toFile } from '../../file/world';
import { itemSolid } from '../../model/geometry';
import { solidVolume } from '../../model/solid';
import { containerBox, footprintOf } from '../../generate/container';
import { generateRoof } from '../../generate/roof';
import { generateHouse } from '../../generate/walls';
import { invalidFields, isWood, materialName, type Material } from '../materials';
import { DEFAULT_SETTINGS, emptyModel, type FramingModel, type Item, type Member } from '../../model/model';
import { orderLines, quantity, type OrderWords } from '../../order/order';
import { offered, ownMaterials, sizeChanges, withPreset } from '../../model/swap';
import { takeoff } from '../../order/takeoff';
import { feetInches, parseFeetInches } from '../units';
import {
  brokenDefaults,
  BUILT_IN,
  DEFAULT_PARTS,
  findMaterial,
  guessPreset,
  ownPresetFrom,
  presetFromId,
  presetOf,
  PRESETS,
  resetPreset,
  type OwnPreset,
} from './index';

const words: OrderWords = {
  fastener: {
    roofScrews: 'a',
    sheetScrews: 'b',
    screw: 'Screw',
    nail: 'Nail',
    bolt: 'Bolt',
    strap: 'Strap',
    block: 'Block',
    clip: 'Clip',
    ringNail: 'Ring nail',
    plateScrew: 'Plate screw',
    staples: 'd',
  },
};
const find = (id: string) => findMaterial(id);
const stick = (id: string, material: string, length = 3000): Member => ({
  id,
  kind: 'member',
  role: 'rafter',
  material,
  start: vec(0, 0, 0),
  end: vec(length, 0, 0),
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
});
const own: Material = {
  id: 'own-1',
  kind: 'stick',
  label: { en: 'Glulam', ru: 'Клеёный брус' },
  width: 90,
  height: 240,
  stock: [6000],
  basis: 'custom',
};

/** A house with a gable roof and a container with a canopy, all from the preset's defaults. */
function sample(id: (typeof BUILT_IN)[number]): Item[] {
  const d = PRESETS[id].defaults;
  const house = generateHouse(
    {
      origin: vec(0, 0, 0),
      length: 6000,
      width: 4000,
      height: 2700,
      stud: d.stud,
      studSpacing: d.studSpacing,
      plate: d.plate,
      topPlates: 2,
      header: d.header,
      openings: [
        { id: 'd', wall: 'front', kind: 'door', offset: 1000, width: 1000, height: 2100, sill: 0 },
        { id: 'w', wall: 'back', kind: 'window', offset: 3300, width: 1500, height: 1200, sill: 900 },
      ],
      sheathing: d.sheathing,
      insulation: d.insulation,
      joist: d.joist,
      joistSpacing: d.joistSpacing,
      subfloor: d.sheathing,
    },
    find,
    'h',
    'House',
  );
  const roof = {
    ...d,
    ridge: d.rafter,
    tie: d.rafter,
    inset: null,
    eaves: 300,
    sides: 300,
    postSpacing: 2100,
    ground: 0,
    canopySpan: 2438,
  };
  const base = { pitch: 10, fall: 'back', rafterRun: 'continuous' } as const;
  const gable = generateRoof({ ...roof, ...base, shape: 'gable', pitch: 30, base: house.group.footprint! }, find, 'g', '');
  const box = containerBox('c', '20', 'standard', vec(20_000, 0, 0));
  const canopy = generateRoof({ ...roof, ...base, shape: 'canopy', base: footprintOf(box) }, find, 'r', '');
  return [...house.items, ...gable.items, box, ...canopy.items];
}

describe('built-in presets', () => {
  it.each(BUILT_IN)('%s: what layers begin with is among its materials', (id) => {
    const { shell } = PRESETS[id];
    const missing = Object.entries(shell).filter(([, m]) => typeof m === 'string' && !findMaterial(m));
    expect(missing).toEqual([]);
  });

  it.each(BUILT_IN)('%s: every default is in its own list, of the right kind, and every size is usable', (id) => {
    const p = PRESETS[id];
    expect(brokenDefaults(p)).toEqual([]);
    expect(p.materials.filter((m) => invalidFields(m).length)).toEqual([]);
    expect(new Set(p.materials.map((m) => m.id)).size).toBe(p.materials.length);
    // a size either names where it comes from or says it is typical
    expect(p.materials.filter((m) => (m.basis === 'standard') !== !!m.source)).toEqual([]);
  });

  it.each(BUILT_IN)('%s: house and roofs come out sound, with nothing longer than stock', (id) => {
    const items = sample(id);
    for (const i of items) {
      const s = itemSolid(i, find);
      expect(s && solidVolume(s), i.id).toBeGreaterThan(0);
    }
    const t = takeoff({ preset: id, items, settings: DEFAULT_SETTINGS }, find);
    expect([t.oversize, t.unknown]).toEqual([[], []]);
    expect(t.timberBought).toBeGreaterThan(t.timberNet);
  });

  it('the same id means the same material everywhere', () => {
    const seen = new Map<string, Material>();
    for (const m of BUILT_IN.flatMap((id) => PRESETS[id].materials)) {
      expect(seen.get(m.id) ?? m).toEqual(m);
      seen.set(m.id, m);
    }
  });

  it('share dressed lumber between the USA and Canada, not structural sheets, units or currency', () => {
    const { us, ca } = PRESETS;
    const ids = (p: typeof us, kind: Material['kind']) =>
      p.materials.filter((m) => m.kind === kind && isWood(m) && !m.stuff).map((m) => m.id);
    expect(ids(ca, 'stick')).toEqual(ids(us, 'stick'));
    expect(ids(ca, 'sheet').filter((id) => ids(us, 'sheet').includes(id))).toEqual([]);
    expect([us.units, ca.units, us.currency, ca.currency]).toEqual(['ftin', 'mm', '$', 'C$']);
    expect(us.materials.find((m) => m.id === 'na-2x6')).toMatchObject({ width: 38.1, height: 139.7 });
  });
});

describe('the first guess', () => {
  it('follows the browser language', () => {
    expect(['ru', 'ru-RU', 'en-CA', 'fr-CA', 'en-US', 'en-GB', 'en-AU', 'de-DE', 'en', 'pl'].map((l) => guessPreset([l]))).toEqual([
      'ru',
      'ru',
      'ca',
      'ca',
      'us',
      'uk',
      'au',
      'eu',
      'eu',
      'eu',
    ]);
    expect([guessPreset(['de', 'ru']), guessPreset(['en', 'ru'])]).toEqual(['eu', 'ru']);
    expect(guessPreset([])).toBe('eu');
  });

  it('goes by the time zone before that, where it tells the country', () => {
    const at = (zone: string, ...languages: string[]) => guessPreset(languages, zone);
    expect(at('Europe/Moscow', 'en-US')).toBe('ru');
    expect(at('Asia/Novosibirsk', 'en-GB')).toBe('ru');
    expect(at('Europe/Berlin', 'ru-RU')).toBe('eu');
    expect(at('Europe/London', 'en-US')).toBe('uk');
    expect(at('America/New_York', 'ru')).toBe('us');
    expect(at('America/Indiana/Knox', 'de')).toBe('us');
    expect(at('America/Toronto', 'en-US')).toBe('ca');
    expect(at('Australia/Perth', 'en-US')).toBe('au');
    // no sizes of its own there, or a clock that says nothing
    expect(at('Asia/Almaty', 'ru')).toBe('ru');
    expect(at('Europe/Minsk', 'ru')).toBe('ru');
    expect(at('UTC', 'en-CA')).toBe('ca');
  });
});

describe('feet and inches', () => {
  it('writes and reads them', () => {
    expect([0, 25.4, 38.1, 304.8, 2438.4, 3820.7, 11.11, -304.8].map(feetInches)).toEqual([
      '0"',
      '1"',
      '1 1/2"',
      "1'",
      "8'",
      `12' 6 7/16"`,
      '7/16"',
      "-1'",
    ]);
    const read = (s: string) => parseFeetInches(s);
    expect(read(`12' 6 1/2"`)).toBeCloseTo(3822.7);
    expect(read(`12'6-1/2"`)).toBeCloseTo(3822.7);
    expect(read("12'")).toBeCloseTo(3657.6);
    expect(read('12 ft 6 in')).toBeCloseTo(3810);
    expect(read('7/16')).toBeCloseTo(11.1125);
    expect(read(`2' 7/16"`)).toBeCloseTo(609.6 + 11.1125);
    expect(read('78.5')).toBeCloseTo(1993.9);
    expect(read('2.5 m')).toBe(2500);
    expect(read('600 mm')).toBe(600);
    expect(['', 'x', "1'2'3", '1/0', '6 1/'].map(read)).toEqual([null, null, null, null, null]);
  });
  it('comes back to the same 1/16 inch', () => {
    for (let mm = 0; mm < 5000; mm += 37.3) expect(Math.abs(parseFeetInches(feetInches(mm))! - mm)).toBeLessThanOrEqual(25.4 / 32 + 1e-9);
  });
});

describe('order totals', () => {
  const t = takeoff({ preset: 'us', items: sample('us'), settings: { ...DEFAULT_SETTINGS, fasteners: false } }, find);
  const price = (per: 'm' | 'ft' | 'm3' | 'bf', value: number) =>
    orderLines(t, 'en', words, Object.fromEntries(t.sticks.map((s) => [s.material.id, { per, value }]))).reduce(
      (s, l) => s + (l.total ?? 0),
      0,
    );

  it('do not depend on the units shown', () => {
    const [mm, ft] = (['mm', 'ftin'] as const).map((u) => orderLines(t, 'en', words, {}, u));
    expect(ft!.map((l) => [l.id, l.count, l.length, l.volume, l.area])).toEqual(
      mm!.map((l) => [l.id, l.count, l.length, l.volume, l.area]),
    );
    expect(ft!.find((l) => l.priceKey === 'na-2x6')!.name).toBe('Lumber 2×6');
    expect(mm!.find((l) => l.priceKey === 'na-2x6')!.name).toBe('Lumber 2×6 (38×140)');
  });

  it('per metre and per foot agree, and so do per m³ and per cubic foot of the same wood', () => {
    expect(price('ft', 3.048)).toBeCloseTo(price('m', 10), 6);
    const volume = orderLines(t, 'en', words).reduce((s, l) => s + (l.kind === 'stick' ? quantity(l, 'm3') : 0), 0);
    expect(price('m3', 1)).toBeCloseTo(volume, 9);
    expect(volume / FT3).toBeCloseTo(volume * 35.3147, 2);
  });

  it('per piece belongs to one length', () => {
    const [a, b] = orderLines(t, 'en', words).filter((l) => l.priceKey === 'na-2x6');
    const l = orderLines(t, 'en', words, { [a!.id]: { per: 'pcs', value: 8 } });
    expect(l.find((x) => x.id === a!.id)!.total).toBe(8 * a!.count);
    if (b) expect(l.find((x) => x.id === b.id)!.total).toBeUndefined();
  });

  it('board feet: nominal for lumber, true volume otherwise', () => {
    const l = orderLines(
      takeoff({ preset: 'us', items: [stick('a', 'na-2x6', 2400), stick('b', 'ru-50x150')], settings: DEFAULT_SETTINGS }, find),
      'en',
      words,
    );
    expect(
      quantity(
        l.find((x) => x.priceKey === 'na-2x6')!,
        'bf',
      ),
    ).toBeCloseTo(8); // 8 ft
    expect(
      quantity(
        l.find((x) => x.priceKey === 'ru-50x150')!,
        'bf',
      ),
    ).toBeCloseTo(0.0225 / 0.002359737, 3);
  });
});

describe('changing the preset of a project', () => {
  const model: FramingModel = { ...emptyModel('ru'), items: [stick('a', 'ru-50x150'), stick('b', 'ru-50x150'), stick('c', 'ru-50x200')] };

  it('lists every change and marks what gets smaller', () => {
    const c = sizeChanges(model, 'us');
    expect(c.map((x) => [x.from.id, x.to.id, x.count, x.smaller])).toEqual([
      ['ru-50x150', 'na-2x6', 2, true],
      ['ru-50x200', 'na-2x8', 1, true],
    ]);
    // 45×145 is not thinner than 38×140
    const back = sizeChanges({ ...emptyModel('us'), items: [stick('a', 'na-2x6')] }, 'eu');
    expect(back.map((x) => [x.to.id, x.smaller])).toEqual([['eu-c24-45x145', false]]);
  });

  it('keeps or swaps the parts as asked', () => {
    expect(withPreset(model, 'us').items).toBe(model.items);
    expect(withPreset(model, 'us', true).items.map((i) => (i as Member).material)).toEqual(['na-2x6', 'na-2x6', 'na-2x8']);
    expect(sizeChanges(model, 'ru')).toEqual([]);
  });

  it('leaves the shared lumber alone between the USA and Canada', () => {
    expect(sizeChanges({ ...emptyModel('us'), items: [stick('a', 'na-2x6')] }, 'ca')).toEqual([]);
  });

  it('keeps typed prices in the currency they were typed in', () => {
    const priced = { ...model, settings: { ...model.settings, prices: { 'ru-50x150': { value: 20_000, per: 'm3' as const } } } };
    expect(withPreset(priced, 'us').settings.currency).toBe('₽');
    expect(withPreset(model, 'us').settings.currency).toBe('');
  });
});

describe('own presets', () => {
  const mine: OwnPreset = {
    ...ownPresetFrom('ru', 'p1', 'Моя пилорама'),
    defaults: { rafter: 'own-1', studSpacing: 400, fascia: null },
    hidden: ['ru-50x100', 'ru-50x150'],
    added: [own],
    units: 'mm',
    currency: 'BYN',
    grade: 'сорт 1',
  };

  it('is its base with the changes; a size in use as a default cannot be hidden', () => {
    const p = presetOf(mine);
    const ids = p.materials.map((m) => m.id);
    expect(ids).toContain('own-1');
    expect(ids).not.toContain('ru-50x100');
    expect(ids).toContain('ru-50x150'); // still the stud
    expect(p.defaults).toMatchObject({ rafter: 'own-1', studSpacing: 400, fascia: null, beam: 'ru-150x150' });
    expect(brokenDefaults(p)).toEqual([]);
    expect([p.currency, p.grade.en]).toEqual(['BYN', 'сорт 1']);
  });

  it('starts as an exact copy, and goes back to it', () => {
    for (const id of BUILT_IN) {
      const { id: _, name: __, ...copy } = presetOf(ownPresetFrom(id, 'p', 'Copy'));
      const { id: _a, name: _b, ...base } = PRESETS[id];
      expect(copy).toEqual(base);
    }
    expect(resetPreset(mine)).toEqual({ ...ownPresetFrom('ru', 'p1', 'Моя пилорама') });
  });

  it('comes back from a file and from storage', () => {
    const model: FramingModel = { ...emptyModel(mine), items: [stick('a', 'own-1')] };
    const read = fromFile(toFile('x', model)).model;
    expect(read).toEqual(model);
    expect(findMaterial('own-1', ownMaterials(read))).toEqual(own);
    expect(readPreset(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  });

  it('ignores a default that no longer exists, and refuses damaged ones', () => {
    expect(presetOf({ ...mine, defaults: { rafter: 'gone', sheathing: 'ru-50x150' } }).defaults).toEqual(PRESETS.ru.defaults);
    expect(() => readPreset({ ...mine, base: 'moon' })).toThrow();
    expect(() => readPreset({ ...mine, added: [{ ...own, width: -1 }] })).toThrow();
  });

  it('leaves its materials to the parts that use them when the project moves on', () => {
    const model: FramingModel = { ...emptyModel(mine), items: [stick('a', 'own-1')] };
    const next = withPreset(model, 'eu');
    expect(findMaterial('own-1', ownMaterials(next))).toEqual(own);
    expect(offered(next)).toContainEqual(own);
    expect(withPreset(model, 'eu', true).customMaterials).toEqual([]);
  });
});

describe('projects from before presets', () => {
  it('open with the preset of their region; North America is the USA', () => {
    const { preset: _, ...rest } = { ...emptyModel(), items: [stick('a', 'na-osb-716')].map((i) => ({ ...i, material: 'na-2x6' })) };
    expect((['ru', 'eu', 'na'] as const).map((region) => readModel({ ...rest, region }).preset)).toEqual(['ru', 'eu', 'us']);
    expect(presetFromId('nowhere')).toBeNull();
    expect(() => readModel({ ...rest, region: 'moon' })).toThrow();
    // ids of the first North American catalogue still resolve
    for (const id of ['na-2x6', 'na-osb-716', 'na-osb-1932', 'na-osb-2332', 'na-metal-36', 'na-batt-r19'])
      expect(findMaterial(id), id).toBeDefined();
  });
  it('names fit the language', () => {
    expect(
      materialName(
        PRESETS.us.materials.find((m) => m.id === 'na-osb-716')!,
        'ru',
        'ftin',
      ),
    ).toBe('ОСП 7/16", 4×8 футов');
    expect(DEFAULT_PARTS).toContain('plate');
  });
});
