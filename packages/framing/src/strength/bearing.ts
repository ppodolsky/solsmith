import { isUpright, memberFrame, memberLength } from '../geometry';
import type { Ground } from '@buildkit/terrain';
import { groundOf } from '../ground';
import type { Material, StickMaterial } from '../materials';
import type { Box, FramingModel, Member } from '../model';
import type { Vec3 } from '../vec3';
import { RAIL } from './assumed';

/** What every stick of a model rests on, worked out from where things touch. */
export type Find = (id: string) => Material | undefined;

const NO_BEARING: readonly Member['role'][] = ['batten', 'counterBatten', 'fascia', 'insulation', 'tie', 'rafter'];
const TOUCH = { over: 60, under: 30 } as const; // mm a stick may cut into, or hang over, what it lies on
export const SIDE = 20; // mm
export const FLAT = 0.02;

/** A stick that is not upright, seen from above: from `at` along `dir`. */
export interface Bar {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly at: Vec3;
  readonly dir: { readonly x: number; readonly y: number };
  readonly run: number;
  /** Rise per mm of run. */
  readonly slope: number;
  readonly cos: number;
  /** Across, and square to it upwards. */
  readonly width: number;
  readonly height: number;
}
export interface Post {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly head: Vec3;
  readonly foot: Vec3;
}

export type Rest =
  | { readonly on: 'bar'; readonly bar: Bar; readonly s: number }
  | { readonly on: 'post'; readonly post: Post }
  | { readonly on: 'pile' | 'box' | 'wall' | 'ground'; readonly id: string }
  /** The roof of a container away from its rails, which bears nothing. */
  | { readonly on: 'sheet'; readonly id: string }
  | { readonly on: 'peak' };
export interface Contact {
  readonly t: number;
  readonly rest: Rest;
}

export function barOf(m: Member, mat: StickMaterial): Bar {
  const [a, b] = m.start.z <= m.end.z ? [m.start, m.end] : [m.end, m.start];
  const run = Math.hypot(b.x - a.x, b.y - a.y);
  const f = memberFrame(m);
  const edge = Math.abs(f.up.z) >= Math.abs(f.side.z);
  return {
    m,
    mat,
    at: a,
    dir: { x: (b.x - a.x) / run, y: (b.y - a.y) / run },
    run,
    slope: (b.z - a.z) / run,
    cos: run / memberLength(m),
    width: edge ? mat.width : mat.height,
    height: edge ? mat.height : mat.width,
  };
}
export const axis = (b: Bar, t: number) => b.at.z + b.slope * t;
export const under = (b: Bar, t: number) => axis(b, t) - b.height / 2 / b.cos;
export const over = (b: Bar, t: number) => axis(b, t) + b.height / 2 / b.cos;
/** Along a bar and off its centre line. */
export function locate(b: Bar, p: { x: number; y: number }): { t: number; off: number } {
  const [x, y] = [p.x - b.at.x, p.y - b.at.y];
  return { t: x * b.dir.x + y * b.dir.y, off: Math.abs(x * b.dir.y - y * b.dir.x) };
}
const touches = (gap: number) => gap > -TOUCH.over && gap < TOUCH.under;
export const within = (t: number, b: Bar, by: number) => t > -by && t < b.run + by;
const clamp = (t: number, b: Bar) => Math.min(b.run, Math.max(0, t));

/** How far inside each of the four sides of a container a point is, mm. */
const sidesOf = ({ origin: o, size }: Box, p: { x: number; y: number }): readonly number[] => [
  p.x - o.x,
  o.x + size.x - p.x,
  p.y - o.y,
  o.y + size.y - p.y,
];

/** Finds what every stick rests on. */
export class Frame {
  private readonly bars: Bar[] = [];
  private readonly posts: Post[] = [];
  private readonly boxes: readonly Box[];
  private readonly ground: Ground;

  constructor(model: Pick<FramingModel, 'items' | 'land'>, find: Find) {
    this.ground = groundOf(model);
    for (const m of model.items) {
      if (m.kind !== 'member') continue;
      const mat = find(m.material);
      if (mat?.kind !== 'stick' || memberLength(m) < 1) continue;
      if (isUpright(m)) {
        const [head, foot] = m.end.z > m.start.z ? [m.end, m.start] : [m.start, m.end];
        // short uprights are packing and cleats: they are beside the beams, not under them
        if (m.role !== 'stick' || memberLength(m) >= 1000) this.posts.push({ m, mat, head, foot });
      } else if (!NO_BEARING.includes(m.role)) this.bars.push(barOf(m, mat));
    }
    this.boxes = model.items.filter((i): i is Box => i.kind === 'box');
    // a ridge board between rafters carries nothing unless something holds it up
    for (const b of this.bars.filter((x) => x.m.role === 'ridge')) if (this.search(b).length < 2) this.bars.splice(this.bars.indexOf(b), 1);
  }

