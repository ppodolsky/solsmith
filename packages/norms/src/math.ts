import type { OwnWeight } from './types';

export const RAD = Math.PI / 180;
export const PSF = 0.04788026; // kPa
export const PSI = 0.00689476; // MPa
export const FT = 0.3048; // m
export const IN = 25.4; // mm
export const LBF = 4.44822; // N

/** Between the points of a table, held at its ends. `rows` ascend. */
export function interpolate(rows: readonly (readonly [number, number])[], x: number): number {
  const i = rows.findIndex(([at]) => at >= x);
  if (i === 0) return rows[0]![1];
  if (i < 0) return rows.at(-1)![1];
  const [a, b] = [rows[i - 1]!, rows[i]!];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}

/** Every column of a table at `x`; the first column is where the rows stand. */
export const rowAt = (rows: readonly (readonly number[])[], x: number): number[] =>
  rows[0]!.slice(1).map((_, c) =>
    interpolate(
      rows.map((r) => [r[0]!, r[c + 1]!] as const),
      x,
    ),
  );

/** A number as formulas show it: 1.5, 0.38, 12. */
export const n = (v: number, digits = 2): string => String(Number(v.toFixed(digits))).replace('-', '−');

export const total = (w: OwnWeight): number => w.steel + w.wood + w.other;
/** Own weight per m² of plan. */
export const onPlan = (w: OwnWeight, slope: number): number => total(w) / Math.cos(slope * RAD);

/** The row of posts at the windward edge against an even share, for pressure falling evenly from `edge` to `far`. */
export const unevenLine = (edge: number, far: number): number => (2 * (2 * edge + far)) / (3 * (edge + far));

export const maxBy = <T>(items: readonly T[], of: (t: T) => number): T => items.reduce((a, b) => (of(b) > of(a) ? b : a));
