import { describe, expect, it } from 'vitest';
import { FT, MPH, PSF } from '@buildkit/geometry/units';
import { CODE_IDS, CODES, DOCS, emptySite, loadsOn, RU_TOWNS, SUBJECTS, type CodeId, type Site, type Subject, type Surface } from './index';
import { peakPressure } from './codes/eu';
import { correlation } from './codes/ru';
import { velocityPressure } from './codes/us';
import { exposure } from './codes/ca';

const surface = (patch: Partial<Surface> = {}): Surface => ({
  subject: 'canopy',
  use: 'home',
  shape: 'mono',
  slope: 10,
  top: 4,
  mid: 3.5,
  length: 5,
  depth: 5,
  blocked: false,
  weight: { steel: 0.1, wood: 0.2, other: 0 },
  ...patch,
});
const site = (patch: Partial<Site>): Site => ({ snow: null, rain: null, wind: null, terrain: '', ...patch });
const run = (code: CodeId, s: Partial<Surface>, at: Partial<Site>) => {
  const r = loadsOn(surface(s), code, site(at));
  const load = (kind: string) => r.loads.find((l) => l.kind === kind)?.value;
  const design = (kind: string) => r.designs.find((l) => l.kind === kind)?.value;
  return { ...r, load, design };
};
const cos10 = Math.cos((10 * Math.PI) / 180);

describe('SP 20.13330.2016', () => {
  const place = { snow: 1.8, wind: 0.23, terrain: 'A' };
  it('takes the snow of the ground on a gentle roof and none from 60°', () => {
    expect(run('ru', {}, place).load('snow')).toBeCloseTo(1.8);
    expect(run('ru', { slope: 45 }, place).load('snow')).toBeCloseTo(0.9);
    expect(run('ru', { slope: 60 }, place).load('snow')).toBe(0);
  });
  it('drifts a quarter more to one slope of a gable between 15° and 40°', () => {
    expect(run('ru', { shape: 'gable', slope: 25 }, place).load('drift')).toBeCloseTo(2.25);
    expect(run('ru', { shape: 'gable', slope: 10 }, place).load('drift')).toBeUndefined();
  });
  it('correlates pulsations as table 11.6 does', () => {
    expect(correlation(5, 5)).toBeCloseTo(0.89);
    expect(correlation(7.5, 10)).toBeCloseTo(0.855);
    expect(correlation(500, 500)).toBeCloseTo(0.38);
  });
  it('blows on a canopy by table В.4: by hand', () => {
    const r = run('ru', {}, place);
    const main = 0.23 * 0.75 * (1 + 0.85 * 0.89); // up to 5 m, 5 × 5 m
    expect(r.load('windDown')).toBeCloseTo(main * 0.9);
    expect(r.load('windUp')).toBeCloseTo(-main * 0.75);
    expect(r.load('edge')).toBeCloseTo(-0.23 * 0.75 * 1.85 * 1.3);
    const dead = 0.3 / cos10;
    expect(r.design('down')).toBeCloseTo((1.05 * 0.1 + 1.1 * 0.2) / cos10 + 1.4 * 1.8 + 0.9 * 1.4 * main * 0.9);
    expect(r.design('up')).toBeCloseTo(0.9 * dead - 1.4 * main * 0.75);
    expect(r.uneven).toBeCloseTo((2 * (2 * 1.3 + 0.2)) / (3 * 1.5));
  });
  it('lifts a gable canopy too, by wind along the ridge', () => {
    expect(run('ru', { shape: 'gable', slope: 25 }, place).load('windUp')).toBeLessThan(-0.2);
  });
  it('factors floor loads by their size', () => {
    expect(run('ru', { subject: 'floor', slope: 0 }, {}).design('down')).toBeCloseTo(0.325 + 1.3 * 1.5);
    expect(run('ru', { subject: 'floor', use: 'office', slope: 0 }, {}).design('down')).toBeCloseTo(0.325 + 1.2 * 2);
  });
  it('knows the towns of table К.1', () => {
    expect(RU_TOWNS).toHaveLength(180);
    const by = new Map(RU_TOWNS);
    expect([by.get('Барнаул'), by.get('Ярославль'), by.get('Майкоп')]).toEqual([1.55, 1.8, 0.9]);
    expect(RU_TOWNS.every(([, s]) => s >= 0.4 && s <= CODES.ru.site.snow.max)).toBe(true);
  });
});

