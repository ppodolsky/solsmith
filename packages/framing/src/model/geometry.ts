import { outlineOf, sectionArea } from '@buildkit/physics';
import { rect, type Flat } from '@buildkit/geometry';
import { add, cross, dist, dot, RAD, rotateAbout, scale, sub, unit, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import { containerSolid } from '../materials/iso-container';
import { panelThickness, type Material, type StickMaterial } from '../materials/materials';
import type { Box, Item, Member, Panel } from './model';
import { partSolid } from '../materials/parts';
import { ownCutouts, type Cutout, type Cutouts } from '../joints/cutout';
import { sawnSolid } from './sawn';
import { blade, merge, placed, prism, spike, type Solid } from './solid';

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
export const isUpright = (m: Pick<Member, 'start' | 'end'>): boolean => Math.abs(m.end.z - m.start.z) > 0.98 * memberLength(m);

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

/** Thickness of the plate on the head of a pile, mm; typical, for drawing only. */
export const CAP_THICKNESS = 5;

/** The body of a stick; `asked` is sawn out of it for its joints, besides its own notches. */
export function memberSolid(m: Member, mat: StickMaterial, asked: readonly Cutout[] = []): Solid {
  if (mat.pile) return pileSolid(m, mat);
  const f = memberFrame(m);
  const [t0, t1] = [Math.tan(m.cutStart * RAD), Math.tan(m.cutEnd * RAD)];
  const cutouts = mat.profile ? [] : [...ownCutouts(m, mat), ...asked];
  if (cutouts.length) {
    const on = (face: Cutout['face']) => cutouts.filter((c) => c.face === face).map((c) => c.outline);
    const [far, w] = [memberLength(m) + mat.height * (Math.abs(t0) + Math.abs(t1)), mat.width / 2];
    const sawn = sawnSolid(
      { outline: wideOutline(m, mat), cutouts: on('wide') },
      { outline: rect(-far, 2 * far, -w, w), cutouts: on('narrow') },
      (along, up, side) => add(add(m.start, scale(f.dir, along)), add(scale(f.up, up), scale(f.side, side))),
    );
    if (sawn) return sawn;
  }
  const { outline, holes } = outlineOf(mat);
  // side × up = dir, so the outline runs anticlockwise seen from the end
  return prism(outline, holes, ([s, u], end) =>
    add(add(end ? m.end : m.start, scale(f.side, s)), add(scale(f.up, u), scale(f.dir, u * (end ? t1 : t0)))),
  );
}
/** The larger face of a stick with its ends cut: along it from its start, and up from its middle line. */
export function wideOutline(m: Pick<Member, 'start' | 'end' | 'cutStart' | 'cutEnd'>, { height }: Pick<StickMaterial, 'height'>): Flat[] {
  const [length, h] = [memberLength(m), height / 2];
  const at = (from: number, cut: number, up: number): Flat => [from + up * Math.tan(cut * RAD), up];
  return [at(0, m.cutStart, -h), at(length, m.cutEnd, -h), at(length, m.cutEnd, h), at(0, m.cutStart, h)];
}

/** How far below its head a screw pile's blade starts, mm; null for a pile without one. */
export function bladeBelow(m: Member, mat: StickMaterial): number | null {
  const helix = mat.pile?.helix;
  if (!helix) return null;
  const length = memberLength(m);
  const cap = m.cap ? Math.min(CAP_THICKNESS, length / 2) : 0;
  const cone = mat.pile.tip === 'cone' ? Math.min(mat.width, length / 3) : 0;
  return Math.max(cap, length - cone - 0.25 * mat.width - helix.pitch);
}

/** A pile from its head down: the plate, the shaft, the tip and the blade of a screw pile. */
function pileSolid(m: Member, mat: StickMaterial): Solid {
  const [head, foot] = m.end.z > m.start.z ? [m.end, m.start] : [m.start, m.end];
  const f = memberFrame({ start: head, end: foot, roll: m.roll });
  const length = dist(head, foot);
  const at = ([s, u]: Flat, d: number) => add(head, add(add(scale(f.side, s), scale(f.up, u)), scale(f.dir, d)));
  const { tip, helix } = mat.pile!;
  const { outline, holes } = outlineOf(mat);
  const cap = m.cap ? Math.min(CAP_THICKNESS, length / 2) : 0;
  // a screw pile's point is part of its length, a cast one comes on top of it
  const cone = tip === 'cone' ? Math.min(mat.width, length / 3) : 0;
  const parts = [prism(outline, holes, (p, end) => at(p, end ? length - cone : cap))];
  if (cap) parts.push(prism(rect(-m.cap! / 2, m.cap! / 2, -m.cap! / 2, m.cap! / 2), [], (p, end) => at(p, end ? cap : 0)));
  if (tip === 'cone') parts.push(spike(outline, (p) => at(p, length - cone), at([0, 0], length)));
  if (tip === 'point') parts.push(spike(outline, (p) => at(p, length), at([0, 0], length + 0.8 * mat.width)));
  if (helix) {
    const b = blade(mat.width / 2, helix.diameter / 2, helix.thickness, helix.pitch);
    parts.push(placed(b, (p) => at([p.x, p.y], bladeBelow(m, mat)! - helix.thickness + p.z)));
  }
  return merge(parts);
}

/** A panel as a plate `thickness` thick, growing outwards from its points. */
export function panelSolid(p: Panel, thickness: number): Solid {
  const f = panelFrame(p);
  const flat = (ring: readonly Vec3[]) => ring.map((q): Flat => [dot(q, f.dir), dot(q, f.up)]);
  const level = dot(p.points[0]!, f.side);
  return prism(flat(p.points), p.holes.map(flat), ([u, v], end) =>
    add(add(scale(f.dir, u), scale(f.up, v)), scale(f.side, level + (end ? thickness : 0))),
  );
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

/** Closed solid of a drawn item, with what its joints ask to be sawn out of it; null when its material is unknown. */
export function itemSolid(item: Item, find: (id: string) => Material | undefined, asked?: Cutouts): Solid | null {
  if (item.kind === 'box') return containerSolid(item) ?? boxSolid(item);
  if (item.kind === 'part') return partSolid(item);
  const mat = find(item.material);
  if (!mat) return null;
  if (item.kind === 'member') return mat.kind === 'stick' ? memberSolid(item, mat, asked?.get(item.id)) : null;
  return mat.kind === 'stick' ? null : panelSolid(item, panelThickness(item, mat));
}

const boxSolid = ({ origin: o, size: s }: Box): Solid =>
  prism(rect(o.x, o.x + s.x, o.y, o.y + s.y), [], ([x, y], end) => vec(x, y, o.z + (end ? s.z : 0)));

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
  if (item.kind === 'part') return [item.at];
  const mat = find(item.material);
  return mat?.kind === 'stick' ? memberCorners(item, mat) : [item.start, item.end];
}
