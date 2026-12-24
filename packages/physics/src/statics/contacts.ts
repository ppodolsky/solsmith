import { crossing, isAlong, locate, over, under, within, type Bar, type Block, type Bodies, type Post } from './bodies';

const TOUCH = { over: 60, under: 30 } as const; // mm a stick may cut into, or hang over, what it lies on
export const SIDE = 20; // mm
export const FLAT = 0.02;
const BESIDE = 30; // mm off the edge of a stick where a post still holds it
/** How far off the side of a post something is still fastened to it, and how far the post goes on over it at least, mm. */
const JOINED = { gap: 10, past: 300 } as const;
/** Things closer together than this along a stick hold it as one. */
const SAME_PLACE = 80; // mm

/** What something rests on. */
export type Rest =
  | { readonly on: 'bar'; readonly bar: Bar; readonly s: number }
  | { readonly on: 'post'; readonly post: Post }
  | { readonly on: 'pile' | 'box' | 'wall' | 'ground' | 'strip' | 'slab'; readonly id: string }
  /** The top of a block away from its rails, which bears nothing. */
  | { readonly on: 'sheet'; readonly id: string }
  /** Another bar that leans against it. */
  | { readonly on: 'peak' };
export interface Contact {
  /** Where along the bar, mm. */
  readonly t: number;
  readonly rest: Rest;
  /** It ends at the side of what bears it, or goes past the side of a post, and does not lie on it. */
  readonly hung?: boolean;
}

const touches = (gap: number) => gap > -TOUCH.over && gap < TOUCH.under;
const clamp = (t: number, b: Bar) => Math.min(b.run, Math.max(0, t));

/** What was found before, else what `find` finds. */
export function known<K, V>(
  all: { has: (k: K) => boolean; get: (k: K) => V | undefined; set: (k: K, v: V) => unknown },
  key: K,
  find: () => V,
): V {
  if (!all.has(key)) all.set(key, find());
  return all.get(key)!;
}

/** How far inside each of the four sides of a block a place is, mm. */
const sidesOf = ({ min, max }: Pick<Block, 'min' | 'max'>, p: { readonly x: number; readonly y: number }): readonly number[] => [
  p.x - min.x,
  max.x - p.x,
  p.y - min.y,
  max.y - p.y,
];

const placeOn = (b: Bar, s: number) => ({ x: b.at.x + b.dir.x * s, y: b.at.y + b.dir.y * s });
/** Side by side along some of their length. */
export function isNextTo(a: Bar, b: Bar): boolean {
  const from = locate(b, a.at);
  const to = from.t + a.run * Math.sign(a.dir.x * b.dir.x + a.dir.y * b.dir.y);
  const both = Math.min(Math.max(from.t, to), b.run) - Math.max(Math.min(from.t, to), 0);
  return from.off > 1 && from.off < (a.width + b.width) / 2 + SIDE && both > SAME_PLACE;
}

/** Finds what every stick rests on, from where things touch. */
export class Contacts {
  private readonly bars: readonly Bar[];
  private readonly byId: ReadonlyMap<string, Bar | Post>;
  private readonly found = new Map<Bar, readonly Contact[]>();
  private readonly beds = new Map<Bar, Rest | 'stacked' | null>();
  private readonly pairs = new Map<Bar, readonly Bar[]>();
  private readonly feet = new Map<Post, Rest | null>();
  private readonly shares = new Map<Bar, Map<number, readonly Bar[]>>();
  private readonly unders = new Map<Bar | Post, ReadonlySet<Bar | Post>>();

  constructor(readonly bodies: Bodies) {
    this.byId = new Map([...bodies.bars, ...bodies.posts].map((b) => [b.id, b]));
    const bearing = bodies.bars.filter((b) => b.role !== 'batten' && b.role !== 'other');
    // a ridge board between rafters carries nothing unless something holds it up
    this.bars = bearing.filter((b) => b.role !== 'ridge' || this.search(b, bearing).length > 1);
  }

  bar(id: string): Bar | undefined {
    const b = this.byId.get(id);
    return b && 'run' in b ? b : undefined;
  }
  stick(id: string): Bar | Post | undefined {
    return this.byId.get(id);
  }

