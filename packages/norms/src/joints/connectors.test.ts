import { LBF } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { connectorHolds, lettingIn, notchAllows, ratedFor, type Notched } from './index';
import { BSA, H_TIES, LUS, WBR } from '../library';

const ref = { doc: 'bsa', clause: 'p. 128' } as const;

describe('what makers declare for connectors', () => {
  it('goes by the Eurocode in Europe: kmod in the rain and γM for a hanger', () => {
    const { holds } = BSA.hangers.value['46x137']!;
    // 11.8 × 0.65 / 1.3
    expect(connectorHolds('C24', { by: 'characteristic', kN: holds, ref }, 'floor').value).toBeCloseTo(5.9, 6);
  });
  it('is less for an angle with shorter screws than it was tested with', () => {
    const { holds } = WBR.angles.value['65'];
    // the least of 1.00 / 1.23 and 2.25 / 3.50, then wind
    const { value } = connectorHolds('C24', { by: 'characteristic', kN: holds, short: true, ref }, 'wind');
    expect(value).toBeCloseTo((5.4 * (2.25 / 3.5) * 0.9) / 1.3, 6);
  });
  it('is turned from allowable pounds into strength, by the species', () => {
    const { firm, light } = LUS.single.value.LUS28!;
    const hanger = { by: 'allowable', firm, light, ref } as const;
    expect(connectorHolds('spf', hanger, 'floor').value).toBeCloseTo((945 * 1.2 * LBF) / 1000, 6);
    expect(connectorHolds('dfl', hanger, 'floor').value).toBeCloseTo((1100 * 1.2 * LBF) / 1000, 6);
    const tie = connectorHolds('spf', { by: 'allowable', firm: 700, light: H_TIES.h25a.value.light, ref }, 'wind').value;
    // NDS: 3.32 × 0.65 over the 1.6 that is in the table already; never more than 1 / 0.6 of the allowable load
    expect(tie).toBeCloseTo((((615 * 3.32 * 0.65) / 1.6) * LBF) / 1000, 6);
    expect(tie).toBeLessThan((615 * LBF) / 1000 / 0.6);
  });
  it('goes with the code it was made for', () => {
    expect((['ru', 'eu', 'us', 'ca'] as const).map(ratedFor)).toEqual(['characteristic', 'characteristic', 'allowable', 'allowable']);
  });
});

describe('how deep a stick may be cut over its support', () => {
  const seat: Notched = { width: 50, height: 200, long: 60, out: 400, slope: 0, far: 50, bent: null, sheared: null };
  const deep = (code: 'ru' | 'eu' | 'us' | 'ca', more: Partial<Notched> = {}) => notchAllows(code, { ...seat, ...more });

  it('ru: a quarter of its height', () => {
    expect(deep('ru')).toMatchObject({ value: 50, ref: { doc: 'sp64', clause: '9.18' } });
  });
  it('us: 3 1/2 in stay over a support with a short overhang, a quarter goes at an end, a sixth of a short one elsewhere', () => {
    expect(deep('us')!.value).toBe(200 - 89);
    expect(deep('us', { out: 0 })!.value).toBe(50);
    expect(deep('us', { out: 900 })!.value).toBeCloseTo(200 / 6, 6);
    expect(deep('us', { out: 900, long: 70 })!.value).toBe(0);
  });
  it('eu: by (6.60) as well, once the shear is known', () => {
    // α 0.75, x 50 mm: kv = 5 / (√200 (√0.1875 + 0.8 × 0.25 × √(1/0.75 − 0.5625))) = 0.581, of three quarters of the height
    expect(deep('eu', { sheared: 0.43 })!.value).toBe(50);
    const less = deep('eu', { sheared: 0.45 })!;
    expect(less.value).toBeLessThan(50);
    expect(less.ref).toEqual({ doc: 'en1995', clause: '6.5.2' });
    // a level seat that begins gently takes more than a saw cut
    expect(deep('eu', { sheared: 0.6, slope: 5.7 })!.value).toBeGreaterThan(deep('eu', { sheared: 0.6 })!.value);
  });
  it('ca: what the rafter has to spare in bending, and nothing is said before that is known', () => {
    expect(deep('ca', { bent: 0.64 })!.value).toBeCloseTo(40, 6);
    expect(deep('ca')).toBeNull();
  });
  it('leaves 2 1/2 in of a post beside a beam', () => {
    expect(lettingIn(140).value).toBe(76);
  });
});
