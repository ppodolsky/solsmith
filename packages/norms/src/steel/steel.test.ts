import { describe, expect, it } from 'vitest';
import { boltPasses, crushing, screwHolds, SCREWS } from '../joints';
import { gradeOf } from '../timber';
import { bladeStrength, steel } from './index';

const CODES = ['ru', 'eu', 'us', 'ca'] as const;

describe('steel', () => {
  it('loses strength as a column gets slender', () => {
    for (const code of CODES) {
      const s = steel(code);
      const at = [10, 50, 100, 150, 200, 300].map((l) => s.compression(l).value);
      at.slice(1).forEach((v, i) => expect(v).toBeLessThan(at[i]!));
      expect(at[0]).toBeLessThanOrEqual(s.bending.value + 1e-9);
      // Euler's load is never passed
      expect(at[4]).toBeLessThan((Math.PI ** 2 * 206_000) / 200 ** 2);
    }
    // SP 16, type c at λ̄ = 2: δ = 9.87 (0.96 + 0.28) + 4 = 16.24
    const slim = 2 * Math.sqrt(206_000 / 230);
    expect(steel('ru').compression(slim).value).toBeCloseTo(0.9 * 230 * ((0.5 * (16.239 - Math.sqrt(16.239 ** 2 - 157.92))) / 4), 1);
  });
  it('bends a blade by the square of its thickness', () => {
    expect(bladeStrength('eu', 8, 0.3, 0.108) / bladeStrength('eu', 4, 0.3, 0.108)).toBeCloseTo(4);
    // without a shaft: M = q R² / 3 at the middle, for yield lines of a plate held there
    expect(bladeStrength('eu', 5, 0.3, 1e-9)).toBeCloseTo((235 * 25) / 4000 / (0.15 ** 2 / 3), 3);
  });
});

describe('joints', () => {
  it('have a value under every code', () => {
    for (const code of CODES) {
      const grade = gradeOf(code, null);
      expect(crushing(code, grade).value).toBeGreaterThan(1);
      expect(crushing(code, grade).value).toBeLessThan(6);
      expect(screwHolds(code, grade, SCREWS.frame).value).toBeGreaterThan(1.5);
      expect(screwHolds(code, grade, SCREWS.frame).value).toBeLessThan(5);
      expect(screwHolds(code, grade, SCREWS.batten).value).toBeLessThan(1);
    }
    expect(screwHolds('ru', '2', SCREWS.frame).value).toBeCloseTo(1.2 * Math.PI * 0.64, 5);
  });
  it('pass more through thicker sticks', () => {
    expect(boltPasses(50, 50).value).toBeCloseTo(0.66 * 0.7 * 3.3, 5);
    expect(boltPasses(100, 100).value).toBeGreaterThan(boltPasses(50, 50).value);
  });
});
