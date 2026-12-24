import type { SoilId } from '@buildkit/physics';
import { describe, expect, it } from 'vitest';
import { heave, screwPile, underFooting, type ScrewPile } from './index';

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
  it('lifts a pile by its shaft, but not in gravel', () => {
    expect(heave('firm', 0.108, 1.2).value).toBeCloseTo(90 * 0.72 * Math.PI * 0.108 * 1.2, 5);
    expect(heave('gravel', 0.108, 1.2).value).toBe(0);
    // the frozen part of the soil does not hold it
    const grip = (frozen: number) => screwPile('ru', 'firm', { ...pile, frozen })!.grip.value;
    expect(grip(1.2)).toBeLessThan(grip(0));
  });

  it('lifts less on dry ground and more in a hollow; soft clay is always wet', () => {
    const at = (soil: 'sand' | 'sandyLoam' | 'firm' | 'soft', water: 'dry' | 'usual' | 'wet') => heave(soil, 0.108, 1.5, water).value;
    expect(at('firm', 'dry') / at('firm', 'usual')).toBeCloseTo(70 / 90, 5);
    for (const soil of ['sand', 'firm'] as const) expect(at(soil, 'wet') / at(soil, 'usual')).toBeCloseTo(110 / 90, 5);
    // SP 22, table 5.3: sand far above the water does not mind
    expect(at('sand', 'dry')).toBe(0);
    expect(at('sandyLoam', 'dry')).toBeLessThan(at('sandyLoam', 'usual'));
    expect(at('soft', 'dry')).toBe(at('soft', 'wet'));
  });

  it('is held by the shaft below it as SP 24, Ж.2 has it: all of its grip, and that of a pulled blade', () => {
    const p = { ...pile, depth: 4, frozen: 1.2 };
    // as in nature, φ 21°, c 23, and not under water: α1 = 13.55, α2 = 6.25
    const pressure = 13.55 * 23 + 6.25 * 17 * 4;
    const blade = 0.7 * pressure * (0.070686 - 0.009161);
    // table 7.3 for I_L 0.5: 12 kPa at 1 m, 17 at 2, 20 at 3, 22 at 4; 2.5 m of the shaft from 1.2 m down
    const shaft = Math.PI * 0.108 * 2.5 * 18;
    expect(screwPile('ru', 'firm', p)!.grip.value).toBeGreaterThan((0.95 * (blade + shaft)) / 1.1);
    expect(screwPile('ru', 'firm', p)!.grip.value).toBeLessThan((1.05 * (blade + shaft)) / 1.1);
  });

  it('leaves the usual pile of 2.5 m near Moscow where it is in loam, on the level or higher, but not in a hollow', () => {
    const holds = (water: 'dry' | 'usual' | 'wet', depth = 2.3) => {
      const p = { ...pile, depth, frozen: 1.19, water };
      return heave('firm', p.shaft, p.frozen, water).value / (screwPile('ru', 'firm', p)!.grip.value + 1);
    };
    expect(holds('dry')).toBeLessThan(0.7);
    expect(holds('usual')).toBeLessThan(1);
    expect(holds('wet')).toBeGreaterThan(1.2);
    expect(holds('wet', 3.8)).toBeLessThan(1);
    // nor with its blade just under the frost
    expect(holds('dry', 1.3)).toBeGreaterThan(1);
  });

  it('agrees with what was measured: a pile with no load, 5 ft deep in stiff clay that froze to 3 ft, stayed', () => {
    const p = { ...pile, blade: 0.254, shaft: 0.073, depth: 1.45, frozen: 0.91 };
    expect(heave('firm', p.shaft, p.frozen).value).toBeLessThan(screwPile('ru', 'firm', p)!.grip.value);
  });

  it('agrees with what was measured in wet ground: the pull on a bare pipe, and what firm clay under water holds', () => {
    // NIIOSP, 1976 to 1980: 125 to 187 kPa on a pipe of 100 mm in wet silty loam
    const lifts = heave('firm', 0.1, 1.2, 'wet').value / (Math.PI * 0.1 * 1.2);
    expect(lifts).toBeGreaterThan(65);
    expect(lifts).toBeLessThan(125);
    // Sakr 2011, pile T1: a blade of 304 mm on 89 mm, 5.2 m deep, water at 0.6 to 1.4 m, came out at 70 kN
    const grip = screwPile('ru', 'firm', { ...pile, blade: 0.304, shaft: 0.089, depth: 5.2, frozen: 0, water: 'wet' })!.grip.value;
    expect(grip).toBeGreaterThan(0.5 * 70);
    expect(grip).toBeLessThan(0.8 * 70);
  });

  it('is held better by a longer pile under every code, in clay too', () => {
    for (const code of ['ru', 'us', 'ca', 'eu'] as const)
      for (const soil of ['sand', 'firm', 'soft'] as const) {
        const grip = (depth: number) => screwPile(code, soil, { ...pile, depth, frozen: 1.2 })!.grip.value;
        expect(grip(4)).toBeGreaterThan(grip(2.5));
      }
  });
});
