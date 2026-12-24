import { outcome } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { readModel } from '../file/file';
import { fromFile, toFile } from '../file/world';
import { heatOf, type HeatReport } from '../heat';
import { emptyModel, type FramingModel } from '../model/model';
import { MACHINE_PRICES, TARIFFS } from '../prices';
import { BUILDING } from '../script';
import { settled } from '../script/mend';
import { finder } from '../script/read';
import { bestTogether, energyOf, improvementsOf } from './index';
import { joined } from './improve';

const PLACES = {
  ru: ['ru', 'Москва'],
  eu: ['eu', 'Zone II, Germany'],
  uk: ['eu', '*, United Kingdom'],
  us: ['us', 'Minneapolis, MN'],
  ca: ['ca', 'Calgary, AB'],
} as const;
const run = (source: string, model: FramingModel) => runScript(source, { name: '', model }, BUILDING, { step: 1 });
const make = (at: keyof typeof PLACES, more = '', loads = ''): FramingModel => {
  const [code, place] = PLACES[at];
  const site = `site({ code: "${code}", place: ${JSON.stringify(place)}, soil: "firm"${loads} });`;
  return run(`${site} house({ warm: true, length: 9000, width: 7000, name: "H" }); ${more}`, emptyModel(at)).state.model;
};
const heat = (m: FramingModel): HeatReport => {
  const r = heatOf(m, finder(m));
  if (typeof r === 'string') throw new Error(r);
  return r;
};
const energy = (m: FramingModel) => energyOf(m, heat(m));
const project = (model: FramingModel) => ({ name: '', model });
const ask = (m: FramingModel, source: string) => run(source, m).value;

describe('energy of a house', () => {
  it('is what its heat takes, by what warms it', () => {
    const r = heat(make('eu'));
    const useful = r.year + (3 * 40 * 4.186 * 40 * 365.25) / 3600;
    const by = (source: string) => energy(make('eu', `energy({ source: "${source}" });`));
    expect(by('electric').rooms + by('electric').water).toBeCloseTo(useful, 3);
    expect(by('gas').rooms).toBeCloseTo(r.year / 0.9, 3);
    // a field test of Fraunhofer ISE came to 3.4 over a year
    expect(by('air').factor).toBeGreaterThan(2.7);
    expect(by('air').factor).toBeLessThan(3.6);
    expect(by('gas').bills.map((b) => b.fuel)).toEqual(['gas', 'electricity']);
    expect(by('electric').bills).toHaveLength(1);
  });

  it('goes by the loop in the ground when there is one, until something else is said', () => {
    const m = make('eu', 'loop({ kind: "holes" });');
    const r = heat(m);
    const e = energyOf(m, r);
    expect(e.warmer).toBe('ground');
    expect(e.total).toBeCloseTo(r.electricity.air + r.electricity.pump!, 3);
    expect(energy(run('energy({ source: "gas" })', m).state.model).warmer).toBe('gas');
  });

  it('costs what a kWh costs there, or what somebody types', () => {
    const e = energy(make('ru'));
    expect(e.bills.find((b) => b.fuel === 'gas')!.price!.value).toBeCloseTo(9398.54 / 1000 / 10.35, 4);
    expect(e.cost).toBeCloseTo(
      e.bills.reduce((s, b) => s + b.kWh * b.price!.value, 0),
      6,
    );
    const own = energy(make('ru', 'energy({ prices: { gas: 2 } });'));
    expect(own.bills.find((b) => b.fuel === 'gas')!.price).toEqual({ value: 2 });
    expect(energy(make('ca')).bills.find((b) => b.fuel === 'electricity')!.price!.value).toBe(0.229);
    // usual prices are in no other money
    const model = make('ru');
    expect(energy({ ...model, settings: { ...model.settings, currency: '€' } }).cost).toBeNull();
  });

  it('has a class only where there is one', () => {
    expect(energy(make('ru')).rating).toMatchObject({ kind: 'class', by: 'ru' });
    expect(energy(make('eu')).rating).toMatchObject({ kind: 'class', by: 'de' });
    expect(energy(make('uk')).rating).toMatchObject({ kind: 'compared', usual: 130 });
    expect(energy(make('us')).rating).toMatchObject({ kind: 'compared', usual: 111 });
    expect(energy(make('ca')).rating).toMatchObject({ kind: 'compared', usual: 140 });
    const bare = run('site({ code: "eu", place: "Zone II, Germany" }); house({})', emptyModel('eu')).state.model;
    expect(energy(bare).rating).toBeNull();
  });
});

