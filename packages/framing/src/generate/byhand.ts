import { add, dist, lerp, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import { boundsOf } from '../model/geometry';
import type { Item, Member, Panel, Part } from '../model/model';
import { posedItem, undone, type Pose } from '../model/pose';

/**
 * What somebody changed by hand in something that was made: the difference between what is there and
 * what its choices make. When it is made again with other choices, the same is done to the pieces that
 * come in place of those. Nothing has to be kept for it, whatever was done and in whichever way.
 */

type Find = (id: string) => Material | undefined;
/** Things of one group, and how they stand in the drawing. */
export interface Stood {
  readonly items: readonly Item[];
  readonly pose: Pose;
}
interface Change {
  readonly was: Item;
  /** Null for what was taken away. */
  readonly now: Item | null;
}
export interface ByHand {
  readonly changes: readonly Change[];
  /** What was not made at all, such as the other half of a stick that was cut in two. */
  readonly more: readonly Item[];
}

const DUST = 0.01; // mm and °
/** Further from its place than this a piece is another one, mm: about a step of rafters or studs. */
const NEAR = 700;

const pointsOf = (i: Item): readonly Vec3[] => {
  if (i.kind === 'member') return [i.start, i.end];
  if (i.kind === 'panel') return [...i.points, ...i.holes.flat()];
  return i.kind === 'part' ? [i.at] : [i.origin, add(i.origin, i.size)];
};
const middleOf = (i: Item): Vec3 => {
  const { min, max } = boundsOf(pointsOf(i))!;
  return lerp(min, max, 0.5);
};
const isThere = (a: Item, b: Item): boolean => {
  const [p, q] = [pointsOf(a), pointsOf(b)];
  return p.length === q.length && p.every((x, k) => dist(x, q[k]!) < DUST);
};
const PLACE = ['start', 'end', 'points', 'holes', 'at', 'origin', 'size'];
/** Everything about a thing but where it is and what it is called. */
const plainOf = (i: Item): Readonly<Record<string, unknown>> => {
  const { id: _, group: __, ...own } = i as unknown as Record<string, unknown>;
  return Object.fromEntries(Object.entries(own).filter(([k]) => !PLACE.includes(k)));
};
const isSame = (a: unknown, b: unknown) =>
  a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(((((a - b) % 360) + 540) % 360) - 180) < DUST);
/** Fields that are not as they were. */
const changedIn = (was: Item, now: Item): readonly string[] => {
  const [a, b] = [plainOf(was), plainOf(now)];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !isSame(a[k], b[k]));
};

/**
 * What is different from what was made; none when so much is that it was made in another way. `isSure`:
 * that it was not, whatever is different.
 */
export function byHand(made: readonly Item[], now: readonly Item[], isSure = false): ByHand {
  const there = new Map(now.map((i) => [i.id, i]));
  const changes = made.flatMap((was): Change[] => {
    const own = there.get(was.id) ?? null;
    return own?.kind === was.kind && isThere(was, own) && !changedIn(was, own).length ? [] : [{ was, now: own }];
  });
  const known = new Set(made.map((i) => i.id));
  const isMoved = changes.filter(({ was, now: n }) => !n || !isThere(was, n)).length;
  if (!isSure && isMoved > made.length / 2) return { changes: [], more: [] };
  return { changes, more: now.filter((i) => !known.has(i.id)) };
}
export const countOf = ({ changes, more }: ByHand): number => changes.length + more.length;

/** Pieces that do the same. */
const lotOf = (i: Item) => (i.kind === 'member' || i.kind === 'panel' ? `${i.kind} ${i.role}` : i.kind === 'part' ? i.part : i.kind);
const inLots = (items: readonly Item[]) => {
  const lots = new Map<string, Item[]>();
  for (const i of items) lots.set(lotOf(i), [...(lots.get(lotOf(i)) ?? []), i]);
  return lots;
};

/** What a made thing comes to when it is made again with other choices, with what was changed by hand in it. */
export function withByHand(
  { changes, more }: ByHand,
  before: Stood,
  after: Stood,
  find: Find,
): { readonly items: readonly Item[]; readonly lost: number } {
  if (!changes.length && !more.length) return { items: after.items, lost: 0 };
  const own = ({ pose }: Stood) => {
    const back = undone(pose);
    return (i: Item) => posedItem(i, back, find);
  };
  const [ownBefore, ownAfter] = [own(before), own(after)];
  const [old, next] = [before.items.map(ownBefore), after.items.map(ownAfter)].map(inLots) as [Map<string, Item[]>, Map<string, Item[]>];
  const out = new Map<string, Item | null>();
  const nowOf = (i: Item) => {
    const said = out.get(i.id);
    return said === undefined ? i : said;
  };
  const byId = new Map(changes.map((c) => [c.was.id, c]));
  const added: Item[] = [];
  const rest: { readonly was: Item; readonly now: Item | null }[] = [];
  let lost = 0;

  for (const [lot, items] of old) {
    const still = items.flatMap((was) => byId.get(was.id) ?? []);
    if (!still.length) continue;
    // the same done to all of them is done to all there are now, however many
    const same = still.length === items.length && items.length > 1 ? sameInAll(still) : null;
    if (same) for (const i of next.get(lot) ?? []) out.set(i.id, patched(i, still[0]!.was, still[0]!.now!, same));
    else rest.push(...still.map(({ was, now }) => ({ was: ownBefore(was), now: now && ownBefore(now) })));
  }
  const spot = new Spots(old, next);
  for (const { was, now } of rest) {
    const at = spot.of(was);
    const to = at && nowOf(at);
    const put = to && (now ? redone(to, was, now) : null);
    if (!to || put === undefined) lost++;
    else out.set(at.id, put);
  }
  for (const item of more.map(ownBefore)) {
    // it goes along with the piece it was next to
    const by = nearest(item, old.get(lotOf(item)) ?? []);
    const at = by && spot.of(by);
    if (by && at) added.push(movedBy(item, sub(middleOf(at), middleOf(by))));
    else lost++;
  }
  const drawn = (i: Item) => posedItem(i, after.pose, find);
  const items = after.items.flatMap((i) => {
    const mine = out.get(i.id);
    return mine === undefined ? [i] : mine ? [{ ...drawn(mine), id: i.id, group: i.group }] : [];
  });
  const group = after.items[0]?.group;
  return { items: [...items, ...added.map((i) => ({ ...drawn(i), group }))], lost };
}

