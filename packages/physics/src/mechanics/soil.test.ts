import { DEGREE_F } from '@buildkit/geometry/units';
import { describe, expect, it } from 'vitest';
import { bladeBends, bladeFactor, freezesTo, sidePush, underBlade } from './index';

describe('under a blade', () => {
  it('has the factors makers print', () => {
    for (const [phi, factor] of [
      [20, 4.463],
      [28, 10.685],
      [34, 21.903],
      [40, 48.762],
    ] as const)
      expect(bladeFactor(phi)).toBeCloseTo(factor, 1);
  });

  it('sand bears more the deeper it is, clay the same everywhere', () => {
    expect(underBlade('sand', 4).kPa).toBeCloseTo(2 * underBlade('sand', 2).kPa);
    expect(underBlade('firm', 4).kPa).toBe(450);
    expect(underBlade('gravel', 2).factors).toHaveLength(3);
  });

  it('steel bends by the square of its thickness', () => {
    expect(bladeBends(235, 8, 0.3, 0.108) / bladeBends(235, 4, 0.3, 0.108)).toBeCloseTo(4);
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

describe('the ground', () => {
  it('freezes deeper in a colder winter, and somewhere for good', () => {
    expect(freezesTo(200 * DEGREE_F)).toBeCloseTo(0.508);
    expect(freezesTo(0)).toBe(0);
    expect(freezesTo(2000)!).toBeGreaterThan(freezesTo(1000)!);
    expect(freezesTo(6000)).toBeNull();
  });
});