describe('what to make better', () => {
  it('is worked out by doing it', () => {
    const m = make('ru', 'energy({ source: "electric" });');
    const all = outcome(improvementsOf(project(m), undefined, BUILDING));
    expect(all.length).toBeGreaterThan(4);
    const years = all.map((i) => i.payback ?? Infinity);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    for (const i of all) {
      const after = i.commands.reduce((now, c) => run(`${c.do}(...${JSON.stringify(c.args)})`, now).state.model, m);
      expect(energy(m).total - energy(after).total).toBeCloseTo(i.kWh, 3);
      expect(i.saves).toBeGreaterThan(0);
    }
    // electricity in Moscow costs eight times as much as gas
    const gas = outcome(improvementsOf(project(make('ru')), undefined, BUILDING));
    const wall = (list: typeof all) => list.find((i) => i.key === 'wall')!.payback!;
    expect(wall(gas)).toBeGreaterThan(5 * wall(all));
  });

  it('goes up to the next class by the ways that are worth most, each counted after the others', () => {
    const m = make('eu', 'warmth({ air: "natural" }); energy({ source: "gas" });');
    const best = outcome(bestTogether(project(m), undefined, BUILDING, 'class'))!;
    const before = energy(m).rating!;
    expect(best.reached).toBe(true);
    expect(best.after.rating!.value).toBeLessThanOrEqual((before as { next: { most: number } }).next.most);
    expect(best.saves).toBeGreaterThan(0);
    const alone = outcome(improvementsOf(project(m), undefined, BUILDING));
    const once = [...new Set(best.ways.map((w) => w.key))];
    // together they save no more than each by itself, a step at a time
    if (once.length === best.ways.length) expect(best.kWh).toBeLessThanOrEqual(alone.filter((i) => once.includes(i.key)).reduce((s, i) => s + i.kWh, 0) + 1); // prettier-ignore
  });

  it('takes only what pays for itself in time', () => {
    const m = make('ru', 'energy({ source: "electric" });');
    const [few, many] = [10, 40].map((years) => outcome(bestTogether(project(m), undefined, BUILDING, { years })));
    expect(many!.ways.length).toBeGreaterThan(few?.ways.length ?? 0);
    expect(many!.payback).toBeLessThanOrEqual(40);
    expect(outcome(bestTogether(project(make('us')), undefined, BUILDING, 'class'))).toBeNull();
  });

  it('says commands about one thing once, the last word counting', () => {
    const c = (verb: string, ...args: unknown[]) => ({ do: verb, args: args as never });
    expect(
      joined([c('energy', { source: 'air' }), c('remake', 'h', { a: 1, b: 1 }), c('remake', 'h', { b: 2 }), c('warmth', { leak: 1 })]),
    ).toEqual(
      [c('warmth', { leak: 1 }), c('remake', 'h', { a: 1, b: 2 }), c('energy', { source: 'air' })], // prettier-ignore
    );
  });

  it('keeps sizes that still hold and works out the others again, and the history repeats it', () => {
    const house = make('ru', '', ', snow: 1.5, wind: 0.23');
    const wall = outcome(improvementsOf(project(house), undefined, BUILDING)).find((i) => i.key === 'wall')!;
    expect(outcome(settled(project(house), wall.commands)).commands).toEqual(wall.commands);
    const loads = 'site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm" }); container({ size: "10" }); roof({ shape: "mono" })';
    const m = run(loads, emptyModel('ru')).state.model;
    const roof = m.groups.find((g) => g.made?.by === 'roof')!;
    const { auto, rafterSpacing } = roof.made!.with as { auto: string[]; rafterSpacing: number };
    const sparse = [{ do: 'remake', args: [roof.id, { rafterSpacing: 4 * rafterSpacing, auto }] }];
    const { commands } = outcome(settled(project(m), sparse));
    expect(commands).toHaveLength(2);
    const source = commands.map((c) => `${c.do}(...${JSON.stringify(c.args)});`).join('\n');
    const again = run(source, m).state.model;
    expect(again).toEqual(run(source, m).state.model);
    expect(again.groups.find((g) => g.id === roof.id)!.made!.with.rafterSpacing).toBeLessThan(4 * rafterSpacing);
  });
});

describe('energy in scripts and files', () => {
  it('is said, asked about and forgotten', () => {
    const m = make('eu', 'energy({ source: "gas", prices: { gas: 0.2 } });');
    expect(m.energy).toEqual({ source: 'gas', prices: { gas: 0.2 } });
    expect(ask(m, 'bills()')).toMatchObject({ source: 'gas', rating: { by: 'GEG, Anlage 10' }, money: '€' });
    expect(ask(m, 'improvements().every((i) => i.commands.length > 0)')).toBe(true);
    expect(ask(m, 'bestTogether("class").reached')).toBe(true);
    expect(run('energy({ source: null, prices: { gas: null } })', m).state.model).not.toHaveProperty('energy');
    expect(() => run('energy({ source: "coal" })', m)).toThrow(/source/);
    expect(() => run('energy({ prices: { gas: -1 } })', m)).toThrow();
    expect(() => ask(m, 'bestTogether("best")')).toThrow(/goal/);
  });
  it('goes into a file and is checked on the way back', () => {
    const m = make('eu', 'energy({ source: "gas", prices: { gas: 0.2 } });');
    expect(fromFile(toFile('x', m)).model.energy).toEqual(m.energy);
    expect(fromFile(toFile('x', make('eu'))).model).not.toHaveProperty('energy');
    expect(() => readModel({ ...m, energy: { source: 'coal' } })).toThrow();
    expect(() => readModel({ ...m, energy: { prices: { gas: 'free' } } })).toThrow();
  });
  it('has prices that say where they are from, and are of a likely size', () => {
    for (const all of Object.values(TARIFFS))
      for (const [country, t] of Object.entries(all)) {
        expect(t.url).toMatch(/^https:/);
        expect(t.seen).toMatch(/^202[56]/);
        expect(t.value).toBeGreaterThan(country === 'Russia' ? 0.5 : 0.04);
        expect(t.value).toBeLessThan(country === 'Russia' ? 15 : 0.5);
      }
    for (const all of Object.values(MACHINE_PRICES))
      for (const p of Object.values(all)) expect(p.by === 'estimate' ? p.clause : p.url).toMatch(/own estimate|^https:/);
  });
});
