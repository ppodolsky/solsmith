import type { OwnWeight } from '@buildkit/norms';
import { axis, crossing, G, isAlong, locate, over, under, within, type Bar, type Contacts, type Flow } from '@buildkit/physics';
import { boundsOf, isUpright, itemPoints } from '../model/geometry';
import type { FramingModel, Item, Role } from '../model/model';
import { itemMass } from '../materials/weight';
import { FULL_STUD } from './assumed';
import { barsOf, sticksOf, type Find } from './bodies';
import { solidsOf } from './solid';

/** Walls that stand on a floor: they bring what lies on them, and themselves, to its joists and rims. */
type Part = Pick<FramingModel, 'items'>;

export interface Standing {
  /** What is at its foot, and everything a load can lie on over that. */
  readonly foot: Bar;
  readonly tops: ReadonlySet<string>;
  /** Places along the foot where the load goes down, mm, and what bears it there, with their shares. */
  readonly places: readonly { readonly at: number; readonly on: readonly Seat[] }[];
  /** kN. */
  readonly weight: OwnWeight;
}
interface Seat {
  readonly id: string;
  readonly at: number;
  readonly share: number;
}

const SAME_LEVEL = 50; // mm
/** The boards of a floor between a wall and its joists, mm at most. */
const BOARDS = 60;
/** Between places looked at in a wall without studs, mm. */
const EVERY = 400;
/** From the middle of a wall to the outer face of its layers, mm at most. */
const THICK = 500;
/** Joists further apart than this do not share a wall between them, mm. */
const BETWEEN = 1300;

const inLine = (a: Bar, b: Bar) => isAlong(a, b) && locate(a, b.at).off < 200;
/** Where a bar begins and ends along another one that runs the same way. */
const reach = (line: Bar, b: Bar): readonly [number, number] => {
  const t = locate(line, b.at).t;
  const far = t + b.run * Math.sign(b.dir.x * line.dir.x + b.dir.y * line.dir.y);
  return [Math.min(t, far), Math.max(t, far)];
};

/** Feet of walls with where the load comes down in each: at whole studs, or all along a wall of blocks and timbers. */
function feetOf(model: Part, find: Find): { foot: Bar; at: readonly number[]; tops: ReadonlySet<string> }[] {
  const plates = barsOf(model, find, (m) => m.role === 'plate');
  const studs = sticksOf(model, find)
    .filter((s) => s.m.role === 'stud' && isUpright(s.m))
    .map(({ m }) => ({ foot: m.start.z < m.end.z ? m.start : m.end, length: Math.abs(m.end.z - m.start.z) }));
  const longest = Math.max(0, ...studs.map((s) => s.length));
  const whole = studs.filter((s) => s.length >= FULL_STUD * longest);
  const framed = lines(plates).flatMap((all) =>
    levels(all).flatMap((level) => {
      const foot = level[0]!;
      const at = whole.flatMap(({ foot: p }) => {
        const { t, off } = locate(foot, p);
        const stands = off < foot.width && Math.abs(p.z - over(foot, 0)) < SAME_LEVEL && level.some((b) => within(locate(b, p).t, b, 1));
        return stands ? [t] : [];
      });
      return at.length ? [{ foot, at, tops: idsOver(all, foot) }] : [];
    }),
  );
  const solid = lines(solidsOf(model, find).map((s) => s.bar)).map((all) => {
    const level = levels(all)[0]!;
    const foot = level[0]!;
    const at = level.flatMap((b) => {
      const [from, to] = reach(foot, b);
      const n = Math.max(1, Math.ceil((to - from) / EVERY));
      return Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);
    });
    return { foot, at, tops: idsOver(all, foot) };
  });
  return [...framed, ...solid].map((w) => ({ ...w, at: [...w.at].sort((a, b) => a - b) }));
}
const idsOver = (all: readonly Bar[], foot: Bar) => new Set(all.filter((b) => axis(b, 0) > axis(foot, 0) - SAME_LEVEL).map((b) => b.id));

function lines(bars: readonly Bar[]): Bar[][] {
  const found: Bar[][] = [];
  for (const b of bars) {
    const line = found.find((l) => inLine(l[0]!, b) && l.some((o) => nextTo(o, b)));
    if (line) line.push(b);
    else found.push([b]);
  }
  return found;
}
/** Of one house: not in line by chance with something far away. */
const nextTo = (a: Bar, b: Bar) => {
  const [from, to] = reach(a, b);
  return from < a.run + 5000 && to > -5000;
};
/** Bars at one height, the lowest first. */
function levels(bars: readonly Bar[]): Bar[][] {
  const found: Bar[][] = [];
  for (const b of [...bars].sort((p, q) => axis(p, 0) - axis(q, 0))) {
    const last = found.at(-1);
    if (last && axis(b, 0) - axis(last[0]!, 0) < SAME_LEVEL / 2) last.push(b);
    else found.push([b]);
  }
  return found;
}

