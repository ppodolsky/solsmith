import { CONTAINER_WIDTH, CONTAINERS } from '@buildkit/pile-field';
import { add, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { containerKind, FITTING, ROOF_DROP, wallHollows } from '../materials/iso-container';
import { isPileMaterial, type Material, type StickMaterial } from '../materials/materials';
import type { Box, Item, Turn } from '../model/model';
import { BRACKET, CLAMP, quarter, screwLength, turnBy } from '../materials/parts';
import { Builder, limit, SpecError, type Generated } from './builder';

/** A clamp's plate is this wide, and a post has to cover it. */
export const MIN_POST_WIDTH = 130;

/** Which pile goes under a post. */
export interface PileUnder {
  readonly material: string;
  readonly length: number;
  /** Side of the plate on its head, mm; null for none. */
  readonly cap: number | null;
}

/** A pile straight down from its head. */
export function drivePile(b: Builder, spec: PileUnder, material: StickMaterial, head: Vec3): void {
  if (!material.pile) throw new SpecError('needsPile');
  limit('pileLength', spec.length);
  b.stick('pile', material, head, add(head, vec(0, 0, -spec.length)), { cap: spec.cap });
}

/**
 * Where a roof is held along a container, from its end: at the corner fittings, and between them so
 * that what carries it stands no further apart than `spacing`. Rail brackets reach under the rail, so
 * they go where the wall has a hollow. `shift`: how far beside its bracket a beam lies on its packing.
 */
export function fixingPlaces(length: number, spacing: number, shift: number): number[] {
  const hollows = wallHollows(length);
  const nearest = (x: number) => hollows.reduce((a, h) => (Math.abs(h - x) < Math.abs(a - x) ? h : a));
  const [first, last] = [FITTING.x, length - FITTING.x];
  for (let gaps = Math.max(1, Math.ceil((last - first) / spacing - 1e-6)); ; gaps++) {
    const between = Array.from({ length: gaps - 1 }, (_, i) => nearest(first + ((last - first) * (i + 1)) / gaps - shift));
    const carried = [first, ...between.map((x) => x + shift), last];
    // more than the wall has hollows for: as many as there are
    if (gaps > hollows.length || carried.every((x, i) => i === 0 || x - carried[i - 1]! <= spacing + 1e-6))
      return [...new Set([first, ...between, last])];
  }
}

/** Piles that are there already, along a container, and how far from them, and from each other, new ones have to be, mm. */
export interface Taken {
  readonly at: readonly number[];
  readonly gap: number;
}
/** How much further apart than usual posts may stand where others leave no room: whether they hold is for their checks to say. */
const WIDER = [1, 1.25, 1.5, 2, 3, 4] as const;
/**
 * Where posts beside a container stand between piles that are there: as few as there can be, as evenly
 * as they can. Null when there is no such way.
 */
export function placesBetween(length: number, spacing: number, { at, gap }: Taken): number[] | null {
  const free = wallHollows(length).filter((h) => at.every((t) => Math.abs(h - t) >= gap));
  if (free.length < 2) return null;
  for (const wider of WIDER) {
    // the best way to each of them, from the one before it
    const ways: ({ readonly sum: number; readonly way: readonly number[] } | null)[] = [{ sum: 0, way: [free[0]!] }];
    for (const [i, x] of free.entries()) {
      if (!i) continue;
      const from = ways.flatMap((w, k) => {
        const step = x - free[k]!;
        return w && step >= gap && step <= spacing * wider ? [{ sum: w.sum + step ** 2, way: [...w.way, x] }] : [];
      });
      ways.push(from.sort((a, b) => a.way.length - b.way.length || a.sum - b.sum)[0] ?? null);
    }
    const last = ways.at(-1);
    if (last) return [...last.way];
  }
  return null;
}

interface PostFixing {
  /** On the side of the container at the middle of the post, level with the container's top. */
  readonly at: Vec3;
  /** Which way that side looks. */
  readonly turn: Turn;
  /** Thickness of the post, square to the container. */
  readonly depth: number;
  /** Level the post starts at, and of the container's underside; null leaves the lower fittings alone. */
  readonly from: number;
  readonly bottom: number | null;
  /** At a corner fitting; the posts between are held by the top rail. */
  readonly corner: boolean;
}

/** Holds a post to the side of a container: clamps in the corner fittings, or a bracket on the rail. */
export function fixPost(b: Builder, p: PostFixing): void {
  const length = screwLength(p.depth);
  /** A point by its distance along the side, out from it, and level. */
  const on = (x: number, out: number, z: number): Vec3 => {
    const q = quarter(vec(x, out, 0), p.turn);
    return vec(p.at.x + q.x, p.at.y + q.y, z);
  };
  const bolt = (x: number, z: number) => b.part('bolt-m12', on(x, CLAMP.thickness + p.depth, z), p.turn, length);
  if (!p.corner) {
    const roof = p.at.z - ROOF_DROP;
    b.part('rail-bracket', on(0, 0, roof), p.turn);
    for (const d of BRACKET.holes.web) bolt(0, roof + BRACKET.bar - d);
    return;
  }
  for (const z of [p.at.z - FITTING.side.z, ...(p.bottom === null ? [] : [p.bottom + FITTING.side.z])]) {
    if (z - CLAMP.height / 2 < p.from) continue; // the post starts above it
    b.part('corner-clamp', on(0, 0, z), p.turn);
    for (const x of [-1, 1]) for (const up of [-1, 1]) bolt(x * CLAMP.holes.x, z + up * CLAMP.holes.z);
  }
}

interface TieDown {
  /** Where along the container; the first and the last are at its corner fittings. */
  readonly xs: readonly number[];
  /** Middle line of the beam, and the side of the container next to it. */
  readonly y: number;
  readonly side: number;
  readonly turn: Turn;
  /** Level of the container's top. */
  readonly top: number;
  /** The upright pieces next to the beam, and the level they end at. */
  readonly cleat: StickMaterial;
  readonly end: number;
  /** Laid flat under the beam, clear of the brackets' screws; `blocks` on it lift the beam higher. */
  readonly pack: StickMaterial;
  readonly beam: StickMaterial;
  readonly blocks: number;
  at: (x: number, y: number, z: number) => Vec3;
}

/** Beside a rail bracket, how far its packing stands from it: clear of the screws. */
export const packShift = (pack: StickMaterial): number => BRACKET.width / 2 + 10 + pack.height / 2;

/** Packs up a beam lying on a container and ties it down to clamps and brackets on the side. */
export function tieDown(b: Builder, t: TieDown): void {
  const lie = vec(1, 0, 0);
  const out = t.turn === 0 ? 1 : -1;
  const middle = t.side + out * (CLAMP.thickness + t.cleat.width / 2);
  const from = t.top - FITTING.side.z - CLAMP.height / 2 - 20;
  t.xs.forEach((x, i) => {
    const corner = i === 0 || i === t.xs.length - 1;
    b.stick('stick', t.cleat, t.at(x, middle, from), t.at(x, middle, t.end), { up: lie });
    fixPost(b, { at: t.at(x, t.side, t.top), turn: t.turn, depth: t.cleat.width, from, bottom: null, corner });
    const [px, z] = corner ? [x, t.top] : [x + packShift(t.pack), t.top - ROOF_DROP];
    const mid = z + t.pack.width / 2;
    b.stick('stick', t.pack, t.at(px, t.y - t.beam.width / 2, mid), t.at(px, t.y + t.beam.width / 2, mid), { up: lie });
    if (t.blocks) b.stick('post', t.beam, t.at(px, t.y, t.top + t.pack.width), t.at(px, t.y, t.top + t.pack.width + t.blocks));
  });
}

/** Piles whose shafts or blades would share space with another's, seen from above. */
export function closePiles(items: readonly Item[], find: (id: string) => Material | undefined): string[] {
  const piles = items.flatMap((i) => {
    const m = i.kind === 'member' ? find(i.material) : undefined;
    if (i.kind !== 'member' || !isPileMaterial(m)) return [];
    return [{ id: i.id, at: i.start, r: (m.pile.helix?.diameter ?? m.width) / 2 }];
  });
  return piles.filter((p, n) => piles.some((q, k) => k !== n && Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y) < p.r + q.r)).map((p) => p.id);
}

/** Clamps in the corner fittings of a container, on its long sides. */
export function cornerClamps(box: Box, which: 'top' | 'all', group: string, name: string): Generated {
  const kind = containerKind(box);
  if (!kind) throw new SpecError('notContainer');
  const b = new Builder(group);
  const L = CONTAINERS[kind.type].length;
  const { origin: o, size } = box;
  const levels = which === 'all' ? [FITTING.side.z, size.z - FITTING.side.z] : [size.z - FITTING.side.z];
  for (const x of [FITTING.x, L - FITTING.x])
    for (const [y, turn] of [
      [0, 2],
      [CONTAINER_WIDTH, 0],
    ] as const)
      for (const z of levels)
        if (kind.turned) b.part('corner-clamp', vec(o.x + size.x - y, o.y + x, o.z + z), turnBy(turn, 1));
        else b.part('corner-clamp', vec(o.x + x, o.y + y, o.z + z), turn);
  return b.done({ name });
}