function nearest(item: Item, among: readonly Item[]): Item | null {
  const at = middleOf(item);
  return among.reduce<Item | null>((a, b) => (a && dist(middleOf(a), at) <= dist(middleOf(b), at) ? a : b), null);
}

/** Which piece comes in place of which: of as many, the one in its turn; else the one at the same place in its lot. */
class Spots {
  private readonly old: ReadonlyMap<string, readonly Item[]>;
  private readonly next: ReadonlyMap<string, readonly Item[]>;
  constructor(old: ReadonlyMap<string, readonly Item[]>, next: ReadonlyMap<string, readonly Item[]>) {
    this.old = old;
    this.next = next;
  }
  of(was: Item): Item | null {
    const [then, now] = [this.old, this.next].map((m) => m.get(lotOf(was)) ?? []) as [readonly Item[], readonly Item[]];
    if (then.length === now.length) return now[then.findIndex((i) => i.id === was.id)] ?? null;
    if (!now.length) return null;
    const [a, b] = [then, now].map((l) => boundsOf(l.map(middleOf))!) as [Bounds, Bounds];
    const m = middleOf(was);
    const along = (k: 'x' | 'y' | 'z') => {
      const size = a.max[k] - a.min[k];
      return b.min[k] + (size > DUST ? (m[k] - a.min[k]) / size : 0.5) * (b.max[k] - b.min[k]);
    };
    const at = vec(along('x'), along('y'), along('z'));
    const found = now.reduce((p, q) => (dist(middleOf(p), at) <= dist(middleOf(q), at) ? p : q));
    return dist(middleOf(found), at) < NEAR ? found : null;
  }
}
type Bounds = NonNullable<ReturnType<typeof boundsOf>>;

/** The fields that were changed in all of them to the same, and nothing else about them; null when it is not so. */
function sameInAll(changes: readonly Change[]): readonly string[] | null {
  const [first] = changes;
  if (!first?.now) return null;
  const fields = changedIn(first.was, first.now);
  const told = JSON.stringify(fields.map((k) => plainOf(first.now!)[k]));
  const isAlike = ({ was, now }: Change) =>
    now && isThere(was, now) && JSON.stringify(changedIn(was, now).map((k) => plainOf(now)[k])) === told;
  return changes.every(isAlike) ? fields : null;
}
/** With these fields as they were made by hand, but for what the choices say anew. */
function patched(to: Item, was: Item, now: Item, fields: readonly string[]): Item {
  const [a, b, c] = [plainOf(was), plainOf(now), plainOf(to)];
  const own = fields.filter((k) => isSame(a[k], c[k]));
  return Object.fromEntries(
    Object.entries({ ...to, ...Object.fromEntries(own.map((k) => [k, b[k]])) }).filter(([, v]) => v !== undefined),
  ) as unknown as Item;
}

/** The same done to a piece as was done to another; undefined when it cannot be. */
function redone(to: Item, was: Item, now: Item): Item | undefined {
  if (to.kind !== was.kind || now.kind !== was.kind) return undefined;
  const next = patched(to, was, now, changedIn(was, now));
  if (isThere(was, now)) return next;
  const [a, b, c] = [was, now, to].map(pointsOf) as [readonly Vec3[], readonly Vec3[], readonly Vec3[]];
  if (a.length !== c.length || b.length !== a.length) return isMovedAs(to, was) ? withPoints(next, now) : undefined;
  return withPoints(next, null, c.map((p, k) => add(p, sub(b[k]!, a[k]!)))); // prettier-ignore
}
/** Whether a surface came out as it was, so that its new outline still fits. */
const isMovedAs = (to: Item, was: Item) => isThere(to, was);

function withPoints(i: Item, from: Item | null, points: readonly Vec3[] = []): Item {
  switch (i.kind) {
    case 'member':
      return { ...i, start: points[0]!, end: points[1]! } satisfies Member;
    case 'panel': {
      if (from?.kind === 'panel') return { ...i, points: from.points, holes: from.holes } satisfies Panel;
      let at = i.points.length;
      return { ...i, points: points.slice(0, at), holes: i.holes.map((h) => points.slice(at, (at += h.length))) } satisfies Panel;
    }
    case 'part':
      return { ...i, at: points[0]! } satisfies Part;
    case 'box':
      return { ...i, origin: points[0]!, size: sub(points[1]!, points[0]!) };
  }
}
const movedBy = (i: Item, by: Vec3): Item => {
  const move = (p: Vec3) => add(p, by);
  return withPoints(i, i.kind === 'panel' ? { ...i, points: i.points.map(move), holes: i.holes.map((h) => h.map(move)) } : null, pointsOf(i).map(move)); // prettier-ignore
};