/** What of a floor bears a place of a wall: the joist or rim along under it, else the two that it is between. */
function seatsUnder(contacts: Contacts, foot: Bar, at: number): readonly Seat[] {
  const [x, y] = [foot.at.x + foot.dir.x * at, foot.at.y + foot.dir.y * at];
  const level = under(foot, 0);
  const near = contacts.bodies.bars.flatMap((b) => {
    const gap = level - over(b, 0);
    if (b.role !== 'bearer' || Math.abs(b.slope) > 0.02 || gap < -10 || gap > BOARDS) return [];
    const { t, off } = locate(b, { x, y });
    return within(t, b, foot.width / 2 + b.width) ? [{ b, t: Math.min(b.run, Math.max(0, t)), off }] : [];
  });
  const alongside = near.filter(({ b, off }) => isAlong(b, foot) && off < (foot.width + b.width) / 2 - 1);
  const [first] = alongside.sort((p, q) => p.off - q.off);
  if (first) return [{ id: first.b.id, at: first.t, share: 1 }];
  // on the side that is left of a joist, and on the other one
  const sided = near.map((n) => ({ ...n, side: (x - n.b.at.x) * -n.b.dir.y + (y - n.b.at.y) * n.b.dir.x }));
  const signed = sided.map((n) => ({ ...n, side: n.b.dir.x + n.b.dir.y < 0 ? -n.side : n.side }));
  const closest = (list: typeof signed) => list.sort((p, q) => p.off - q.off)[0];
  const [a, b] = [closest(signed.filter((n) => n.side >= 0)), closest(signed.filter((n) => n.side < 0))];
  const only = a && b ? (a.off + b.off > BETWEEN ? (a.off < b.off ? a : b) : null) : (a ?? b);
  if (only) return only.off < BETWEEN / 2 ? [{ id: only.b.id, at: only.t, share: 1 }] : [];
  if (!a || !b) return [];
  const all = a.off + b.off;
  return [
    { id: a.b.id, at: a.t, share: b.off / all },
    { id: b.b.id, at: b.t, share: a.off / all },
  ];
}

const NOT_OF_WALLS: readonly Role[] = ['joist', 'beam', 'rafter', 'batten', 'counterBatten', 'tie', 'ridge', 'fascia', 'pile', 'post'];

/** Walls with something of a floor under them. */
export function standingOn(model: Part, find: Find, contacts: Contacts): Standing[] {
  const feet = feetOf(model, find).flatMap((w) => {
    const places = w.at.map((at) => ({ at, on: seatsUnder(contacts, w.foot, at) })).filter((p) => p.on.length);
    return places.length ? [{ ...w, places, weight: { steel: 0, wood: 0, other: 0 } }] : [];
  });
  if (!feet.length) return [];
  const level = (i: Item) => i.kind === 'panel' && Math.max(...i.points.map((p) => p.z)) - Math.min(...i.points.map((p) => p.z)) < 300;
  for (const i of model.items) {
    if ((i.kind !== 'member' && i.kind !== 'panel') || level(i) || (i.kind === 'member' && NOT_OF_WALLS.includes(i.role))) continue;
    const { min, max } = boundsOf(itemPoints(i, find))!;
    const at = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
    const loads = feet.flatMap((w) => {
      const { t, off } = locate(w.foot, at);
      const [from, to] = [w.at[0]! - THICK, w.at.at(-1)! + THICK];
      return off < THICK && t > from && t < to && at.z > under(w.foot, 0) - 1 ? [{ w, off, far: at.z - axis(w.foot, 0) }] : [];
    });
    const own = loads.sort((a, b) => a.off - b.off || a.far - b.far)[0];
    if (!own) continue;
    const kg = itemMass(i, find);
    for (const k of ['steel', 'wood', 'other'] as const) own.w.weight[k] += (kg[k] * G) / 1000;
  }
  return feet;
}

/** Where N come down that press on a wall at a place along it: at the two next places, by the lever. */
export function throughWall({ places }: Standing, at: number, force: number): { readonly seat: Seat; readonly force: number }[] {
  const next = places.findIndex((p) => p.at >= at);
  const [a, b] = [places[next === -1 ? places.length - 1 : Math.max(0, next - 1)]!, places[next === -1 ? places.length - 1 : next]!];
  const part = b.at > a.at ? Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))) : 0;
  return [
    ...a.on.map((seat) => ({ seat, force: force * (1 - part) * seat.share })),
    ...(part ? b.on.map((seat) => ({ seat, force: force * part * seat.share })) : []),
  ];
}
/** The same for N spread all along it. */
export function alongWall(w: Standing, force: number): { readonly seat: Seat; readonly force: number }[] {
  const at = w.places.map((p) => p.at);
  if (at.length === 1) return throughWall(w, at[0]!, force);
  const edge = (i: number) => (i <= 0 ? at[0]! : i >= at.length ? at.at(-1)! : (at[i - 1]! + at[i]!) / 2);
  const all = at.at(-1)! - at[0]!;
  return w.places.flatMap((p, i) => p.on.map((seat) => ({ seat, force: (force * (edge(i + 1) - edge(i)) * seat.share) / all })));
}

/** What a flow brings to walls that stand on something: which wall, where, mm along its foot, and N. */
export function comesTo(walls: readonly Standing[], contacts: Contacts, flow: Flow): { w: Standing; at: number | null; force: number }[] {
  return flow.meetings.flatMap(({ on, upper, lower, force }) => {
    if (on !== 'wall') return [];
    const top = contacts.bar(lower);
    const all = walls.filter((o) => o.tops.has(lower));
    // of two storeys the upper one
    const w = all.sort((a, b) => axis(b.foot, 0) - axis(a.foot, 0))[0];
    if (!w || !top) return [];
    const stick = contacts.stick(upper);
    if (stick && 'foot' in stick) return [{ w, at: locate(w.foot, stick.foot).t, force }];
    // what lies along a wall brings its load all along
    const at = stick && !isAlong(stick, w.foot) ? crossing(w.foot, stick) : null;
    return [{ w, at: at?.t ?? null, force }];
  });
}