  /** Lies along what is under it, all the way: `wall` for the plates of a wall, `box` for a container. */
  bed(b: Bar): Rest | 'stacked' | null {
    // a short end past the support is held by the rest of the stick
    const free = Math.max(0.1 * b.run, Math.min(0.25 * b.run, 3 * b.height));
    const n = Math.max(1, Math.ceil((b.run - 2 * free) / 400));
    const spots = Array.from({ length: n + 1 }, (_, i) => free + ((b.run - 2 * free) * i) / n);
    const place = (t: number) => ({ x: b.at.x + b.dir.x * t, y: b.at.y + b.dir.y * t });
    const along = this.bars.filter((o) => o !== b && Math.abs(o.dir.x * b.dir.y - o.dir.y * b.dir.x) < 0.05);
    // the plates of a wall are pieced together, so each spot may lie on another one
    const lying = spots.map((t) =>
      along.find((o) => {
        const p = locate(o, place(t));
        return within(p.t, o, SIDE) && p.off < (o.width + b.width) / 2 - 10 && touches(under(b, t) - over(o, p.t));
      }),
    );
    const [lower] = lying;
    if (lower && lying.every(Boolean))
      return lying.every((o) => o!.m.role === 'plate' && (this.isWall(o!) || this.bed(o!) !== null))
        ? { on: 'wall', id: lower.m.id }
        : 'stacked';
    if (Math.abs(b.slope) > FLAT) return null;
    for (const x of this.boxes) {
      if (!touches(under(b, 0) - (x.origin.z + x.size.z))) continue;
      const at = spots.map((t) => sidesOf(x, place(t)));
      // it has to lie along one and the same rail, not reach over the roof from one to another
      const railed = [0, 1, 2, 3].some((k) => at.every((d) => d[k]! > -b.width && d[k]! < RAIL.reach && Math.min(...d) > -b.width));
      if (railed) return { on: 'box', id: x.id };
    }
    return null;
  }

  /** A plate on studs is the top of a wall. */
  isWall(b: Bar): boolean {
    if (b.m.role !== 'plate') return false;
    return this.posts.some((p) => {
      const { t, off } = locate(b, p.head);
      return p.m.role === 'stud' && off < b.width && within(t, b, SIDE) && touches(under(b, t) - p.head.z);
    });
  }

  private readonly found = new Map<Bar, readonly Contact[]>();
  /** Everything a bar rests on at a point, from its lower end up. */
  below(b: Bar): readonly Contact[] {
    const known = this.found.get(b) ?? this.search(b);
    this.found.set(b, known);
    return known;
  }
  private search(b: Bar): Contact[] {
    const found: Contact[] = [];
    for (const o of this.bars) {
      if (o === b) continue;
      const cross = b.dir.x * o.dir.y - b.dir.y * o.dir.x;
      if (Math.abs(cross) < 0.1) continue;
      const [x, y] = [o.at.x - b.at.x, o.at.y - b.at.y];
      const t = (x * o.dir.y - y * o.dir.x) / cross;
      const s = (x * b.dir.y - y * b.dir.x) / cross;
      if (!within(t, b, o.width / 2 + SIDE) || !within(s, o, b.width / 2 + SIDE)) continue;
      if (touches(under(b, t) - over(o, s)))
        found.push({ t: clamp(t, b), rest: this.isWall(o) ? { on: 'wall', id: o.m.id } : { on: 'bar', bar: o, s: clamp(s, o) } });
    }
    for (const p of this.posts) {
      const { t, off } = locate(b, p.head);
      if (off > b.width / 2 + 30 || !within(t, b, p.mat.width / 2 + SIDE) || !touches(under(b, t) - p.head.z)) continue;
      found.push({ t: clamp(t, b), rest: p.m.role === 'pile' ? { on: 'pile', id: p.m.id } : { on: 'post', post: p } });
    }
    for (const x of this.boxes) {
      const top = x.origin.z + x.size.z;
      for (const [k, from, size] of [
        ['x', x.origin.x, x.size.x],
        ['y', x.origin.y, x.size.y],
      ] as const)
        // prettier-ignore
        for (const line of [from, from + size]) {
          if (Math.abs(b.dir[k]) < 0.1) continue;
          const t = (line - b.at[k]) / b.dir[k];
          const other = k === 'x' ? 'y' : 'x';
          const p = b.at[other] + b.dir[other] * t;
          const inside = p > x.origin[other] - SIDE && p < x.origin[other] + x.size[other] + SIDE;
          if (inside && within(t, b, SIDE) && touches(under(b, t) - top)) found.push({ t: clamp(t, b), rest: { on: 'box', id: x.id } });
        }
    }
    // two things at one place are one support: the first, bars before posts
    const places: Contact[] = [];
    for (const c of found.sort((p, q) => p.t - q.t)) if (!places.length || c.t - places.at(-1)!.t > 80) places.push(c);
    return places;
  }

  /** What a post stands on; null when it hangs in the air. */
  foot(p: Post): Rest | null {
    const pile = this.posts.find(
      (o) => o.m.role === 'pile' && Math.hypot(o.head.x - p.foot.x, o.head.y - p.foot.y) < 200 && Math.abs(o.head.z - p.foot.z) < 100,
    );
    if (pile) return { on: 'pile', id: pile.m.id };
    for (const b of this.bars) {
      const { t, off } = locate(b, p.foot);
      if (off < b.width / 2 + 30 && within(t, b, SIDE) && touches(p.foot.z - over(b, t))) return { on: 'bar', bar: b, s: clamp(t, b) };
    }
    const box = this.boxes.find((x) => touches(p.foot.z - x.origin.z - x.size.z) && Math.min(...sidesOf(x, p.foot)) > -SIDE);
    if (box) return { on: Math.min(...sidesOf(box, p.foot)) < RAIL.reach ? 'box' : 'sheet', id: box.id };
    return p.foot.z < this.ground(p.foot.x, p.foot.y) + 100 ? { on: 'ground', id: p.m.id } : null;
  }
}