describe('EN 1991', () => {
  const place = { snow: 1.5, wind: 25, terrain: 'II' };
  it('gives the exposure of figure 4.2 at 10 m: about 2.35 in country II and 1.7 in III', () => {
    const mean = (0.5 * 1.25 * 25 * 25) / 1000;
    expect(peakPressure(25, 'II', 10) / mean).toBeCloseTo(2.35, 1);
    expect(peakPressure(25, 'III', 10) / mean).toBeCloseTo(1.7, 1);
    expect(peakPressure(25, 'IV', 3)).toBe(peakPressure(25, 'IV', 10)); // nothing below the least height
  });
  it('lifts a canopy more when something stands under it', () => {
    const q = peakPressure(25, 'II', 4);
    expect(run('eu', {}, place).load('windUp')).toBeCloseTo(-0.9 * q);
    expect(run('eu', { blocked: true }, place).load('windUp')).toBeCloseTo(-1.4 * q);
  });
  it('adds up by 6.10', () => {
    const q = peakPressure(25, 'II', 4);
    const dead = 0.3 / cos10;
    const r = run('eu', {}, place);
    expect(r.design('down')).toBeCloseTo(1.35 * dead + 1.5 * 1.2 + 1.5 * 0.6 * 0.5 * q);
    expect(r.design('up')).toBeCloseTo(0.9 * dead - 1.5 * 0.9 * q);
  });
  it('averages a long fence over its zones and keeps its end for itself', () => {
    const q = peakPressure(25, 'II', 2);
    const r = run('eu', { subject: 'fence', top: 2, length: 20 }, place);
    expect(r.load('windDown')! / q).toBeCloseTo((3.4 * 0.6 + 2.1 * 3.4 + 1.7 * 4 + 1.2 * 12) / 20);
    expect(r.load('edge')! / q).toBeCloseTo(-3.4);
  });
});

describe('IBC with ASCE 7', () => {
  const place = { snow: 40 * PSF, wind: 115 * MPH, terrain: 'C' };
  it('has the velocity pressure of 0.00256 Kz V²', () => {
    expect(velocityPressure(115 * MPH, 'C', 3) / PSF).toBeCloseTo(0.00256 * 0.85 * 115 * 115);
    expect(velocityPressure(115 * MPH, 'B', 30 * FT) / PSF).toBeCloseTo(0.00256 * 0.7 * 115 * 115);
  });
  it('takes the larger of the sloped and the least snow of a low roof', () => {
    expect(run('us', {}, place).load('snow')! / PSF).toBeCloseTo(33.6);
    expect(run('us', {}, { ...place, snow: 25 * PSF }).load('snow')! / PSF).toBeCloseTo(25);
  });
  it('blows on an open slope by figure 27.3-4', () => {
    const q = velocityPressure(115 * MPH, 'C', 3.5) * 0.85 * 0.85;
    const r = run('us', { slope: 15 }, place);
    expect(r.load('windDown')).toBeCloseTo(q * 1.45);
    expect(r.load('windUp')).toBeCloseTo(-q * 1.1);
  });
  it('never leaves a wall under 16 psf, and says that corners are not covered', () => {
    const r = run('us', { subject: 'wall', slope: 90 }, { ...place, wind: 60 * MPH });
    expect(r.load('windDown')! / PSF).toBeCloseTo(16);
    expect(r.notes).toContain('noEdge');
  });
  it('pushes a fence as the published example does: 26.6 psf, 120 × 6 ft', () => {
    // mecaenterprises.com, wind loads on freestanding walls: Cf 1.3 along it and 4.07 at the end
    const r = run('us', { subject: 'fence', top: 6 * FT, length: 120 * FT }, place);
    const q = velocityPressure(115 * MPH, 'C', 1.8) * 0.85 * 0.85;
    expect(r.load('windDown')! / q).toBeCloseTo(1.3);
    expect(r.load('edge')! / q / 0.8).toBeCloseTo(-4.07, 1);
  });
});

