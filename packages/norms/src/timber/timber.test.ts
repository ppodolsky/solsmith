import { PSI } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { combinationsOf, crushing } from '../index';
import { airIn, gradeOf, TIMBER } from './index';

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

  it('Russia, damp: 0.9 outside, 0.85 where the air is humid, 0.75 on the ground (SP 64, T 9 and T А.2)', () => {
    const at = (air: Parameters<typeof airIn>[2], place?: string) => TIMBER.ru.resist(stick(50, 200), '2', 0.1, 'snow', airIn('ru', place, air))!; // prettier-ignore
    expect(at('inside').bending.value).toBeCloseTo(19.5 * 0.66, 6);
    // under a roof and in the open alike
    for (const air of ['sheltered', 'rain'] as const) {
      expect(at(air, 'Москва').bending.value).toBeCloseTo(19.5 * 0.66 * 0.9, 6);
      expect(at(air, 'Санкт-Петербург').shear.value).toBeCloseTo(2.4 * 0.66 * 0.85, 6);
    }
    expect(at('ground', 'Санкт-Петербург').compression(3000, 150).value).toBeCloseTo(at('inside').compression(3000, 150).value * 0.75, 6);
    expect(at('ground').bending).toMatchObject({ how: '19.5 × 0.66 × 0.75', damp: { air: 'ground', is: 0.75, dry: 1 } });
    expect(at('inside').bending.damp).toBeUndefined();
    // 6.10: the modulus too
    expect(TIMBER.ru.sag(stick(50, 200), '2', { dead: 0.3, snow: 1.8 }, 'sheltered')[0]!.e).toBeCloseTo(8100, 6);
    expect(crushing('ru', '2', 'ground').value).toBeCloseTo(4.5 * 0.66 * 0.75, 6);
  });

  it('Eurocode, in the rain: kmod and kdef of service class 3, and nothing else under a roof', () => {
    const at = (lasts: 'snow' | 'wind' | 'stored', air: 'sheltered' | 'rain', dead = 0.1) => TIMBER.eu.resist(stick(60, 200), 'C24', dead, lasts, air)!.bending; // prettier-ignore
    expect(at('snow', 'sheltered').value).toBeCloseTo((24 * 0.8) / 1.3, 6);
    expect(at('snow', 'rain').value).toBeCloseTo((24 * 0.65) / 1.3, 6);
    expect(at('stored', 'rain').value).toBeCloseTo((24 * 0.55) / 1.3, 6);
    expect(at('snow', 'rain', 1).value).toBeCloseTo((24 * 0.5) / 1.3, 6);
    expect(at('wind', 'rain')).toMatchObject({ how: '24 × 0.7 / 1.3', damp: { air: 'rain', is: 0.7, dry: 0.9 } });
    expect(at('wind', 'sheltered').damp).toBeUndefined();
    // 1 kPa that stays creeps to three times its sag, not 1.8
    expect(TIMBER.eu.sag(stick(60, 200), 'C24', { dead: 1, snow: 1 }, 'rain').map((s) => s.load)).toEqual([2, 4]);
    // of people 0.3 stays: 1 + 0.3 × 2
    expect(combinationsOf('eu', 'rain').serving[1]!.live('home')).toBeCloseTo(1.6, 6);
    expect(combinationsOf('eu', 'sheltered').serving[1]!.live('home')).toBeCloseTo(1.24, 6);
    expect(crushing('eu', 'C24', 'rain').value).toBeCloseTo((2.5 * 0.65) / 1.3, 6);
  });

  it('USA, wet service: CM of the NDS Supplement, which weak grades and heavy timbers are spared', () => {
    const ratio = (b: number, h: number, grade: string, of: 'bending' | 'shear') =>
      TIMBER.us.resist(stick(b, h), grade, 0.1, 'snow', 'rain')![of].value / TIMBER.us.resist(stick(b, h), grade, 0.1)![of].value;
    // 2 × 4: 875 × 1.5 = 1312 psi is over 1150; 2 × 8: 875 × 1.2 = 1050 is not
    expect(ratio(38, 89, 'spf', 'bending')).toBeCloseTo(0.85, 6);
    expect(ratio(38, 184, 'spf', 'bending')).toBeCloseTo(1, 6);
    expect(ratio(38, 184, 'spf', 'shear')).toBeCloseTo(0.97, 6);
    expect(ratio(140, 140, 'spf', 'bending')).toBeCloseTo(1, 6);
    // a short post does not buckle: Fc alone, 0.8 of lumber, 0.91 of timbers, all of Southern Pine ones
    const short = (b: number, grade: string) => TIMBER.us.resist(stick(b, b), grade, 0.1, 'snow', 'ground')!.compression(1, b).value / TIMBER.us.resist(stick(b, b), grade, 0.1)!.compression(1, b).value; // prettier-ignore
    expect(short(89, 'spf')).toBeCloseTo(0.8, 3);
    expect(short(140, 'spf')).toBeCloseTo(0.91, 3);
    expect(short(140, 'sp')).toBeCloseTo(1, 3);
    expect(TIMBER.us.e(stick(38, 184), 'spf', 'rain')).toBeCloseTo(1_400_000 * 0.9 * PSI, 3);
    expect(crushing('us', 'spf', 'rain').value / crushing('us', 'spf').value).toBeCloseTo(0.67, 6);
  });

  it('Canada, wet service: KS of thin and of thick sticks', () => {
    const wet = TIMBER.ca.resist(stick(38, 235), 'spf', 0.1, 'snow', 'rain')!;
    expect(wet.bending.value).toBeCloseTo(0.9 * 11.8 * 1.1 * 0.84, 6);
    expect(wet.shear.value).toBeCloseTo(0.9 * 1.5 * 1.1 * 0.96, 6);
    expect(TIMBER.ca.resist(stick(140, 191), 'dfl', 0.1, 'snow', 'rain')!.bending.damp).toBeUndefined();
    expect(TIMBER.ca.e(stick(38, 235), 'spf', 'rain')).toBeCloseTo(9500 * 0.94, 6);
  });

  it('falls back to the usual grade of a code', () => {
    expect(gradeOf('eu', 'C16')).toBe('C16');
    expect(gradeOf('us', 'C16')).toBe('spf');
    expect(gradeOf('ru', undefined)).toBe('2');
  });
});
