import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { isFilm } from '@buildkit/physics';
import { panelThickness, stuffOf, type Material, type PanelMaterial, type StickMaterial } from '../materials/materials';
import type { Role } from '../model/model';
import { SpecError, type Builder } from './builder';
import { onModule, splitRun } from './layout';

/**
 * The layers of a wall, a floor or a ceiling, put on one after another. A layer is a material by
 * itself; or battens with something between them, or with nothing: a gap for air.
 */
export interface Coat {
  /** Null for air. */
  readonly material: string | null;
  /** mm of what is laid or poured, and of a gap without battens. */
  readonly thickness?: number;
  /** A stick it is set between, or that holds the next layer off. */
  readonly batten?: string;
  /** Between centres, mm. */
  readonly spacing?: number;
  /** Which way the battens run. Left out: up along a gap, so that air can rise, and level round insulation. */
  readonly run?: 'up' | 'level';
}

type Find = (id: string) => Material | undefined;

/** What a coat is made of, looked up. */
interface Known {
  readonly panel: PanelMaterial | null;
  readonly batten: StickMaterial | null;
  readonly thickness: number;
  readonly spacing: number;
  readonly run: 'up' | 'level';
}

const SPACING = 600;

export function knownCoat(c: Coat, find: Find): Known {
  const m = c.material === null ? null : find(c.material);
  if (m === undefined || m?.kind === 'stick' || m?.kind === 'unit') throw new SpecError('needsSurface');
  const batten = c.batten ? find(c.batten) : null;
  if (batten !== null && batten?.kind !== 'stick') throw new SpecError('needsStick');
  const fill = m ? panelThickness(c, m) : 0;
  // battens lie flat under a gap, and stand on edge round insulation that is as thick
  const deep = batten ? (m && Math.abs(batten.height - fill) < Math.abs(batten.width - fill) ? batten.height : batten.width) : 0;
  const thickness = batten ? Math.max(deep, m ? 0 : (c.thickness ?? 0)) : m ? fill : (c.thickness ?? 0);
  if (!(thickness > 0 && thickness <= 2000)) throw new SpecError('layer');
  const spacing = c.spacing ?? SPACING;
  if (batten && !(spacing >= 100)) throw new SpecError('spacing');
  return { panel: m, batten, thickness, spacing, run: c.run ?? (m ? 'level' : 'up') };
}

export const coatsThickness = (coats: readonly Coat[], find: Find): number => coats.reduce((s, c) => s + knownCoat(c, find).thickness, 0);

/** What a layer does where it lies: `last` is the one that is seen. */
export function coatRole(m: PanelMaterial, side: 'out' | 'in', last: boolean): Role {
  const stuff = stuffOf(m);
  if (isFilm(stuff) && m.kind === 'roll' && m.unit === 'roll') return stuff.startsWith('vapour') ? 'vapour' : 'membrane';
  if (m.kind === 'slab' || stuff === 'cellulose') return 'insulation';
  if (side === 'in') return 'lining';
  return last || m.kind === 'block' || m.kind === 'bulk' || m.kind === 'cover' ? 'cladding' : 'sheathing';
}

/** A hole in a wall, in its own plane. */
export interface Hole {
  readonly from: number;
  readonly to: number;
  readonly sill: number;
  readonly head: number;
}

/** A wall in its own plane: `at(u, z, depth)` with u along it and depth inwards from the outer face of its frame. */
export interface WallPlane {
  at: (u: number, z: number, depth: number) => Vec3;
  readonly inward: Vec3;
  readonly holes: readonly Hole[];
}

/** A flat layer of a wall from `depth` on, growing to the side it is put on; openings are cut out. */
export function wallLayer(
  b: Builder,
  w: WallPlane,
  role: Role,
  m: PanelMaterial,
  o: { readonly u: readonly [number, number]; readonly z: readonly [number, number]; readonly depth: number; readonly grows: 'out' | 'in'; readonly thickness?: number; readonly nails?: number }, // prettier-ignore
): void {
  const { u, z, depth: d } = o;
  if (u[1] - u[0] < 1 || z[1] - z[0] < 1) return;
  const outline = [w.at(u[0], z[0], d)];
  const holes: Vec3[][] = [];
  for (const h of w.holes) {
    const [from, to, sill, head] = [Math.max(h.from, u[0]), Math.min(h.to, u[1]), Math.max(h.sill, z[0]), Math.min(h.head, z[1])];
    if (to - from < 1 || head - sill < 1) continue;
    // a door cuts into the bottom edge, a window is a hole
    if (h.sill <= z[0]) outline.push(w.at(from, z[0], d), w.at(from, head, d), w.at(to, head, d), w.at(to, z[0], d));
    else holes.push([w.at(from, sill, d), w.at(from, head, d), w.at(to, head, d), w.at(to, sill, d)]);
  }
  outline.push(w.at(u[1], z[0], d), w.at(u[1], z[1], d), w.at(u[0], z[1], d));
  const turned = o.grows === 'in' ? (r: Vec3[]) => r.reverse() : (r: Vec3[]) => r;
  b.panel(role, m.id, turned(outline), holes.map(turned), o.thickness, o.nails);
}

