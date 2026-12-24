import type { Flat } from '@buildkit/geometry';
import { RAD } from '@buildkit/geometry/vec3';
import { endsAt } from './blank';
import type { PieceKind, SawnOut, SawnWay } from './kinds';

/** The numbers somebody needs to mark one piece, each from where a tape can be hooked or a square laid. */

export type Edge = 'near' | 'far';
/** A straight side to saw, between two corners. */
export interface Side {
  readonly length: number;
  /** To the edge of the stick, 0–90°. */
  readonly angle: number;
  readonly way: SawnWay | null;
}
export interface CutoutFacts {
  readonly cutout: SawnOut;
  /** The edge it is open to; null for a hole, which is measured from the near one. */
  readonly edge: Edge | null;
  /** Along that edge from its own corner at the start of the piece, mm. */
  readonly from: number;
  readonly to: number;
  /** Square into the stick from that edge. */
  readonly deep: number;
  /** The corners inside the wood, measured the same way. */
  readonly corners: readonly { readonly along: number; readonly deep: number }[];
  readonly sides: readonly Side[];
  /** Four corners square to the edge: from, to and depth say it all. */
  readonly isSquare: boolean;
}
export interface PieceFacts {
  /** From tip to tip, and along each edge of the larger face. */
  readonly length: number;
  readonly near: number;
  readonly far: number;
  readonly cutouts: readonly CutoutFacts[];
}

const EPS = 1e-6;

export function pieceFacts({ blank, material: { height, width }, cutouts }: Pick<PieceKind, 'blank' | 'material' | 'cutouts'>): PieceFacts {
  const [near, far] = [endsAt(blank, height, -height / 2), endsAt(blank, height, height / 2)];
  return {
    length: blank.length,
    near: Math.max(0, near[1] - near[0]),
    far: Math.max(0, far[1] - far[0]),
    cutouts: cutouts.map((cutout): CutoutFacts => {
      const isWide = cutout.face === 'wide';
      const h = (isWide ? height : width) / 2;
      const on = (y: number) => cutout.outline.some((p) => Math.abs(p[1] - y) < EPS);
      const edge = on(-h) ? 'near' : on(h) ? 'far' : null;
      const isFar = edge === 'far';
      const zero = isWide ? (isFar ? far : near)[0] : 0;
      const measured = ([x, y]: Flat) => ({ along: x - zero, deep: isFar ? h - y : y + h });
      const all = cutout.outline.map(measured);
      const along = all.map((p) => p.along);
      const ends = isWide ? [near, far] : [[0, blank.length] as const];
      const isRim = (p: Flat, q: Flat) => {
        const isAt = (line: (r: Flat) => number) => Math.abs(line(p)) < EPS && Math.abs(line(q)) < EPS;
        if (isAt((r) => r[1] + h) || isAt((r) => r[1] - h)) return true;
        const [a, b] = [ends[0]!, ends.at(-1)!];
        return ([0, 1] as const).some((k) => isAt((r) => r[0] - a[k] - ((b[k] - a[k]) * (r[1] + h)) / (2 * h)));
      };
      const sides = cutout.outline.flatMap((p, i): Side[] => {
        const q = cutout.outline[(i + 1) % cutout.outline.length]!;
        if (isRim(p, q)) return [];
        const [dx, dy] = [Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])];
        return [{ length: Math.hypot(dx, dy), angle: Math.round((Math.atan2(dy, dx) / RAD) * 10) / 10, way: cutout.ways[i]! }];
      });
      return {
        cutout,
        edge,
        from: Math.min(...along),
        to: Math.max(...along),
        deep: Math.max(...all.map((p) => p.deep)),
        corners: all.filter((p) => p.deep > EPS),
        sides,
        isSquare: cutout.outline.length === 4 && sides.every((s) => s.angle === 0 || s.angle === 90),
      };
    }),
  };
}

/** Places along a drawing whose long plain stretches are left out. */
export interface Folded {
  at: (x: number) => number;
  readonly width: number;
  /** Where something is left out. */
  readonly breaks: readonly number[];
}
/** Ends and cutouts keep their true shape, and what is between them is drawn short: a rafter is thirty times as long as it is high. */
export function folded(kind: Pick<PieceKind, 'blank' | 'material' | 'cutouts'>): Folded {
  const { height } = kind.material;
  const h = height / 2;
  const [near, far] = [endsAt(kind.blank, height, -h), endsAt(kind.blank, height, h)];
  const spots = [
    [Math.min(near[0], far[0]), Math.max(near[0], far[0])] as const,
    ...kind.cutouts.map(({ outline }) => [Math.min(...outline.map((p) => p[0])), Math.max(...outline.map((p) => p[0]))] as const),
    [Math.min(near[1], far[1]), Math.max(near[1], far[1])] as const,
  ]
    .map(([a, b]) => [a - ROUND * height, b + ROUND * height] as const)
    .sort((a, b) => a[0] - b[0]);
  const gaps: { readonly from: number; readonly to: number }[] = [];
  let reach = spots[0]![1];
  for (const [a, b] of spots.slice(1)) {
    if (a - reach > 2 * LEFT * height) gaps.push({ from: reach, to: a });
    reach = Math.max(reach, b);
  }
  const at = (x: number) =>
    gaps.reduce((s, { from, to }) => {
      const over = Math.min(Math.max(0, x - from), to - from);
      return s - over + (over / (to - from)) * LEFT * height;
    }, x);
  return { at, width: at(kind.blank.length), breaks: gaps.map(({ from, to }) => (at(from) + at(to)) / 2) };
}
const ROUND = 0.4; // of its height, what is shown on both sides of a spot
const LEFT = 0.7; // and what is left of a plain stretch
