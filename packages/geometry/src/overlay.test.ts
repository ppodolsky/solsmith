import { describe, expect, it } from 'vitest';
import { common, commonArea, overlay, stripArea, without } from './overlay';
import { rect, signedArea, type Flat } from './ring';

const area = (rings: readonly (readonly Flat[])[]) => rings.reduce((s, r) => s + signedArea(r), 0);
const corners = (ring: readonly Flat[]) => ring.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort();

describe('areas laid over each other', () => {
  const board = rect(0, 1000, 0, 100);

  it('takes a corner, a piece of an edge and a hole out of a board', () => {
    expect(without(board, [rect(-50, 200, 60, 150)]).map(corners)).toEqual([corners([[0, 0], [1000, 0], [1000, 100], [200, 100], [200, 60], [0, 60]])]); // prettier-ignore
    const [edge] = without(board, [rect(400, 500, -1, 30)]);
    expect(corners(edge!)).toEqual(corners([[0, 0], [400, 0], [400, 30], [500, 30], [500, 0], [1000, 0], [1000, 100], [0, 100]])); // prettier-ignore
    const holed = without(board, [rect(400, 500, 20, 50)]);
    expect(holed).toHaveLength(2);
    expect(holed.map((r) => Math.sign(signedArea(r))).sort()).toEqual([-1, 1]);
    expect(area(holed)).toBeCloseTo(97_000, 6);
  });

  it('counts what is taken away twice once, and keeps pieces apart', () => {
    expect(area(without(board, [rect(100, 300, 0, 50), rect(200, 400, 0, 50)]))).toBeCloseTo(85_000, 6);
    const halves = without(board, [rect(400, 600, -10, 110)]);
    expect(halves.map((r) => Math.round(signedArea(r)))).toEqual([40_000, 40_000]);
    expect(without(board, [rect(-1, 1001, -1, 101)])).toEqual([]);
  });

  it('takes a triangle: a seat 100 long and 50 deep is 2500', () => {
    const seat: Flat[] = [[300, 0], [400, 0], [350, 50]]; // prettier-ignore
    const [left] = without(board, [seat]);
    expect(signedArea(left!)).toBeCloseTo(97_500, 6);
    expect(left).toHaveLength(7);
  });

  it('two pieces that touch in a corner stay two outlines', () => {
    const both = without(board, [rect(-1, 500, 50, 101), rect(500, 1001, -1, 50)]);
    expect(both).toHaveLength(2);
    expect(area(both)).toBeCloseTo(50_000, 6);
  });

  it('knows what is shared: two squares askew', () => {
    const askew: Flat[] = [[50, 0], [100, 50], [50, 100], [0, 50]]; // prettier-ignore
    expect(commonArea([rect(0, 100, 0, 100)], [askew])).toBeCloseTo(5000, 6);
    expect(commonArea([rect(0, 50, 0, 100)], [rect(50, 90, 0, 100)])).toBe(0);
    expect(area(common(rect(0, 60, 0, 60), rect(20, 90, 20, 90)))).toBeCloseTo(1600, 6);
  });

  it('adds up for any triangles: what is left and what is shared is the whole', () => {
    let seed = 7;
    const next = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
    for (let n = 0; n < 300; n++) {
      const some = (): Flat[] => Array.from({ length: 3 }, () => [Math.round(next() * 1200 - 100), Math.round(next() * 140 - 20)]);
      const [a, b] = [some(), some()];
      const left = without(board, [a, b]);
      const taken = stripArea(overlay([board], [a, b], (p, q) => p && q));
      expect(area(left) + taken, JSON.stringify([a, b])).toBeCloseTo(100_000, 2);
    }
  });
});
