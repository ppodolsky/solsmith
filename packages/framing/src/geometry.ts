import earcut from 'earcut';
import { sectionArea, type Material, type StickMaterial } from './materials';
import type { Box, Item, Member, Panel } from './model';
import { add, cross, dist, dot, RAD, rotateAbout, scale, sub, unit, vec, ZERO, type Vec3 } from './vec3';

/** Orthonormal axes of a member: `dir` along it, `up` along the larger side, `side` along the smaller. */
export interface Frame {
  readonly dir: Vec3;
  readonly up: Vec3;
  readonly side: Vec3;
}

const VERTICAL = 0.9999;

/**
 * Axes of a stick. At roll 0 `up` is the vertical as seen square to the stick, so a joist or a
 * rafter stands on edge; for an upright stick, where that is undefined, `up` is +Y.
 */
export function memberFrame(m: Pick<Member, 'start' | 'end' | 'roll'>): Frame {
  const dir = unit(sub(m.end, m.start)) ?? vec(1, 0, 0);
  const ref = Math.abs(dir.z) > VERTICAL ? vec(0, 1, 0) : vec(0, 0, 1);
  const base = unit(sub(ref, scale(dir, dot(ref, dir))))!;
  const up = rotateAbout(base, dir, m.roll);
  return { dir, up, side: cross(up, dir) };
}

/** The roll that points a member's larger side along `want` (as far as its direction allows). */
export function rollFor(dir: Vec3, want: Vec3): number {
  const d = unit(dir);
  if (!d) return 0;
  const w = unit(sub(want, scale(d, dot(want, d))));
  if (!w) return 0;
  const f = memberFrame({ start: ZERO, end: d, roll: 0 });
  return Math.atan2(dot(cross(f.up, w), d), dot(f.up, w)) / RAD;
}

export const memberLength = (m: Pick<Member, 'start' | 'end'>): number => dist(m.start, m.end);

/** Length of the blank to cut a member from: its long edge, tip to tip, when the ends are cut at an angle. */
export function cutLength(m: Member, mat: StickMaterial): number {
  const reach = (cut: number) => (mat.height / 2) * Math.abs(Math.tan(cut * RAD));
  return memberLength(m) + reach(m.cutStart) + reach(m.cutEnd);
}

/** Volume in place, mm³. Angled ends cancel out: both faces turn about the centre line. */
export const memberVolume = (m: Member, mat: StickMaterial): number => memberLength(m) * sectionArea(mat);

/** Normal of a ring scaled by its area (Newell); anticlockwise from outside points outwards. */
export function areaVector(ring: readonly Vec3[]): Vec3 {
  let n = ZERO;
  ring.forEach((p, i) => (n = add(n, cross(p, ring[(i + 1) % ring.length]!))));
  return scale(n, 0.5);
}

export const ringArea = (ring: readonly Vec3[]): number => {
  const n = areaVector(ring);
  return Math.hypot(n.x, n.y, n.z);
};

/** Net area of a panel, mm². */
export const panelArea = (p: Pick<Panel, 'points' | 'holes'>): number =>
  Math.max(0, ringArea(p.points) - p.holes.reduce((s, h) => s + ringArea(h), 0));

/** Axes in the plane of a panel: `u` as level as possible, `v` up the slope. */
export function panelFrame(p: Pick<Panel, 'points'>): Frame {
  const n = unit(areaVector(p.points)) ?? vec(0, 0, 1);
  const level = unit(cross(vec(0, 0, 1), n));
  const u = level ?? vec(1, 0, 0);
  return { dir: u, up: cross(n, u), side: n };
}

/** Size of a panel along the level direction and up the slope, mm. */
export function panelExtent(p: Pick<Panel, 'points'>): { across: number; along: number } {
  const f = panelFrame(p);
  const span = (axis: Vec3) => {
    const v = p.points.map((q) => dot(q, axis));
    return Math.max(...v) - Math.min(...v);
  };
  return { across: span(f.dir), along: span(f.up) };
}

/** Triangles of a closed solid; indices run anticlockwise seen from outside. */
export interface Solid {
  readonly positions: readonly Vec3[];
  readonly triangles: readonly number[];
}

/** The four corners of a member's end face, anticlockwise about `dir`. */
function endFace(m: Member, mat: StickMaterial, f: Frame, at: 'start' | 'end'): Vec3[] {
  const [w, h] = [mat.width / 2, mat.height / 2];
  const tan = Math.tan((at === 'start' ? m.cutStart : m.cutEnd) * RAD);
  return (
    [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ] as const
  ).map(([s, u]) => add(add(m[at], scale(f.side, s)), add(scale(f.up, u), scale(f.dir, u * tan))));
}

export function memberCorners(m: Member, mat: StickMaterial): Vec3[] {
  const f = memberFrame(m);
  return [...endFace(m, mat, f, 'start'), ...endFace(m, mat, f, 'end')];
}

