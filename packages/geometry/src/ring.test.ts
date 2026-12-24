import { describe, expect, it } from 'vitest';
import { clipped, hull, signedArea, type Flat } from './index';

describe('outlines', () => {
  it('a string round points goes anticlockwise and leaves out what is inside or on an edge', () => {
    const ring = hull([[0, 0], [4, 0], [2, 0], [4, 3], [1, 1], [0, 3]]); // prettier-ignore
    expect(ring).toHaveLength(4);
    expect(signedArea(ring)).toBeCloseTo(12);
    expect(hull([[0, 0], [1, 1]])).toHaveLength(2); // prettier-ignore
  });

  it('is cut by a line', () => {
    const square: Flat[] = [[0, 0], [4, 0], [4, 4], [0, 4]]; // prettier-ignore
    const left = clipped(square, (p) => 1 - p[0]);
    expect(signedArea(left)).toBeCloseTo(4);
    // a corner, along x + y = 2
    expect(signedArea(clipped(square, (p) => 2 - p[0] - p[1]))).toBeCloseTo(2);
    expect(clipped(square, (p) => p[0] - 5)).toEqual([]);
    expect(clipped(square, (p) => p[0])).toEqual(square);
  });
});
