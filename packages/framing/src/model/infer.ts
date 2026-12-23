import { add, dist, dot, lerp, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boxCorners, itemPoints } from './geometry';
import { fittingPoints } from '../materials/iso-container';
import type { Material } from '../materials/materials';
import type { Item } from './model';

export type SnapKind = 'end' | 'middle' | 'corner' | 'axis' | 'grid' | 'free';

export interface Snap {
  readonly point: Vec3;
  readonly kind: SnapKind;
  /** The axis followed, for `axis` snaps and locked drawing. */
  readonly axis?: 'x' | 'y' | 'z';
}

export type Axis = 'x' | 'y' | 'z';
export const AXES: Readonly<Record<Axis, Vec3>> = { x: vec(1, 0, 0), y: vec(0, 1, 0), z: vec(0, 0, 1) };

export interface Anchor {
  readonly point: Vec3;
  readonly kind: 'end' | 'middle' | 'corner';
}

/** Points worth snapping to: stick ends and middles, section corners, panel and box corners, box edge middles. */
export function anchors(items: readonly Item[], find: (id: string) => Material | undefined): Anchor[] {
  const out: Anchor[] = [];
  const middles = (ring: readonly Vec3[]) =>
    ring.forEach((p, i) => out.push({ point: lerp(p, ring[(i + 1) % ring.length]!, 0.5), kind: 'middle' }));
  for (const i of items) {
    if (i.kind === 'member') {
      out.push({ point: i.start, kind: 'end' }, { point: i.end, kind: 'end' }, { point: lerp(i.start, i.end, 0.5), kind: 'middle' });
      for (const p of itemPoints(i, find)) out.push({ point: p, kind: 'corner' });
    } else if (i.kind === 'panel') {
      for (const ring of [i.points, ...i.holes]) for (const p of ring) out.push({ point: p, kind: 'corner' });
      middles(i.points);
    } else if (i.kind === 'part') {
      out.push({ point: i.at, kind: 'end' });
    } else {
      for (const p of fittingPoints(i)) out.push({ point: p, kind: 'end' });
      const c = boxCorners(i);
      for (const p of c) out.push({ point: p, kind: 'corner' });
      middles(c.slice(0, 4));
      middles(c.slice(4));
    }
  }
  return out;
}

/** A line of sight: from the eye through the pointer. */
export interface Ray {
  readonly origin: Vec3;
  readonly dir: Vec3;
}

export interface PickInput {
  readonly ray: Ray;
  readonly pointer: { readonly x: number; readonly y: number };
  /** Where a point appears on screen, pixels; null when behind the eye. */
  readonly project: (p: Vec3) => { readonly x: number; readonly y: number } | null;
  /** How close counts, pixels. */
  readonly radius: number;
  readonly anchors: readonly Anchor[];
  /** The point drawing started from, if any. */
  readonly from?: Vec3 | null;
  readonly lock?: Axis | null;
  /** A point on something under the pointer (a face), if any. */
  readonly surface?: Vec3 | null;
  /** Level of the working plane. */
  readonly level: number;
  readonly grid: number;
}

const RANK = { end: 0, corner: 1, middle: 2 } as const;

/**
 * Where the pointer means: a nearby anchor first, then along an axis from the start point, then
 * the surface under it, then the working plane on the grid. With an axis locked the result always
 * lies on that axis through `from`, level with whatever is pointed at.
 */
export function pick(p: PickInput): Snap | null {
  const near = nearestAnchor(p);
  if (p.from && p.lock) {
    const dir = AXES[p.lock];
    const t = near ? dot(sub(near.point, p.from), dir) : alongAxis(p.ray, p.from, dir);
    if (t == null) return null;
    return { point: add(p.from, scale(dir, near ? t : round(t, p.grid))), kind: near ? near.kind : 'axis', axis: p.lock };
  }
  if (near) return { point: near.point, kind: near.kind };
  if (p.from) {
    let best: { snap: Snap; d: number } | null = null;
    for (const axis of ['x', 'y', 'z'] as const) {
      const t = alongAxis(p.ray, p.from, AXES[axis]);
      if (t == null) continue;
      const s = p.project(add(p.from, scale(AXES[axis], t)));
      if (!s) continue;
      const d = Math.hypot(s.x - p.pointer.x, s.y - p.pointer.y);
      const point = add(p.from, scale(AXES[axis], round(t, p.grid)));
      if (d <= p.radius * 0.7 && dist(point, p.from) > 1 && (!best || d < best.d)) best = { snap: { point, kind: 'axis', axis }, d };
    }
    if (best) return best.snap;
  }
  if (p.surface) return { point: p.surface, kind: 'free' };
  const flat = onLevel(p.ray, p.level);
  return flat && { point: vec(round(flat.x, p.grid), round(flat.y, p.grid), p.level), kind: 'grid' };
}

function nearestAnchor(p: PickInput): Anchor | null {
  let best: { a: Anchor; score: number; depth: number } | null = null;
  for (const a of p.anchors) {
    const s = p.project(a.point);
    if (!s) continue;
    const d = Math.hypot(s.x - p.pointer.x, s.y - p.pointer.y);
    if (d > p.radius) continue;
    // a few pixels of preference for ends over corners over middles, then whatever is in front
    const score = d + RANK[a.kind] * 3;
    const depth = dot(sub(a.point, p.ray.origin), p.ray.dir);
    if (!best || score < best.score - 0.5 || (score < best.score + 0.5 && depth < best.depth)) best = { a, score, depth };
  }
  return best?.a ?? null;
}

const round = (v: number, step: number) => (step > 0 ? Math.round(v / step) * step : v);

/** Distance along the axis line through `from` to the point nearest the ray; null when they are parallel. */
export function alongAxis(ray: Ray, from: Vec3, dir: Vec3): number | null {
  const w = sub(from, ray.origin);
  const b = dot(dir, ray.dir);
  const den = 1 - b * b;
  if (den < 1e-4) return null;
  return (b * dot(ray.dir, w) - dot(dir, w)) / den;
}

/**
 * Dragging from a point: over the level it is on, or upright when looked at from the side; along the
 * axis when one is locked. `dir` is the line of sight at the start, so that the plane does not change
 * on the way. The way from the start is in whole steps of the grid.
 */
export function dragFrom(from: Vec3, dir: Vec3): (ray: Ray, lock: Axis | null, grid: number) => Vec3 | null {
  const flat = Math.abs(dir.z) >= 0.2 ? AXES.z : Math.abs(dir.y) >= Math.abs(dir.x) ? AXES.y : AXES.x;
  return (ray, lock, grid) => {
    const step = grid || 1;
    if (lock) {
      const t = alongAxis(ray, from, AXES[lock]);
      return t == null ? null : add(from, scale(AXES[lock], round(t, step)));
    }
    const slope = dot(ray.dir, flat);
    const t = dot(sub(from, ray.origin), flat) / slope;
    if (Math.abs(slope) < 1e-3 || t <= 0 || t > 1e6) return null;
    const by = sub(add(ray.origin, scale(ray.dir, t)), from);
    return add(from, vec(round(by.x, step), round(by.y, step), round(by.z, step)));
  };
}

/** Where the ray meets the level plane, unless it runs away from it or grazes it. */
export function onLevel(ray: Ray, level: number): Vec3 | null {
  if (Math.abs(ray.dir.z) < 1e-3) return null;
  const t = (level - ray.origin.z) / ray.dir.z;
  return t > 0 && t < 1e6 ? add(ray.origin, scale(ray.dir, t)) : null;
}