export function memberSolid(m: Member, mat: StickMaterial): Solid {
  // side × up = dir: the corners run anticlockwise seen from the end, so the start face is turned over
  const quad = (a: number, b: number, c: number, d: number) => [a, b, c, a, c, d];
  return {
    positions: memberCorners(m, mat),
    triangles: [
      ...quad(3, 2, 1, 0),
      ...quad(4, 5, 6, 7),
      ...[0, 1, 2, 3].flatMap((i) => {
        const j = (i + 1) % 4;
        return quad(i, j, j + 4, i + 4);
      }),
    ],
  };
}

/** A panel as a plate `thickness` thick, growing outwards from its points. */
export function panelSolid(p: Panel, thickness: number): Solid {
  const f = panelFrame(p);
  const signed = (ring: readonly Vec3[]) => dot(areaVector(ring), f.side);
  const outer = [...p.points];
  // holes run the other way round than the outline
  const holes = p.holes.map((h) => (signed(h) > 0 ? [...h].reverse() : [...h]));
  const rings = [outer, ...holes];
  const bottom = rings.flat();
  const starts: number[] = [];
  let at = outer.length;
  for (const h of holes) {
    starts.push(at);
    at += h.length;
  }
  const flat = bottom.flatMap((q) => [dot(q, f.dir), dot(q, f.up)]);
  const faces = earcut(flat, starts);
  const n = bottom.length;
  const top = bottom.map((q) => add(q, scale(f.side, thickness)));
  const triangles: number[] = [];
  for (let i = 0; i < faces.length; i += 3) {
    const a = faces[i]!;
    let [b, c] = [faces[i + 1]!, faces[i + 2]!];
    const area =
      (flat[b * 2]! - flat[a * 2]!) * (flat[c * 2 + 1]! - flat[a * 2 + 1]!) -
      (flat[c * 2]! - flat[a * 2]!) * (flat[b * 2 + 1]! - flat[a * 2 + 1]!);
    if (area < 0) [b, c] = [c, b];
    triangles.push(a + n, b + n, c + n, a, c, b);
  }
  let from = 0;
  for (const ring of rings) {
    ring.forEach((_, i) => {
      const [a, b] = [from + i, from + ((i + 1) % ring.length)];
      triangles.push(a, b, b + n, a, b + n, a + n);
    });
    from += ring.length;
  }
  return { positions: [...bottom, ...top], triangles };
}

export function boxCorners(b: Pick<Box, 'origin' | 'size'>): Vec3[] {
  const { origin: o, size: s } = b;
  return [0, 1].flatMap((k) =>
    (
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const
    ).map(([i, j]) => vec(o.x + i * s.x, o.y + j * s.y, o.z + k * s.z)),
  );
}

/** Closed solid of a drawn item; null when its material is unknown. */
export function itemSolid(item: Item, find: (id: string) => Material | undefined): Solid | null {
  if (item.kind === 'box') {
    const quad = (a: number, b: number, c: number, d: number) => [a, b, c, a, c, d];
    const sides = [0, 1, 2, 3].flatMap((i) => quad(i, (i + 1) % 4, ((i + 1) % 4) + 4, i + 4));
    return { positions: boxCorners(item), triangles: [...quad(3, 2, 1, 0), ...quad(4, 5, 6, 7), ...sides] };
  }
  const mat = find(item.material);
  if (!mat) return null;
  if (item.kind === 'member') return mat.kind === 'stick' ? memberSolid(item, mat) : null;
  return mat.kind === 'stick' ? null : panelSolid(item, mat.thickness);
}

/** Signed volume of a closed solid, mm³ (positive when its faces look outwards). */
export function solidVolume(s: Solid): number {
  let v = 0;
  for (let i = 0; i < s.triangles.length; i += 3) {
    const [a, b, c] = [s.positions[s.triangles[i]!]!, s.positions[s.triangles[i + 1]!]!, s.positions[s.triangles[i + 2]!]!];
    v += dot(a, cross(b, c)) / 6;
  }
  return v;
}

export interface Bounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

export function boundsOf(points: readonly Vec3[]): Bounds | null {
  if (!points.length) return null;
  const [min, max] = [{ ...points[0]! }, { ...points[0]! }];
  for (const p of points)
    for (const k of ['x', 'y', 'z'] as const) {
      if (p[k] < min[k]) min[k] = p[k];
      if (p[k] > max[k]) max[k] = p[k];
    }
  return { min, max };
}

/** Every point that outlines an item (for bounds, snapping and moving). */
export function itemPoints(item: Item, find: (id: string) => Material | undefined): readonly Vec3[] {
  if (item.kind === 'box') return boxCorners(item);
  if (item.kind === 'panel') return item.points;
  const mat = find(item.material);
  return mat?.kind === 'stick' ? memberCorners(item, mat) : [item.start, item.end];
}
