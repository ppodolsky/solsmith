import { describe, expect, it } from 'vitest';
import { edgesOf, fieldsOf, isSquare, rectOf, fieldsAround, overlap, SIDES, type Rect } from './region';

const HOUSE: Rect = { x0: 0, y0: 0, x1: 6000, y1: 4000 };
const EVERY = Array.from({ length: 15 }, (_, k) => SIDES.filter((_s, i) => (k + 1) & (1 << i)));
const area = (r: Rect) => (r.x1 - r.x0) * (r.y1 - r.y0);

describe('the surface round something', () => {
  it.each(EVERY.map((sides) => [sides.join(' '), sides] as const))(
    '%s: one part for each side, none over another or the thing',
    (_, sides) => {
      const fields = fieldsAround(HOUSE, sides, { wide: 2000, gap: 25, joint: 5 });
      expect(fields).toHaveLength(sides.length);
      fields.forEach((f, i) => {
        expect(overlap(f.rect, HOUSE)).toBe(false);
        for (const o of fields.slice(i + 1)) expect(overlap(f.rect, o.rect)).toBe(false);
      });
      // corners where two sides meet are of the deck as well
      const has = (s: (typeof SIDES)[number]) => sides.includes(s);
      const corners = [has('front') && has('right'), has('right') && has('back'), has('back') && has('left'), has('left') && has('front')];
      const whole = fields.reduce((s, f) => s + area(f.rect), 0) / 1e6;
      const strips = (has('front') ? 12 : 0) + (has('back') ? 12 : 0) + (has('left') ? 8 : 0) + (has('right') ? 8 : 0);
      expect(whole).toBeCloseTo(strips + 4 * corners.filter(Boolean).length, 0);
    },
  );

  it('has one line of edge round all of it, inside and out', () => {
    const rects = fieldsAround(HOUSE, SIDES, { wide: 2000, gap: 25, joint: 5 }).map((f) => f.rect);
    const edges = edgesOf(rects, []);
    expect(edges).toHaveLength(8);
    expect(edges.filter((e) => e.ends.every((c) => c === 'out'))).toHaveLength(4);
    // beside the wall nobody falls down
    expect(edgesOf(rects, [{ x0: -100, y0: -100, x1: 6100, y1: 4100 }])).toHaveLength(4);
  });
});

describe('an outline with square corners', () => {
  const L = [[0, 0], [6000, 0], [6000, 2500], [2500, 2500], [2500, 6000], [0, 6000]] as const; // prettier-ignore
  const U = [[0, 0], [8000, 0], [8000, 5000], [6000, 5000], [6000, 2000], [2000, 2000], [2000, 5000], [0, 5000]] as const; // prettier-ignore
  it('is as few rectangles as it takes, next to each other', () => {
    expect(fieldsOf(L, 5)).toHaveLength(2);
    expect(fieldsOf(U, 5)).toHaveLength(3);
    for (const [ring, sum] of [
      [L, 23.75],
      [U, 28],
    ] as const) {
      const all = fieldsOf(ring, 5).map((f) => f.rect);
      expect(all.reduce((s, r) => s + area(r), 0) / 1e6).toBeCloseTo(sum, 0); // prettier-ignore
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
      expect(rectOf(all.flatMap((r) => [[r.x0, r.y0], [r.x1, r.y1]] as const))).toEqual(rectOf(ring)); // prettier-ignore
    }
  });
  it('is one of those only with square corners', () => {
    expect(isSquare(L)).toBe(true);
    expect(isSquare([[0, 0], [4000, 0], [4000, 3000]])).toBe(false); // prettier-ignore
    expect(isSquare([[0, 0], [4000, 0], [4000, 3000], [100, 3000]])).toBe(false); // prettier-ignore
  });
});

it('something too small for parts of their own at its sides stands in one surface', () => {
  const [one, ...more] = fieldsAround({ x0: 0, y0: 0, x1: 200, y1: 200 }, SIDES, { wide: 2000, gap: 25, joint: 5, least: 600 });
  expect(more).toEqual([]);
  expect(one!.rect).toEqual({ x0: -2025, y0: -2025, x1: 2225, y1: 2225 });
  expect(fieldsAround(HOUSE, SIDES, { wide: 2000, gap: 25, joint: 5, least: 600 })).toHaveLength(4);
});