  /** Lies along what is under it, all the way: `wall` for the plates of a wall, `box` for a block. */
  bed(b: Bar): Rest | 'stacked' | null {
    return known(this.beds, b, () => this.searchBed(b));
  }
  private searchBed(b: Bar): Rest | 'stacked' | null {
    if (this.bodies.floors?.strips.has(b.id)) return { on: 'strip', id: b.id };
    // a short end past the support is held by the rest of the stick
    const free = Math.max(0.1 * b.run, Math.min(0.25 * b.run, 3 * b.height));
    const n = Math.max(1, Math.ceil((b.run - 2 * free) / 400));
    const spots = Array.from({ length: n + 1 }, (_, i) => free + ((b.run - 2 * free) * i) / n);
    const place = (t: number) => ({ x: b.at.x + b.dir.x * t, y: b.at.y + b.dir.y * t });
    // a wall bears wherever one is over it, at its corners too
    const along = this.bars.filter((o) => o !== b && (o.role === 'wall' || isAlong(o, b)));
    // the plates of a wall are pieced together, so each spot may lie on another one
    const lying = spots.map((t) =>
      along.find((o) => {
        const p = locate(o, place(t));
        return within(p.t, o, SIDE) && p.off < (o.width + b.width) / 2 - 10 && touches(under(b, t) - over(o, p.t));
      }),
    );
    const [lower] = lying;
    if (lower && lying.every(Boolean))
      return lying.every((o) => this.isWall(o!) || (o!.role === 'plate' && this.bed(o!) !== null))
        ? { on: 'wall', id: lower.id }
        : 'stacked';
    if (Math.abs(b.slope) > FLAT) return null;
    for (const x of this.bodies.blocks) {
      if (!touches(under(b, 0) - x.max.z)) continue;
      const at = spots.map((t) => sidesOf(x, place(t)));
      // it has to lie along one and the same rail, not reach over the top from one to another
      const railed = [0, 1, 2, 3].some((k) => at.every((d) => d[k]! > -b.width && d[k]! < x.rail.reach && Math.min(...d) > -b.width));
      if (railed) return { on: 'box', id: x.id };
    }
    return null;
  }

  /** Blocks and timbers are a wall by themselves; a plate on studs is the top of one. */
  isWall(b: Bar): boolean {
    if (b.role === 'wall') return true;
    if (b.role !== 'plate') return false;
    return this.bodies.posts.some((p) => {
      const { t, off } = locate(b, p.head);
      return p.role === 'stud' && off < b.width && within(t, b, SIDE) && touches(under(b, t) - p.head.z);
    });
  }

  /** Everything a bar rests on at a point, from its lower end up. */
  below(b: Bar): readonly Contact[] {
    return known(this.found, b, () => this.search(b, this.bars));
  }
  private search(b: Bar, bars: readonly Bar[]): Contact[] {
    const found: Contact[] = [];
    for (const o of bars) {
      const at = o === b ? null : crossing(b, o);
      if (!at || !within(at.t, b, o.width / 2 + SIDE) || !within(at.s, o, b.width / 2 + SIDE)) continue;
      const hung = this.hangs(b, o, at);
      if (hung || touches(under(b, at.t) - over(o, at.s)))
        found.push({
          t: clamp(at.t, b),
          rest: this.isWall(o) ? { on: 'wall', id: o.id } : { on: 'bar', bar: o, s: clamp(at.s, o) },
          ...(hung && { hung }),
        });
    }
    for (const p of this.bodies.posts) {
      const { t, off } = locate(b, p.head);
      const beside = this.bodies.floors && p.role === 'pile' ? Math.max(BESIDE, p.seat / 2) : BESIDE;
      if (off > b.width / 2 + beside || !within(t, b, p.width / 2 + SIDE) || !touches(under(b, t) - p.head.z)) continue;
      found.push({ t: clamp(t, b), rest: p.role === 'pile' ? { on: 'pile', id: p.id } : { on: 'post', post: p } });
    }
    for (const post of this.bodies.posts) {
      const t = this.isJoined(b, post) ? locate(b, post.head).t : null;
      if (t !== null) found.push({ t: clamp(t, b), rest: { on: 'post', post }, hung: true });
    }
    for (const x of this.bodies.blocks)
      for (const k of ['x', 'y'] as const)
        for (const line of [x.min[k], x.max[k]]) {
          if (Math.abs(b.dir[k]) < 0.1) continue;
          const t = (line - b.at[k]) / b.dir[k];
          const other = k === 'x' ? 'y' : 'x';
          const p = b.at[other] + b.dir[other] * t;
          const inside = p > x.min[other] - SIDE && p < x.max[other] + SIDE;
          if (inside && within(t, b, SIDE) && touches(under(b, t) - x.max.z)) found.push({ t: clamp(t, b), rest: { on: 'box', id: x.id } });
        }
    // two things at one place are one support: the first, bars before posts
    const places: Contact[] = [];
    for (const c of found.sort((p, q) => p.t - q.t)) if (!places.length || c.t - places.at(-1)!.t > SAME_PLACE) places.push(c);
    return places;
  }

