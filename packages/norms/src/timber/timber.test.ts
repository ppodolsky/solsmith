import { PSI } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { gradeOf, TIMBER } from './index';

const stick = (width: number, height: number, shared = false) => ({ width, height, shared });

describe('what timber bears', () => {
  it('Russia: grade 2 by thickness, under snow and under its own weight alone', () => {
    const board = TIMBER.ru.resist(stick(50, 200), '2', 0.1)!;
    expect(board.bending.value).toBeCloseTo(12.87, 2); // 19.5 × 0.66
    expect(board.shear.value).toBeCloseTo(1.584, 3); // 2.4 × 0.66
    expect(TIMBER.ru.resist(stick(150, 150), '2', 0.1)!.bending.value).toBeCloseTo(22.5 * 0.66, 5);
    expect(TIMBER.ru.resist(stick(50, 200), '2', 0.9)!.bending.value).toBeCloseTo(19.5 * 0.53, 5);
    // slenderness 69.3: φ = 1 − 0.8 × 0.693²; 138.6: φ = 3000 / 138.6²
    const post = TIMBER.ru.resist(stick(150, 150), '2', 0.1)!;
    expect(post.compression(3000, 150).value / (22.5 * 0.66)).toBeCloseTo(0.616, 3);
    expect(post.compression(6000, 150).value / (22.5 * 0.66)).toBeCloseTo(0.156, 3);
    expect(TIMBER.ru.sag(stick(50, 200), '2', { dead: 0.3, snow: 1.8 })[0]).toMatchObject({ load: 1.2, e: 9000 });
    expect(TIMBER.ru.sag(stick(50, 200), '2', { dead: 0, snow: 0 })[0]!.limit(4500)).toBe(175);
  });

  it('Eurocode: C24', () => {
    const r = TIMBER.eu.resist(stick(60, 200), 'C24', 0.1)!;
    expect(r.bending.value).toBeCloseTo((24 * 0.8) / 1.3, 5);
    expect(TIMBER.eu.resist(stick(60, 100), 'C24', 0.1)!.bending.value).toBeCloseTo((24 * 1.0845 * 0.8) / 1.3, 2);
    // slenderness 86.6: relative 1.469, kc 0.39
    expect(r.compression(3000, 120).value / ((21 * 0.8) / 1.3)).toBeCloseTo(0.39, 2);
    expect(TIMBER.eu.sag(stick(60, 200), 'C24', { dead: 1, snow: 1 }).map((s) => s.load)).toEqual([2, 2.8]);
  });

  it('USA: NDS tables 4A, 4B and 4D', () => {
    const r = TIMBER.us.resist(stick(38, 184, true), 'spf', 0.1)!;
    expect(r.bending.value).toBeCloseTo(875 * 2.54 * 0.85 * 0.8 * 1.2 * 1.15 * PSI, 3);
    expect(TIMBER.us.resist(stick(140, 140), 'spf', 0.1)!.bending.value).toBeCloseTo(500 * 2.54 * 0.85 * 0.8 * PSI, 3);
    expect(TIMBER.us.resist(stick(140, 241), 'spf', 0.1)!.bending.value).toBeCloseTo(600 * 2.54 * 0.85 * 0.8 * PSI, 3);
    expect(TIMBER.us.resist(stick(38, 184), 'sp', 0.1)!.bending.value).toBeCloseTo(925 * 2.54 * 0.85 * 0.8 * PSI, 3);
    expect(TIMBER.us.resist(stick(19, 140), 'spf', 0.1)).toBeNull(); // boards under 2" are not in the tables
    expect(r.compression(10_000, 38).value).toBe(0); // more slender than 50
  });

  it('Canada: agrees with the beam tables of the Wood Design Manual', () => {
    // Mr of single No. 2 timbers, kN·m; Vr, kN (errata of February 2020, p. 66)
    const table = [
      ['spf', 140, 140, 2.25, 18.3],
      ['spf', 191, 241, 8.38, 39.8],
      ['spf', 140, 241, 9.22, 29.2],
      ['dfl', 140, 191, 5.98, 31.3],
      ['dfl', 191, 292, 24.2, 55.2],
      ['hf', 191, 191, 6.11, 34.1],
      ['hf', 140, 292, 13.2, 32.4],
    ] as const;
    for (const [grade, b, h, moment, shear] of table) {
      const r = TIMBER.ca.resist(stick(b, h), grade, 0.1)!;
      expect((r.bending.value * b * h ** 2) / 6e6 / moment).toBeCloseTo(1, 1.7);
      expect((r.shear.value * b * h) / 1500 / shear).toBeCloseTo(1, 1.7);
    }
    // 38 × 235 S-P-F joist of three or more: 4.49 kN·m
    expect((TIMBER.ca.resist(stick(38, 235, true), 'spf', 0.1)!.bending.value * 38 * 235 ** 2) / 6e6).toBeCloseTo(4.49, 1);
  });

  it('falls back to the usual grade of a code', () => {
    expect(gradeOf('eu', 'C16')).toBe('C16');
    expect(gradeOf('us', 'C16')).toBe('spf');
    expect(gradeOf('ru', undefined)).toBe('2');
  });
});
