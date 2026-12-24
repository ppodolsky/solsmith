import { describe, expect, it } from 'vitest';
import { airPumpFactor } from '@buildkit/physics';
import { carbonOf, countryOf, deGrade, ruGrade, ruMost, ruSpends, usualSpends, weatherAt, type Weather } from './index';

const at = (place: string, more: Partial<Weather> = {}): Weather => ({ ...weatherAt('ru', 'Москва')!, place, ...more });

describe('the count of SP 50, annex Б', () => {
  // SP 50.13330.2012, annex Р: a block of flats in Dubna
  const w = at('Дубна', { season: { days: 216, mean: -3.1 } });
  const volume = 34_229;
  const dubna = ruSpends(
    {
      volume,
      floor: 13_080,
      lived: 3793,
      each: 25.1,
      inside: 20,
      through: 0.168 * volume,
      always: 0.439 * 0.85 * volume,
      leaks: 0,
      back: 0,
      sun: 1_047_981 / 3.6,
    },
    w,
  )!;
  it('comes to the parts of its example', () => {
    expect(dubna.shell).toBeCloseTo(0.168, 3);
    expect(dubna.air).toBeCloseTo(0.137, 3);
    expect(dubna.own).toBeCloseTo(0.075, 3);
    expect(dubna.sun).toBeCloseTo(0.071, 3);
  });
  it('makes kWh of them as the example does', () => {
    // the example has an older formula for what free heat is of use: 0.219 there
    expect((dubna.year / dubna.q) * 0.219).toBeCloseTo(897_739, -4);
    expect(dubna.q).toBeCloseTo(0.168 + 0.137 - (0.9 / (1 + 0.5 * 0.439)) * (0.075 + 0.071), 2);
  });
  it('gives back what a recuperator saves', () => {
    const h = { volume: 300, floor: 100, lived: 65, each: 30, inside: 20, through: 100, always: 105, leaks: 0, back: 0, sun: 0 };
    expect(ruSpends({ ...h, back: 0.8 }, w)!.air).toBeCloseTo(ruSpends(h, w)!.air * 0.2, 6);
    expect(ruSpends(h, { ...w, season: undefined })).toBeNull();
  });
  it('lets small houses take more, between the rows of the table', () => {
    expect(ruMost(24)).toBe(0.579);
    expect(ruMost(125)).toBeCloseTo(0.486, 3);
    expect(ruMost(250, 3)).toBe(0.455);
    expect(ruMost(5000)).toBe(0.336);
  });
});

describe('classes', () => {
  it('go by the scales of the documents', () => {
    // 0.219 of 0.319 allowed: B+ in the example
    expect(ruGrade((0.219 / 0.319 - 1) * 100).letter).toBe('B+');
    expect(ruGrade(0)).toMatchObject({ letter: 'C', next: { letter: 'C+', most: -5 } });
    expect(ruGrade(80).letter).toBe('E');
    expect(ruGrade(-70)).toMatchObject({ letter: 'A++', next: null });
    expect([30, 31, 75, 100.5, 251].map((v) => deGrade(v).letter)).toEqual(['A+', 'A', 'B', 'D', 'H']);
  });
  it('are not made up where there are none: others are compared with', () => {
    expect(usualSpends('ru', at('Москва'))).toBeNull();
    expect(usualSpends('eu', at('Berlin, Germany'))).toBeNull();
    expect(usualSpends('eu', at('*, United Kingdom'))).toMatchObject({ value: 130, ref: { doc: 'need' } });
    expect(['5A', '4A', '3B', '2A', '4C', '7'].map((zone) => usualSpends('us', at('X', { zone }))!.value)).toEqual([111, 72.6, 51.8, 36.3, 79.7, 111]); // prettier-ignore
  });
});

describe('carbon', () => {
  it('is that of the country, and of Europe where that is not known', () => {
    expect(countryOf('eu', { place: 'Oslo, Norway' })).toBe('Norway');
    expect(carbonOf('electricity', 'Norway')).toBe(28);
    expect(carbonOf('electricity', 'Austria')).toBe(210);
    expect(carbonOf('gas', 'Germany')).toBeCloseTo(216, 0);
  });
});

describe('a heat pump on the air', () => {
  it('follows the curve of Ruhnau et al. for houses', () => {
    expect(airPumpFactor(7, 35)).toBeCloseTo(0.85 * (6.08 - 0.0941 * 28 + 0.000464 * 784), 6);
    expect(airPumpFactor(-7, 35)).toBeLessThan(airPumpFactor(7, 35));
    expect(airPumpFactor(30, 35)).toBe(airPumpFactor(20, 35));
    expect(airPumpFactor(-60, 60)).toBeGreaterThanOrEqual(1);
  });
});
