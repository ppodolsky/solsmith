import { add, dist, dot, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { panelThickness, type Material } from '../materials/materials';
import type { Item, Member, Panel } from './model';
import { memberFrame, memberLength, panelFrame } from './geometry';

/** What something round goes through on its way from a point to another. */
type Find = (id: string) => Material | undefined;

/** Part of a way between two planes square to an axis: from and to, 0 to 1; null when it is never there. */
function between(a: number, b: number, low: number, high: number): readonly [number, number] | null {
  if (Math.abs(b - a) < 1e-9) return a > low && a < high ? [0, 1] : null;
  const [p, q] = [(low - a) / (b - a), (high - a) / (b - a)];
  const [from, to] = [Math.max(0, Math.min(p, q)), Math.min(1, Math.max(p, q))];
  return from < to ? [from, to] : null;
}

/** Whether something round of radius `r` meets a stick, counted as a box round its section. */
function meetsStick(m: Member, a: Vec3, b: Vec3, r: number, find: Find): boolean {
  const mat = find(m.material);
  if (mat?.kind !== 'stick') return false;
  const f = memberFrame(m);
  let [from, to] = [0, 1];
  const spans = [
    [f.dir, -r, memberLength(m) + r],
    [f.side, -mat.width / 2 - r, mat.width / 2 + r],
    [f.up, -mat.height / 2 - r, mat.height / 2 + r],
  ] as const;
  for (const [axis, low, high] of spans) {
    const part = between(dot(sub(a, m.start), axis), dot(sub(b, m.start), axis), low, high);
    if (!part) return false;
    [from, to] = [Math.max(from, part[0]), Math.min(to, part[1])];
  }
  return from < to;
}

const isInside = (ring: readonly Vec3[], u: Vec3, v: Vec3, p: Vec3): boolean => {
  const [x, y] = [dot(p, u), dot(p, v)];
  let odd = false;
  ring.forEach((q, i) => {
    const o = ring[(i + 1) % ring.length]!;
    const [ax, ay, bx, by] = [dot(q, u), dot(q, v), dot(o, u), dot(o, v)];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  });
  return odd;
};
/** Whether its middle line goes through a surface: where a wall has a window it does not. */
function goesThrough(p: Panel, a: Vec3, b: Vec3, find: Find): boolean {
  const mat = find(p.material);
  if (!mat || mat.kind === 'stick') return false;
  const f = panelFrame(p);
  const level = dot(p.points[0]!, f.side) + panelThickness(p, mat) / 2;
  const [d0, d1] = [dot(a, f.side) - level, dot(b, f.side) - level];
  if (d0 * d1 > 0 || d0 === d1) return false;
  const at = add(a, scale(sub(b, a), d0 / (d0 - d1)));
  return isInside(p.points, f.dir, f.up, at) && !p.holes.some((h) => isInside(h, f.dir, f.up, at));
}

/** Containers and hardware are left out. */
export function passes(i: Item, a: Vec3, b: Vec3, r: number, find: Find): boolean {
  if (dist(a, b) < 1) return false;
  if (i.kind === 'member') return meetsStick(i, a, b, r, find);
  return i.kind === 'panel' && goesThrough(i, a, b, find);
}

/** The highest and the lowest level at which an upright line meets a surface; null when none is there. */
export function levelsAt(panels: readonly Panel[], x: number, y: number): { readonly low: number; readonly high: number } | null {
  const at = panels.flatMap((p) => {
    const f = panelFrame(p);
    if (Math.abs(f.side.z) < 0.05) return [];
    const o = p.points[0]!;
    const z = o.z - (f.side.x * (x - o.x) + f.side.y * (y - o.y)) / f.side.z;
    const q = vec(x, y, z);
    return isInside(p.points, f.dir, f.up, q) && !p.holes.some((h) => isInside(h, f.dir, f.up, q)) ? [z] : [];
  });
  return at.length ? { low: Math.min(...at), high: Math.max(...at) } : null;
}
