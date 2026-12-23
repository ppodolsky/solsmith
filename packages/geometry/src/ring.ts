/** Outlines in a plane, as lists of points; anticlockwise ones have a positive area. */

/** A point of an outline. */
export type Flat = readonly [number, number];

export const signedArea = (ring: readonly Flat[]): number =>
  ring.reduce((s, [x, y], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    return s + (x * y2 - x2 * y) / 2;
  }, 0);

export const rect = (a0: number, a1: number, b0: number, b1: number): Flat[] => [
  [a0, b0],
  [a1, b0],
  [a1, b1],
  [a0, b1],
];

export const CIRCLE_STEPS = 24;
export const circle = (r: number, [cx, cy]: Flat = [0, 0], steps = CIRCLE_STEPS): Flat[] =>
  Array.from({ length: steps }, (_, i) => {
    const a = ((i + 0.5) * 2 * Math.PI) / steps;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
