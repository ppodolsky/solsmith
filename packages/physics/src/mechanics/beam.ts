/** A straight beam on stiff supports: bending, shear, reactions and sag. Millimetres and newtons. */
export interface BeamLoad {
  /** Even load, N/mm (the same as kN/m), over its whole length. */
  readonly even: number;
  readonly points: readonly { readonly at: number; readonly force: number }[];
}

export interface BeamResult {
  /** Largest of each, whatever the sign: N·mm and N. */
  readonly moment: number;
  readonly shear: number;
  /** At each support, up is positive, N. */
  readonly reactions: readonly number[];
  /**
   * Between supports, and past the end ones. `bend` × 1/EI is the largest sag, N·mm³. For sag an
   * overhang counts with twice its length: that is its `span`.
   */
  readonly spans: readonly { readonly length: number; readonly span: number; readonly bend: number }[];
}

const PARTS = 24;
const SAME = 1; // mm

/** Under an even load of 1 N/mm, by length and supports: rafters and battens are many and alike. */
const evenly = new Map<string, BeamResult>();
const KEPT = 2000;

/**
 * Solves it by the stiffness method with EI = 1. Needs two supports or more, ascending and inside
 * the beam; null when there are fewer.
 */
export function solveBeam(length: number, supports: readonly number[], load: BeamLoad): BeamResult | null {
  if (supports.length < 2 || !(length > 0)) return null;
  if (load.points.length) return solve(length, supports, load);
  const key = [length, ...supports].map((v) => Math.round(v * 1000)).join();
  const known = evenly.get(key);
  const one = known ?? solve(length, supports, { even: 1, points: [] });
  if (!known) {
    if (evenly.size >= KEPT) evenly.clear();
    evenly.set(key, one);
  }
  // everything is in proportion to the load
  const size = Math.abs(load.even);
  return {
    moment: one.moment * size,
    shear: one.shear * size,
    reactions: one.reactions.map((r) => r * load.even),
    spans: one.spans.map((s) => ({ ...s, bend: s.bend * size })),
  };
}

/** Stiffness of a piece `l` long. */
function element(l: number): readonly (readonly number[])[] {
  const [a, b, c, d] = [12 / l ** 3, 6 / l ** 2, 4 / l, 2 / l];
  return [
    [a, b, -a, b],
    [b, c, -b, d],
    [-a, -b, a, -b],
    [b, d, -b, c],
  ];
}
/** What an even load puts on the four unknowns of a piece. */
const spread = (l: number, even: number) => [(even * l) / 2, (even * l ** 2) / 12, (even * l) / 2, (-even * l ** 2) / 12];

function solve(length: number, supports: readonly number[], load: BeamLoad): BeamResult {
  const stops = [0, length, ...supports, ...load.points.map((p) => p.at)].sort((a, b) => a - b);
  const xs: number[] = [];
  for (const x of stops) {
    const last = xs.at(-1);
    if (last === undefined) xs.push(x);
    else if (x - last > SAME) {
      const n = Math.max(1, Math.ceil(((x - last) / length) * PARTS));
      for (let i = 1; i <= n; i++) xs.push(last + ((x - last) * i) / n);
    }
  }
  const near = (x: number) => xs.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(xs[best]! - x) ? i : best), 0);

  // two unknowns a node, sag and turn; the matrix is a band of four, kept as its upper half, row after row
  const size = xs.length * 2;
  const k = new Float64Array(size * 4);
  const f = new Float64Array(size);
  for (let e = 0; e + 1 < xs.length; e++) {
    const l = xs[e + 1]! - xs[e]!;
    const q = spread(l, load.even);
    const m = element(l);
    for (let i = 0; i < 4; i++) {
      f[2 * e + i]! += q[i]!;
      for (let j = i; j < 4; j++) k[(2 * e + i) * 4 + j - i]! += m[i]![j]!;
    }
  }
  for (const p of load.points) f[2 * near(p.at)]! += p.force;

  const held = supports.map(near);
  const fixed = new Set(held.map((i) => 2 * i));
  for (const i of fixed) {
    for (let d = 1; d < 4; d++) {
      k[i * 4 + d] = 0;
      if (i >= d) k[(i - d) * 4 + d] = 0;
    }
    k[i * 4] = 1;
    f[i] = 0;
  }
  for (let i = 0; i < size; i++)
    for (let d = 1; d < 4 && i + d < size; d++) {
      const factor = k[i * 4 + d]! / k[i * 4]!;
      if (!factor) continue;
      for (let j = d; j < 4; j++) k[(i + d) * 4 + j - d]! -= factor * k[i * 4 + j]!;
      f[i + d]! -= factor * f[i]!;
    }
  const u = new Float64Array(size);
  for (let i = size - 1; i >= 0; i--) {
    let v = f[i]!;
    for (let d = 1; d < 4 && i + d < size; d++) v -= k[i * 4 + d]! * u[i + d]!;
    u[i] = v / k[i * 4]!;
  }

  let [moment, shear] = [0, 0];
  const ends = new Array<number>(xs.length).fill(0);
  for (let e = 0; e + 1 < xs.length; e++) {
    const l = xs[e + 1]! - xs[e]!;
    const m = element(l);
    const q = spread(l, load.even);
    const [v0, m0, v1, m1] = m.map((row, i) => row.reduce((s, c, j) => s + c * u[2 * e + j]!, 0) - q[i]!) as [
      number,
      number,
      number,
      number,
    ];
    ends[e]! += v0;
    ends[e + 1]! += v1;
    moment = Math.max(moment, Math.abs(m0), Math.abs(m1));
    shear = Math.max(shear, Math.abs(v0), Math.abs(v1));
  }
  const reactions = held.map((i) => load.points.reduce((s, p) => s + (near(p.at) === i ? p.force : 0), 0) - ends[i]!);

  const bounds = [0, ...supports, length];
  const spans = bounds.slice(1).flatMap((to, i) => {
    const from = bounds[i]!;
    if (to - from < 10 * SAME) return [];
    const bend = Math.max(0, ...xs.map((x, j) => (x >= from - SAME && x <= to + SAME ? Math.abs(u[2 * j]!) : 0)));
    return [{ length: to - from, span: (to - from) * (i === 0 || i === bounds.length - 2 ? 2 : 1), bend }];
  });
  return { moment, shear, reactions, spans };
}
