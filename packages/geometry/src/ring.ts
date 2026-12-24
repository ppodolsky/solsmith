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

/** The outline that a string round some points makes, anticlockwise. */
export function hull(points: readonly Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Flat, a: Flat, b: Flat) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: readonly Flat[]) => {
    const out: Flat[] = [];
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, p) <= 1e-6) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half(sorted.reverse())];
}

/** The part of an outline without hollows on one side of a line: where `side` of a point is not below 0. */
export function clipped(ring: readonly Flat[], side: (p: Flat) => number): Flat[] {
  return ring.flatMap((a, i): Flat[] => {
    const b = ring[(i + 1) % ring.length]!;
    const [p, q] = [side(a), side(b)];
    const cut: Flat[] = p * q < 0 ? [[a[0] + ((b[0] - a[0]) * p) / (p - q), a[1] + ((b[1] - a[1]) * p) / (p - q)]] : [];
    return p >= 0 ? [a, ...cut] : cut;
  });
}