/** Parts of a line that no opening cuts. */
function clear(from: number, to: number, cuts: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (a > at) out.push([at, Math.min(a, to)]);
    at = Math.max(at, b);
  }
  if (at < to) out.push([at, to]);
  return out.filter(([a, b]) => b - a > 50);
}

/** Battens on a wall with their middle at `depth`; one goes up each side of an opening. */
export function wallBattens(
  b: Builder,
  w: WallPlane,
  k: { readonly batten: StickMaterial; readonly thickness: number; readonly spacing: number; readonly run: 'up' | 'level' },
  u: readonly [number, number],
  z: readonly [number, number],
  depth: number,
): void {
  const m = k.batten;
  const onEdge = Math.abs(m.height - k.thickness) < Math.abs(m.width - k.thickness);
  const across = onEdge ? m.width : m.height;
  const longest = Math.max(...m.stock);
  const put = (a: Vec3, c: Vec3, flat: Vec3) => b.stick('furring', m, a, c, { up: onEdge ? w.inward : flat });
  const along = (() => {
    const [p, q] = [w.at(0, 0, 0), w.at(1, 0, 0)];
    return vec(q.x - p.x, q.y - p.y, q.z - p.z);
  })();
  if (k.run === 'up') {
    const sides = w.holes.flatMap((h) => [h.from - across / 2, h.to + across / 2]);
    const free = onModule(u[1] - u[0], k.spacing, across)
      .map((x) => x + u[0])
      .filter((x) => !sides.some((s) => Math.abs(s - x) < across));
    for (const x of [...free, ...sides.filter((s) => s > u[0] && s < u[1])]) {
      const cuts = w.holes.filter((h) => x > h.from && x < h.to).map((h) => [h.sill, h.head] as const);
      for (const [from, to] of clear(z[0], z[1], cuts))
        for (const r of splitRun(from, to, [], longest).runs) put(w.at(x, r.from, depth), w.at(x, r.to, depth), along);
    }
    return;
  }
  for (const y of onModule(z[1] - z[0], k.spacing, across).map((v) => v + z[0])) {
    const cuts = w.holes.filter((h) => y > h.sill - across / 2 && y < h.head + across / 2).map((h) => [h.from, h.to] as const);
    for (const [from, to] of clear(u[0], u[1], cuts))
      for (const r of splitRun(from, to, [], longest).runs) put(w.at(r.from, y, depth), w.at(r.to, y, depth), vec(0, 0, 1));
  }
}

export interface Rect {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
/** The parts of a rectangle on both sides of a strip along the middle of it; all of it when there is none. */
export const besideStrip = (r: Rect, middle: number, wide: number): Rect[] =>
  wide > 0
    ? [
        { ...r, y1: middle - wide / 2 },
        { ...r, y0: middle + wide / 2 },
      ]
    : [r];
export const grown = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, x1: r.x1 + by, y0: r.y0 - by, y1: r.y1 + by });

/** A level layer: its underside is at `z` when it grows up, and its top when it grows down. */
export function levelLayer(b: Builder, role: Role, m: PanelMaterial, r: Rect, z: number, grows: 'up' | 'down', thickness?: number): void {
  if (r.x1 - r.x0 < 1 || r.y1 - r.y0 < 1) return;
  const ring = [vec(r.x0, r.y0, z), vec(r.x1, r.y0, z), vec(r.x1, r.y1, z), vec(r.x0, r.y1, z)];
  b.panel(role, m.id, grows === 'up' ? ring : ring.reverse(), [], thickness);
}

/** Coats of a floor or a ceiling one after another; gives the level where they end. */
export function levelCoats(
  b: Builder,
  find: Find,
  coats: readonly Coat[],
  r: Rect,
  start: number,
  grows: 'up' | 'down',
  battensAlong: 'x' | 'y',
): number {
  const sign = grows === 'up' ? 1 : -1;
  let z = start;
  coats.forEach((c, i) => {
    const k = knownCoat(c, find);
    if (k.batten) {
      const m = k.batten;
      const onEdge = Math.abs(m.height - k.thickness) < Math.abs(m.width - k.thickness);
      const mid = z + (sign * k.thickness) / 2;
      const isX = battensAlong === 'x';
      const [from, to] = isX ? [r.x0, r.x1] : [r.y0, r.y1];
      const [low, high] = isX ? [r.y0, r.y1] : [r.x0, r.x1];
      for (const v of onModule(high - low, k.spacing, onEdge ? m.width : m.height))
        for (const s of splitRun(from, to, [], Math.max(...m.stock)).runs) {
          const at = (t: number) => (isX ? vec(t, low + v, mid) : vec(low + v, t, mid));
          b.stick('furring', m, at(s.from), at(s.to), { up: onEdge ? vec(0, 0, 1) : isX ? vec(0, 1, 0) : vec(1, 0, 0) });
        }
    }
    if (k.panel) {
      const side = grows === 'up' ? 'out' : 'in';
      const role = coatRole(k.panel, side, i === coats.length - 1);
      levelLayer(b, role === 'cladding' ? 'lining' : role, k.panel, r, z, grows, c.thickness);
    }
    z += sign * k.thickness;
  });
  return z;
}