  /** Whether a level bar, or one side by side with it, is fastened to a post that goes on over it: it lies against its side, or ends there. */
  private isJoined(b: Bar, p: Post): boolean {
    if (!this.bodies.floors || p.role !== 'post' || Math.abs(b.slope) > FLAT || b.role === 'plate') return false;
    if (p.foot.z > under(b, 0) + 5 || p.head.z < over(b, 0) + JOINED.past || !within(locate(b, p.head).t, b, p.width)) return false;
    return this.beside(b).some((x) => {
      const { t, off } = locate(x, p.head);
      const [near, far] = [Math.min(p.width, p.depth) / 2, Math.max(p.width, p.depth) / 2];
      const [aside, on] = [off - x.width / 2, Math.max(-t, t - x.run)];
      const isPast = aside > near - 5 && aside < far + JOINED.gap && on < near;
      const isEnd = on > near - 5 && on < far + JOINED.gap && aside < near;
      return isPast || isEnd;
    });
  }

  /** Whether a level bar ends at the side of another one, which goes past its end. */
  private hangs(b: Bar, o: Bar, { t, s }: { readonly t: number; readonly s: number }): boolean {
    if (!this.bodies.floors || Math.abs(b.slope) > FLAT || Math.abs(o.slope) > FLAT || b.role === 'plate') return false;
    const ends = (t < 1 && t > -o.width) || (t > b.run - 1 && t < b.run + o.width);
    const meet = Math.min(over(b, 0), over(o, 0)) - Math.max(under(b, 0), under(o, 0));
    // it needs the whole side to end at: at a corner only one of the two hangs on the other
    const hasSide = (x: Bar, at: number) => at > b.width / 2 - 5 && at < x.run - b.width / 2 + 5;
    // where one board of several is joined, the next one goes on
    const goesOn = () => this.plies(o, s).some((x) => x !== o && hasSide(x, locate(x, placeOn(o, s)).t));
    return ends && meet > Math.min(b.height, o.height) / 2 && (hasSide(o, s) || goesOn());
  }

  /** The bars side by side with one, itself too, that are there `s` mm along it: they bear together. */
  plies(b: Bar, s: number): readonly Bar[] {
    const beside = this.beside(b);
    if (beside.length < 2) return beside;
    return known(
      known(this.shares, b, () => new Map<number, readonly Bar[]>()),
      s,
      () => beside.filter((o) => o === b || within(locate(o, placeOn(b, s)).t, o, SIDE)),
    );
  }
  /** Bars and posts that a stick gives its load to; not itself. */
  under(x: Bar | Post): ReadonlySet<Bar | Post> {
    return known(this.unders, x, () => {
      const rests = 'run' in x ? this.below(x).map((c) => c.rest) : [this.foot(x)];
      const all = rests.flatMap((r): (Bar | Post)[] => (r?.on === 'bar' ? [...this.plies(r.bar, r.s)] : r?.on === 'post' ? [r.post] : []));
      return new Set(all.filter((o) => o !== x));
    });
  }
  beside(b: Bar): readonly Bar[] {
    return known(this.pairs, b, () => {
      if (!this.bodies.floors || Math.abs(b.slope) > FLAT) return [b];
      const row = [b];
      // a ply may touch the next one only
      for (const x of row)
        for (const o of this.bars)
          if (!row.includes(o) && isAlong(o, x) && Math.abs(o.at.z - x.at.z) < 20 && Math.abs(o.height - x.height) < 1 && isNextTo(o, x))
            row.push(o);
      return row;
    });
  }

  /** What a post stands on; null when it hangs in the air. */
  foot(p: Post): Rest | null {
    return known(this.feet, p, () => this.searchFoot(p));
  }
  private searchFoot(p: Post): Rest | null {
    const pile = this.bodies.posts.find(
      (o) => o.role === 'pile' && Math.hypot(o.head.x - p.foot.x, o.head.y - p.foot.y) < 200 && Math.abs(o.head.z - p.foot.z) < 100,
    );
    if (pile) return { on: 'pile', id: pile.id };
    for (const b of this.bars) {
      const { t, off } = locate(b, p.foot);
      if (off < b.width / 2 + BESIDE && within(t, b, SIDE) && touches(p.foot.z - over(b, t))) return { on: 'bar', bar: b, s: clamp(t, b) };
    }
    const box = this.bodies.blocks.find((x) => touches(p.foot.z - x.max.z) && Math.min(...sidesOf(x, p.foot)) > -SIDE);
    if (box) return { on: Math.min(...sidesOf(box, p.foot)) < box.rail.reach ? 'box' : 'sheet', id: box.id };
    if (p.foot.z < this.bodies.ground(p.foot.x, p.foot.y) + 100) return { on: 'ground', id: p.id };
    const isOver = ({ min, max }: Pick<Block, 'min' | 'max'>) =>
      touches(p.foot.z - max.z) && Math.min(...sidesOf({ min, max }, p.foot)) > -SIDE;
    return this.bodies.slabs?.some(isOver) ? { on: 'slab', id: p.id } : null;
  }
}
