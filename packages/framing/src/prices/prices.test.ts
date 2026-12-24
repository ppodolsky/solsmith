import { describe, expect, it } from 'vitest';
import { PRESETS, type BuiltInId } from '../materials/presets';
import { readItem } from '../file/file';
import { emptyModel, type FramingModel } from '../model/model';
import { takeoff } from '../order/takeoff';
import { finder } from '../script/read';
import type { OrderLine } from '../order/order';
import { isOnDucts, PART_IDS } from '../materials/parts';
import { costOf, PRICES, stickWork, usualPrice, withPrices, WORK } from './index';

const stick = (id: string, material: string, length: number) =>
  readItem({
    kind: 'member',
    id,
    role: 'beam',
    material,
    start: { x: 0, y: 0, z: 0 },
    end: { x: length, y: 0, z: 0 },
    roll: 0,
    cutStart: 0,
    cutEnd: 0,
  });
const cost = (model: FramingModel) => costOf(takeoff(model, finder(model)), model, finder(model));

describe('usual prices', () => {
  it('say where they are from, and are of a likely size', () => {
    for (const { timber, wood, goods, piles, hour } of Object.values(PRICES))
      for (const p of [
        ...Object.values(timber).flat(),
        wood,
        hour,
        ...Object.values(goods).flat(),
        ...piles.flatMap((x) => [...x.pile, ...x.work]),
      ]) {
        expect(p.what.length).toBeGreaterThan(3);
        expect(p.clause.length).toBeGreaterThan(2);
        expect(p.value.value).toBeGreaterThan(0);
        if (p.by !== 'estimate') expect(p.url ?? p.clause).toMatch(/\w/);
      }
  });

  it.each(Object.keys(PRESETS) as BuiltInId[])('are there for all timber, screw piles and roofing of a country: %s', (region) => {
    const without = PRESETS[region].materials.filter((m) => !usualPrice(region, m, m.kind === 'stick' ? m.stock[0] : undefined));
    // stone has no usual price; the rest nobody sells there by a list
    for (const m of without)
      expect(m.kind === 'stick' && !m.pile?.helix ? (m.pile ? 'pile' : m.id) : m.kind).not.toMatch(/^(cover|sheet|roll|[a-z]+-\d)/);
  });

  it('give way to those of the user, for things and for work', () => {
    const model = { ...emptyModel('ru'), items: [stick('a', 'ru-50x150', 6000), stick('b', 'ru-50x150', 6000)] };
    const usual = cost(model);
    expect(usual).toMatchObject({ isAbout: true, missing: [] });
    const prices = { 'ru-50x150@6000': { value: 10_000, per: 'm3' }, work: { value: 100, per: 'pcs' } } as const;
    const own = cost({ ...model, settings: { ...model.settings, prices } });
    expect(own.isAbout).toBe(false);
    expect(own.total).toBeCloseTo(2 * 0.05 * 0.15 * 6 * 10_000 + 200);
    expect(usual.lines.find((l) => l.id === 'work')!.total).toBeCloseTo(2 * stickWork('ru').price.value);
  });

  it('count hardware by the piece, by the steel in it, and leave out what nobody has a price for', () => {
    const line = (id: string, count: number, mass?: number): OrderLine => ({
      ...{ id, priceKey: id, kind: 'part', name: id, unit: 'pcs', count },
      ...(mass && { mass }),
    });
    const model = emptyModel('ru');
    const lines = [line('clamp', 1, 2), line('clamp-more', 4, 8), line('bracket', 4), { ...line('coat-deep@20', 1, 20), volume: 0.02 }];
    const [one, four, brackets, coat] = withPrices(lines, model, finder(model));
    expect(one!.total).toBeCloseTo(2 * WORK.welded.value.value * PRICES.ru.goods.plate![0]!.value.value);
    expect(four!.total).toBeCloseTo(4 * one!.total!);
    expect(brackets!.total).toBeCloseTo(2 * one!.total!);
    expect(coat!.total).toBeUndefined();
  });

  it('are not taken in other money, and what has no price is not free', () => {
    const model = { ...emptyModel('ru'), items: [stick('a', 'ru-50x150', 6000)] };
    const other = cost({ ...model, settings: { ...model.settings, currency: '$' } });
    expect(other.total).toBe(0);
    expect(other.missing.length).toBeGreaterThan(0);
  });
});

describe('prices of ducts', () => {
  it.each(Object.keys(PRESETS) as BuiltInId[])('are there for every part by its size: %s', (region) => {
    const model = emptyModel(region);
    const ids = PART_IDS.filter(isOnDucts);
    const parts = ids.map((part): OrderLine => ({ id: `${part}@160x125`, priceKey: `${part}@160x125`, kind: 'part', name: part, unit: 'pcs', count: 2 })); // prettier-ignore
    for (const l of withPrices(parts, model, finder(model))) expect(l.total, l.name).toBeGreaterThan(0);
  });
  it('are those of the list for a Ø that is in it', () => {
    const model = emptyModel('ru');
    const line = { id: 'duct-tee@125x100', priceKey: 'duct-tee@125x100', kind: 'part', name: 'Tee', unit: 'pcs', count: 3 } as const;
    expect(withPrices([line], model, finder(model))[0]!.total).toBe(3 * 628);
    expect(usualPrice('ru', finder(model)('x-duct-160')!)!.price).toEqual({ value: 743, per: 'm' });
  });
});