describe('NBC 2020', () => {
  const place = { snow: 2, rain: 0.4, wind: 0.4, terrain: 'open' };
  it('has snow with its rain, and 1.25 of the snow on the lee of a gable', () => {
    expect(run('ca', {}, place).load('snow')).toBeCloseTo(2 * 0.8 + 0.4);
    expect(run('ca', { shape: 'gable', slope: 25 }, place).load('drift')).toBeCloseTo(2 * 0.8 * 1.25 + 0.4);
    // lower than the snow is deep: the roof gets what the ground gets
    expect(run('ca', { mid: 1.5, top: 1.6 }, place).load('snow')).toBeCloseTo(2.4);
  });
  it('has exposures that hold below 6 m', () => {
    expect(exposure('open', 3)).toBeCloseTo(0.903, 2);
    expect(exposure('rough', 3)).toBe(0.7);
    expect(exposure('open', 10)).toBeCloseTo(1);
  });
  it('says when it borrows a table', () => {
    expect(run('ca', {}, place).notes).toContain('borrowed');
    expect(run('ca', { subject: 'roof' }, place).notes).not.toContain('borrowed');
  });
});

describe('every code', () => {
  const full: Record<CodeId, Partial<Site>> = {
    ru: { snow: 1.5, wind: 0.3, terrain: 'B' },
    eu: { snow: 1, wind: 26, terrain: 'III' },
    us: { snow: 30 * PSF, wind: 110 * MPH, terrain: 'B' },
    ca: { snow: 2, rain: 0.2, wind: 0.4, terrain: 'rough' },
  };
  it.each(CODE_IDS)('%s: signs, references and finite numbers for every subject, shape and slope', (code) => {
    for (const subject of SUBJECTS)
      for (const shape of ['mono', 'gable', 'valley'] as const)
        for (const slope of [0, 3, 7, 12, 20, 28, 40, 58, 70])
          for (const blocked of [false, true]) {
            const r = run(code, { subject, shape, slope, blocked }, full[code]);
            for (const l of [...r.loads, ...r.designs]) {
              expect(Number.isFinite(l.value), `${subject} ${shape} ${slope} ${l.kind}`).toBe(true);
              expect(DOCS[l.ref.doc]).toBeDefined();
              expect(l.how).not.toMatch(/NaN|undefined/);
              if (['windUp', 'edge', 'up'].includes(l.kind)) expect(l.value).toBeLessThanOrEqual(0);
              else expect(l.value).toBeGreaterThanOrEqual(0);
            }
            expect(r.designs.some((d) => d.kind === 'down')).toBe(true);
            expect(r.uneven).toBeGreaterThanOrEqual(1);
            expect(r.uneven).toBeLessThanOrEqual(2);
          }
  });
  it.each(CODE_IDS)('%s: gives no answer for a roof until snow and wind are known', (code) => {
    const known = loadsOn(surface(), code, emptySite(code));
    expect(known.designs).toEqual([]);
    expect(known.loads.map((l) => l.kind)).toEqual(['dead', 'live']);
  });
  it('makes the open country the worst one', () => {
    for (const code of CODE_IDS) {
      const down = CODES[code].site.terrains.map((terrain) => run(code, {}, { ...full[code], terrain }).load('windUp')!);
      expect(down).toEqual([...down].sort((a, b) => a - b));
    }
  });
  it('lists only documents of the library, each with a place to read it', () => {
    for (const c of Object.values(CODES)) expect(c.docs.every((d) => DOCS[d].code === c.id)).toBe(true);
    const seen = new Set<Subject | string>(Object.values(DOCS).flatMap((d) => d.clauses.map((c) => c.about)));
    for (const s of SUBJECTS) expect(seen).toContain(s);
    for (const d of Object.values(DOCS)) expect(d.url).toMatch(/^https:\/\//);
  });
});
