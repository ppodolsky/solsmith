import { clipped, hull, type Flat } from '@buildkit/geometry';
import type { Material } from '../materials/materials';
import { boundsOf, itemPoints, itemSolid } from '../model/geometry';
import type { Item, Role } from '../model/model';
import { posed, undone, type Pose } from '../model/pose';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { Solid } from '../model/solid';
import { rectOf, type Rect } from './region';

/**
 * Something that stands where a frame is to go: nothing but its outline in plan over some heights,
 * and what it is called. What it is does not matter to whoever builds round it.
 */
export interface Obstacle {
  /** Without hollows, anticlockwise, mm. */
  readonly ring: readonly Flat[];
  readonly from: number;
  readonly to: number;
  /** Id of the item it was seen in. */
  readonly id: string;
  /** Room that has to stay free and has nothing in it, like where a door swings. */
  readonly isRoom?: true;
  /** Gravel, a board or a film: a pile goes through it. */
  readonly isSoft?: true;
}

/** Between two levels, mm. */
export interface Slice {
  readonly from: number;
  readonly to: number;
}

type Find = (id: string) => Material | undefined;
const STEP = 1; // mm it has to reach into a slice
const SOFT: readonly Role[] = ['cushion', 'insulation', 'membrane', 'vapour'];

/** The outline of what a solid has between two levels, seen from above; empty when it has nothing there. */
export function outlineIn({ positions, triangles }: Solid, { from, to }: Slice): Flat[] {
  const points: Flat[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const tri = [positions[triangles[i]!]!, positions[triangles[i + 1]!]!, positions[triangles[i + 2]!]!] as const;
    const low = Math.min(tri[0].z, tri[1].z, tri[2].z);
    const high = Math.max(tri[0].z, tri[1].z, tri[2].z);
    if (high < from || low > to) continue;
    if (low >= from && high <= to) for (const p of tri) points.push([p.x, p.y]);
    else points.push(...sliced(tri, from, to));
  }
  return hull(points);
}
/** What of a triangle is between two levels, in plan. */
function sliced(tri: readonly Vec3[], from: number, to: number): Flat[] {
  // the three edges by their height, so that a level cuts them where they pass it
  return tri.flatMap((a, i): Flat[] => {
    const b = tri[(i + 1) % 3]!;
    const at = (z: number): Flat[] => {
      const t = (z - a.z) / (b.z - a.z);
      return t > 0 && t < 1 ? [[a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]] : [];
    };
    return [...(a.z >= from && a.z <= to ? [[a.x, a.y] as const] : []), ...(a.z === b.z ? [] : [...at(from), ...at(to)])];
  });
}

/** Everything of a model that is between two levels over some place, seen in the axes of `pose`. */
export function obstaclesIn(items: readonly Item[], find: Find, pose: Pose, over: Rect, slice: Slice): Obstacle[] {
  const back = undone(pose);
  return items.flatMap((i): Obstacle[] => {
    const b = boundsOf(itemPoints(i, find).map((p) => posed(back, p)));
    // hardware is a point here, and a pile's blade is wider than its shaft
    const by = i.kind === 'part' || i.kind === 'member' ? 300 : 0;
    if (!b || b.min.x - by > over.x1 || b.max.x + by < over.x0 || b.min.y - by > over.y1 || b.max.y + by < over.y0) return [];
    if (b.min.z - by > slice.to || b.max.z + by < slice.from) return [];
    const own = solidIn(i, find, back);
    if (!own) return [];
    const inner = { from: slice.from + STEP, to: slice.to - STEP };
    const ring = outlineIn(own, inner);
    if (ring.length < 3) return [];
    const r = rectOf(ring);
    if (r.x0 >= over.x1 || r.x1 <= over.x0 || r.y0 >= over.y1 || r.y1 <= over.y0) return [];
    const z = own.positions.map((p) => p.z);
    return [
      {
        ring: ring.map(([x, y]): Flat => [Math.round(x), Math.round(y)]),
        from: Math.max(least(z), slice.from),
        to: Math.min(most(z), slice.to),
        id: i.id,
        ...(i.kind === 'panel' && SOFT.includes(i.role) && { isSoft: true }),
      },
    ];
  });
}
/** The solid of an item in other axes; a search asks for the same ones again and again. */
function solidIn(i: Item, find: Find, back: Pose): Solid | null {
  const of = i.kind === 'member' || i.kind === 'panel' ? find(i.material) : undefined;
  const key = JSON.stringify(back);
  const known = seen.get(i);
  if (known && known.of === of && known.key === key) return known.solid;
  const solid = itemSolid(i, find);
  const own = solid && { ...solid, positions: solid.positions.map((p) => posed(back, p)) };
  seen.set(i, { of, key, solid: own });
  return own;
}
const seen = new WeakMap<Item, { readonly of: Material | undefined; readonly key: string; readonly solid: Solid | null }>();
const least = (v: readonly number[]) => Math.round(v.reduce((a, b) => Math.min(a, b), Infinity));
const most = (v: readonly number[]) => Math.round(v.reduce((a, b) => Math.max(a, b), -Infinity));

/** An outline with room all round it. */
export function grown(ring: readonly Flat[], by: number): Flat[] {
  const corners = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ] as const;
  const side = by * Math.SQRT1_2;
  return hull(ring.flatMap(([x, y]) => corners.map(([i, j]): Flat => (i && j ? [x + i * side, y + j * side] : [x + i * by, y + j * by]))));
}

/** What of an outline is in a strip along X, or null. */
export function inStrip(ring: readonly Flat[], from: number, to: number): Rect | null {
  const part = clipped(
    clipped(ring, (p) => p[1] - from),
    (p) => to - p[1],
  );
  return part.length ? rectOf(part) : null;
}

/** How far a point is from an outline; 0 inside. */
export function farFrom(ring: readonly Flat[], [x, y]: Flat): number {
  let [best, isIn] = [Infinity, true];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = dx * dx + dy * dy;
    if (!l) return;
    if (dx * (y - a[1]) - dy * (x - a[0]) < 0) isIn = false;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
  });
  return isIn ? 0 : best;
}
