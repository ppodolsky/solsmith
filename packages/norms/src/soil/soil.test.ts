import { describe, expect, it } from 'vitest';
import { bladeFactor, frostDepth, heave, screwPile, sidePush, underFooting, type ScrewPile } from './index';
import type { SoilId } from '../types';

const pile: ScrewPile = { blade: 0.3, shaft: 0.108, depth: 2, count: 4, pulled: true };

describe('screw piles', () => {
  it('follows SP 24.13330, 7.2.10 in firm loam', () => {
    // φ 21 / 1.15 = 18.26°, c 23 / 1.5: α1 = 10.36, α2 = 4.63
    const pressure = 10.36 * 15.333 + 4.63 * 10 * 2;
    const alone = screwPile('ru', 'firm', { ...pile, shaft: 1e-6 })!;
    expect(alone.down.value).toBeCloseTo((0.7 * pressure * 0.070686) / 1.4, 1);
    expect(alone.up.value).toBeCloseTo((0.7 * pressure * 0.070686) / 1.75, 1);
    const whole = screwPile('ru', 'firm', pile)!;
    // about 7.6 kPa on average over 1.7 m of the shaft
    expect(whole.down.value - alone.down.value).toBeGreaterThan(1.5);
    expect(whole.down.value - alone.down.value).toBeLessThan(3.5);
    // nothing pulls: pressed only
    expect(screwPile('ru', 'firm', { ...pile, pulled: false })!.down.value / whole.down.value).toBeCloseTo(0.8 / 0.7);
    // more piles are trusted more
    expect(screwPile('ru', 'firm', { ...pile, count: 30 })!.up.value).toBeGreaterThan(whole.up.value);
  });

  it('takes half of the strength of the soil under IBC, less in Canada', () => {
    const us = screwPile('us', 'firm', pile)!;
    expect(us.down.value).toBeCloseTo(0.5 * 450 * 0.070686, 2);
    expect(us.up.value).toBeCloseTo(0.5 * 450 * (0.070686 - 0.009161), 2);
    expect(screwPile('ca', 'firm', pile)!.down.value).toBeCloseTo(0.8 * us.down.value, 5);
  });

  it('has the factors makers print', () => {
    for (const [phi, factor] of [
      [20, 4.463],
      [28, 10.685],
      [34, 21.903],
      [40, 48.762],
    ] as const)
      expect(bladeFactor(phi)).toBeCloseTo(factor, 1);
  });

  it('ranks soils, and grows with depth in all but clay', () => {
    for (const code of ['ru', 'us', 'ca', 'eu'] as const) {
      const at = (soil: SoilId, depth = 2) => screwPile(code, soil, { ...pile, depth })?.down.value;
      expect(at('gravel')!).toBeGreaterThan(at('sand')!);
      expect(at('firm')!).toBeGreaterThan(at('soft')!);
      expect(at('sand', 4)!).toBeGreaterThan(1.5 * at('sand')!);
      expect(at('bad')).toBeUndefined();
    }
    expect(screwPile('ru', 'firm', { ...pile, depth: 12 })).toBeNull();
  });
});

describe('footings', () => {
  it('has a value for every soil but peat', () => {
    expect(underFooting('us', 'sand')!.kPa).toBeCloseTo(95.8, 1);
    expect(underFooting('ca', 'soft')!.kPa).toBe(40);
    // no value of its own: the Russian one
    for (const [code, soil] of [
      ['eu', 'firm'],
      ['us', 'soft'],
    ] as const)
      expect(underFooting(code, soil)!.ref.doc).toBe('sp22');
    expect(underFooting('us', 'bad')).toBeNull();
  });
});

describe('frost', () => {
  it('goes as deep as SP 22 says', () => {
    // Moscow: 7.8 + 6.9 + 1.3 + 0.8 + 5.2 = 22
    expect(frostDepth('Москва', 'firm')).toBeCloseTo(1.1 * 0.23 * Math.sqrt(22), 5);
    expect(frostDepth('Москва', 'sand')!).toBeGreaterThan(frostDepth('Москва', 'firm')!);
    expect(frostDepth('Якутск', 'firm')).toBeNull();
    expect(frostDepth(undefined, 'firm')).toBeNull();
  });
  it('lifts a pile by its shaft, but not in gravel', () => {
    expect(heave('firm', 0.108, 1.2).value).toBeCloseTo(90 * 0.72 * Math.PI * 0.108 * 1.2, 5);
    expect(heave('gravel', 0.108, 1.2).value).toBe(0);
    // the frozen part of the soil does not hold it
    const grip = (frozen: number) => screwPile('ru', 'firm', { ...pile, frozen })!.grip.value;
    expect(grip(1.2)).toBeLessThan(grip(0));
  });
});

describe('a pile pushed from the side', () => {
  it('bends at the moment its shaft bears', () => {
    // clay: M = H (e + 1.5 d + H / (18 cu d))
    const H = sidePush('firm', 0.1, 0.2, 5);
    expect(H * (0.2 + 0.15 + H / (18 * 50 * 0.1))).toBeCloseTo(5, 4);
    expect(sidePush('sand', 0.1, 0.5, 5)).toBeLessThan(sidePush('sand', 0.1, 0, 5));
    expect(sidePush('soft', 0.1, 0.2, 5)).toBeLessThan(H);
  });
});
