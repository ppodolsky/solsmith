import { PSF } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { CODE_IDS, terraceRules, emptySite, loadsOn, type CodeId, type Site } from './index';

const run = (code: CodeId, at: Partial<Site> = {}) => {
  const r = loadsOn(
    {
      ...{ subject: 'floor', use: 'terrace', shape: 'mono', slope: 0, top: 0.6, mid: 0.6, length: 4, depth: 3, blocked: false },
      weight: { steel: 0, wood: 0.3, other: 0 },
    },
    code,
    { ...emptySite(code), ...at },
  );
  return {
    load: (kind: string) => r.loads.find((l) => l.kind === kind)?.value,
    down: r.designs.find((l) => l.kind === 'down')!.value,
  };
};

describe('a terrace under the sky, by hand', () => {
  it('people: SP 20 T 8.3, EN 1991-1-1 T 6.2, IRC T R301.5, NBC T 4.1.5.3', () => {
    expect(run('ru').load('live')).toBe(1.5);
    expect(run('eu').load('live')).toBe(2.5);
    expect(run('us').load('live')).toBeCloseTo(40 * PSF, 9);
    expect(run('ca').load('live')).toBe(1.9);
  });

  it('people where little snow lies, snow where it weighs more, never both', () => {
    // SP 20: 1.1 × 0.3 + 1.3 × 1.5 = 2.28, and 1.1 × 0.3 + 1.4 × 2.5 = 3.83
    expect(run('ru', { snow: 0.5 }).down).toBeCloseTo(2.28, 9);
    expect(run('ru', { snow: 2.5 }).down).toBeCloseTo(3.83, 9);
    // Eurocode: 1.35 × 0.3 + 1.5 × 2.5 = 4.155, and with 4 kPa of snow 6.405
    expect(run('eu', { snow: 1 }).down).toBeCloseTo(4.155, 9);
    expect(run('eu', { snow: 4 }).down).toBeCloseTo(6.405, 9);
    // NBC 9.4.2.2: 0.55 × 4 + 0.4 = 2.6 of snow, 1.25 × 0.3 + 1.5 × 2.6 = 4.275
    expect(run('ca', { snow: 4, rain: 0.4 }).load('snow')).toBeCloseTo(2.6, 9);
    expect(run('ca', { snow: 4, rain: 0.4 }).down).toBeCloseTo(4.275, 9);
    expect(run('ca', { snow: 1, rain: 0.4 }).down).toBeCloseTo(1.25 * 0.3 + 1.5 * 1.9, 9);
    // ASCE 7-22: snow is a design value already, 1.2 × 0.3 + 1 × 4
    expect(run('us', { snow: 4 }).down).toBeCloseTo(4.36, 9);
    expect(run('us', { snow: 1 }).down).toBeCloseTo(1.2 * 0.3 + 1.6 * 40 * PSF, 9);
  });

  it('snow nobody has given is not made up', () => {
    for (const code of CODE_IDS) expect(run(code).load('snow')).toBeUndefined();
  });
});

describe('railings and stairs of a deck', () => {
  it('Canada asks for a higher one over a drop of 1.8 m', () => {
    expect(terraceRules('ca', 1800).guard).toMatchObject({ from: 600, height: 900, opening: 100 });
    expect(terraceRules('ca', 1801).guard.height).toBe(1070);
  });
  it('the USA from 30 in on, 36 in high, against 200 lbf', () => {
    expect(terraceRules('us').guard).toMatchObject({ from: 762, height: 914 });
    expect(terraceRules('us').push).toMatchObject({ line: 0, one: 0.89 });
  });
  it('Russia and Europe say what a railing bears, and where they have no rule none is claimed', () => {
    expect(terraceRules('ru').push.line).toBe(0.5);
    expect(terraceRules('eu').push.line).toBe(0.5);
    for (const code of ['ru', 'eu'] as const) expect([terraceRules(code).guard.ref, terraceRules(code).stairs.ref]).toEqual([null, null]);
  });
});
