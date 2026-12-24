import { describe, expect, it } from 'vitest';
import { vec } from '@buildkit/geometry/vec3';
import { findMaterial } from '../materials/presets';
import { DEFAULT_SETTINGS, type Item, type Member, type Panel } from '../model/model';
import { orderCsv, orderLines, type OrderWords } from './order';
import { takeoff } from './takeoff';
import type { LengthUnits } from '../materials/units';

const stick = (id: string, material: string, length: number): Member => ({
  id,
  kind: 'member',
  role: 'stud',
  material,
  start: vec(0, 0, 0),
  end: vec(0, 0, length),
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
});
const sheet = (id: string, material: string, w: number, h: number): Panel => ({
  id,
  kind: 'panel',
  role: 'covering',
  material,
  points: [vec(0, 0, 0), vec(w, 0, 0), vec(w, h, 0), vec(0, h, 0)],
  holes: [],
});
const run = (items: Item[], settings = {}) =>
  takeoff({ preset: 'ru', items, settings: { ...DEFAULT_SETTINGS, fasteners: false, ...settings } }, (id) => findMaterial(id));
const words: OrderWords = {
  fastener: {
    roofScrews: 'Roof',
    sheetScrews: 'Sheet',
    screw: 'Screw',
    nail: 'Nail',
    bolt: 'Bolt',
    strap: 'Strap',
    block: 'Block',
    clip: 'Clip',
    ringNail: 'Ring nail',
    plateScrew: 'Plate screw',
    staples: 'Staples',
  },
};

describe('takeoff', () => {
  it('counts ten 50×150×2500 studs: 0.1875 m³ net, five 6 m boards = 0.225 m³ bought', () => {
    const t = run(Array.from({ length: 10 }, (_, i) => stick(`s${i}`, 'ru-50x150', 2500)));
    const s = t.sticks[0]!;
    expect(s.cuts).toMatchObject([{ length: 2500, count: 10 }]);
    expect(s.netVolume).toBeCloseTo(0.1875, 6);
    expect(s.buy).toEqual([{ stock: 6000, count: 5 }]); // ten 3 m boards would be the same 30 m, but more sticks
    expect(s.boughtVolume).toBeCloseTo(0.225, 6);
    expect(s.waste).toBeCloseTo(1 - 25 / 30, 6);
    expect(t.timberBought).toBeCloseTo(0.225, 6);
  });

  it('flags members longer than stock and respects a delivery limit', () => {
    expect(run([stick('a', 'ru-50x150', 6200)]).oversize).toEqual(['a']);
    expect(run([stick('a', 'ru-50x150', 3500)]).oversize).toEqual([]);
    expect(run([stick('a', 'ru-50x150', 3500)], { maxStock: 3000 }).oversize).toEqual(['a']);
  });

  it('buys whole sheets with waste: 10 m² + 10 % over 3.125 m² sheets is 4', () => {
    const p = run([sheet('p', 'ru-osb-12', 4000, 2500)]).panels[0]!;
    expect(p.netArea).toBeCloseTo(10);
    expect(p.pieces).toBe(4);
    expect(p.boughtArea).toBeCloseTo(12.5);
    expect(p.boughtVolume).toBeCloseTo(0.15);
  });

  it('cuts roofing to the slope: 6658 across at 1000 cover is 7 sheets of 5000', () => {
    const p = run([sheet('p', 'ru-c21', 6658, 5000)]).panels[0]!;
    expect(p.lengths).toEqual([{ length: 5000, count: 7 }]);
    expect(p.boughtArea).toBeCloseTo(35);
    expect(p.netArea).toBeCloseTo(33.29);
  });

  it('counts board feet by nominal size: a 2×6 of 16 ft is 16', () => {
    const s = run([stick('a', 'na-2x6', 4800)]).sticks[0]!;
    expect(s.boardFeet).toBeCloseTo(16, 6);
  });

  it('leaves unknown materials out and says so', () => {
    expect(run([stick('a', 'nope', 1000)]).unknown).toEqual(['a']);
  });
});

describe('order', () => {
  const t = run([stick('a', 'ru-50x150', 2900), sheet('p', 'ru-osb-12', 1000, 1000)]);

  it('prices timber by volume: 0.0225 m³ at 20 000 is 450', () => {
    const l = orderLines(t, 'ru', words, { 'ru-50x150': { value: 20_000, per: 'm3' } });
    expect(l[0]).toMatchObject({ name: 'Доска 50×150', length: 3000, count: 1 });
    expect(l[0]!.total).toBeCloseTo(450);
    expect(l[1]!.total).toBeUndefined();
  });

  it('writes a CSV spreadsheets read with a decimal comma, and defuses formulas', () => {
    const lines = orderLines(t, 'en', words).map((l, i) => (i ? l : { ...l, name: '=HYPERLINK("x")' }));
    const csv = orderCsv(lines, {
      headers: ['Name', 'mm', 'n', 'unit', 'm3', 'm2', 'price', 'per', 'total'],
      units: { pcs: 'pcs', sheets: 'sheets', rolls: 'rolls', packs: 'packs', cans: 'cans', m3: 'm³' },
      per: { m3: 'm3', m2: 'm2', m: 'm', pcs: 'pcs', bf: 'bf', ft: 'ft', ft2: 'ft2', yd3: 'yd3', kg: 'kg', t: 't', lb: 'lb', l: 'l', gal: 'gal' }, // prettier-ignore
      decimal: ',',
      roughMark: 'rough',
      in: 'mm',
    });
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const rows = csv.slice(1).split('\r\n');
    expect(rows[1]).toBe(`"'=HYPERLINK(""x"")";3000;1;pcs;0,023;;;;;`);
    expect(rows[2]).toBe('OSB-3 2500×1250×12;;1;sheets;0,038;3,13;;;;');
  });

  it('writes the same order in feet, square and cubic feet and pounds', () => {
    const us = takeoff(
      { preset: 'us', items: [stick('a', 'na-2x6', 2438.4), stick('b', 'na-2x6', 2438.4)], settings: { ...DEFAULT_SETTINGS, fasteners: false } }, // prettier-ignore
      (id) => findMaterial(id),
    );
    const units = { pcs: 'pcs', sheets: 'sheets', rolls: 'rolls', packs: 'packs', cans: 'cans', m3: 'yd³' };
    const per = { m3: 'm3', m2: 'm2', m: 'm', pcs: 'pcs', bf: 'bf', ft: 'ft', ft2: 'ft2', yd3: 'yd3', kg: 'kg', t: 't', lb: 'lb', l: 'l', gal: 'gal' }; // prettier-ignore
    const csv = (u: LengthUnits) =>
      orderCsv(orderLines(us, 'en', words, {}, u), { headers: [], units, per, decimal: '.', roughMark: '', in: u }).split('\r\n')[1]!;
    // two sticks of 1 1/2" × 5 1/2" × 8' are 11/12 ft³
    expect(csv('ftin')).toBe(`Lumber 2×6,8',2,pcs,0.917,,,,,`);
    expect(csv('mm')).toBe('Lumber 2×6 (38×140),2438.4,2,pcs,0.026,,,,,');
    const can = { id: 'c', priceKey: 'c', kind: 'coat', name: 'Stain', count: 2, unit: 'cans', litres: 3.785411784 } as const;
    const cans = (u: LengthUnits) =>
      orderCsv([can], { headers: [], units, per, decimal: '.', roughMark: '', in: u }).split('\r\n')[1]!.split('",')[0];
    expect([cans('ftin'), cans('mm')]).toEqual(['"Stain, 1 gal', '"Stain, 3.79 l']);
  });
});
