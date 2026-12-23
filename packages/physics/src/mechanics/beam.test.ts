import { describe, expect, it } from 'vitest';
import { solveBeam } from './beam';

const even = (q: number) => ({ even: q, points: [] });
describe('solveBeam', () => {
  it('matches the textbook for one span', () => {
    const r = solveBeam(4000, [0, 4000], even(2))!;
    expect(r.moment).toBeCloseTo((2 * 4000 ** 2) / 8, -2);
    expect(r.shear).toBeCloseTo(4000, 3);
    expect(r.reactions.map(Math.round)).toEqual([4000, 4000]);
    expect(r.spans).toHaveLength(1);
    expect(r.spans[0]!.bend / ((5 * 2 * 4000 ** 4) / 384)).toBeCloseTo(1, 3);
  });
  it('puts five quarters on the middle support of two spans', () => {
    const r = solveBeam(6000, [0, 3000, 6000], even(1))!;
    expect(r.reactions.map(Math.round)).toEqual([1125, 3750, 1125]);
    expect(r.moment).toBeCloseTo(3000 ** 2 / 8, 0);
    expect(r.spans.map((s) => s.span)).toEqual([3000, 3000]);
    expect(r.spans[0]!.bend / (3000 ** 4 / 185)).toBeCloseTo(1, 2);
  });
  it('takes a load in the middle and one right over a support', () => {
    const r = solveBeam(2000, [0, 2000], { even: 0, points: [{ at: 1000, force: 800 }, { at: 0, force: 100 }] })!; // prettier-ignore
    expect(r.moment).toBeCloseTo((800 * 2000) / 4, 3);
    expect(r.reactions.map(Math.round)).toEqual([500, 400]);
    expect(r.spans[0]!.bend / ((800 * 2000 ** 3) / 48)).toBeCloseTo(1, 3);
  });
  it('bends over a support by an overhang and counts it twice as long', () => {
    const r = solveBeam(3000, [0, 2000], { even: 0, points: [{ at: 3000, force: 500 }] })!;
    expect(r.moment).toBeCloseTo(500 * 1000, 3);
    expect(r.reactions.map(Math.round)).toEqual([-250, 750]);
    expect(r.spans.at(-1)!.span).toBe(2000);
    expect(r.spans.at(-1)!.bend / ((500 * 1000 ** 2 * 3000) / 3)).toBeCloseTo(1, 3);
  });
  it('needs two supports', () => {
    expect(solveBeam(1000, [500], even(1))).toBeNull();
  });
});
