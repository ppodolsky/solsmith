import { boundsOf, itemPoints, memberFrame, rollFor } from './geometry';
import type { Material } from './materials';
import type { FramingModel, Item, Member } from './model';
import { turnBy } from './parts';
import { add, lerp, scale, sub, vec, type Vec3 } from './vec3';

/** The item with every point passed through `f`. */
function mapPoints(item: Item, f: (p: Vec3) => Vec3): Item {
  if (item.kind === 'member') return { ...item, start: f(item.start), end: f(item.end) };
  if (item.kind === 'panel') return { ...item, points: item.points.map(f), holes: item.holes.map((h) => h.map(f)) };
  if (item.kind === 'part') return { ...item, at: f(item.at) };
  return { ...item, origin: f(item.origin) };
}

export const moveItem = (item: Item, by: Vec3): Item => mapPoints(item, (p) => add(p, by));

export const moveItems = (items: readonly Item[], ids: ReadonlySet<string>, by: Vec3): Item[] =>
  items.map((i) => (ids.has(i.id) ? moveItem(i, by) : i));

/** The item with everything made together with it: a whole roof, a whole house. */
export function madeTogether(items: readonly Item[], id: string): string[] {
  const group = items.find((i) => i.id === id)?.group;
  return group ? items.filter((i) => i.group === group).map((i) => i.id) : [id];
}

/**
 * `count` copies, each `step` further than the one before. A copy of a whole group is a group of its
 * own; copies of some of its items stand alone.
 */
export function copyItems(
  model: Pick<FramingModel, 'items' | 'groups'>,
  ids: ReadonlySet<string>,
  step: Vec3,
  count: number,
  newId: () => string,
): Pick<FramingModel, 'items' | 'groups'> {
  const picked = model.items.filter((i) => ids.has(i.id));
  const whole = model.groups.filter((g) => {
    const own = model.items.filter((i) => i.group === g.id);
    return own.length > 1 && own.every((i) => ids.has(i.id));
  });
  const copies = Array.from({ length: count }, (_, k) => {
    const by = scale(step, k + 1);
    const groups = new Map(
      whole.map(({ id, name, footprint: f }) => [
        id,
        { id: newId(), name, ...(f && { footprint: { ...f, origin: add(f.origin, by), top: f.top + by.z } }) },
      ]),
    );
    const items = picked.map((i) => ({ ...moveItem(i, by), id: newId(), group: i.group && groups.get(i.group)?.id }));
    return { items, groups: [...groups.values()] };
  });
  return { items: copies.flatMap((c) => c.items), groups: copies.flatMap((c) => c.groups) };
}

/** A quarter turn of a point about the vertical through `pivot`. */
export const turnAbout =
  (pivot: Vec3) =>
  (p: Vec3): Vec3 =>
    vec(pivot.x - (p.y - pivot.y), pivot.y + (p.x - pivot.x), p.z);

/** Turns items by 90° about the vertical through `pivot`. */
export function quarterTurn(items: readonly Item[], ids: ReadonlySet<string>, pivot: Vec3): Item[] {
  const turn = turnAbout(pivot);
  return items.map((i) => {
    if (!ids.has(i.id)) return i;
    if (i.kind === 'box') {
      const corner = turn(add(i.origin, vec(0, i.size.y, 0)));
      return { ...i, origin: { ...corner, z: i.origin.z }, size: vec(i.size.y, i.size.x, i.size.z) };
    }
    if (i.kind === 'part') return { ...i, at: turn(i.at), turn: turnBy(i.turn, 1) };
    const moved = mapPoints(i, turn);
    if (moved.kind !== 'member' || i.kind !== 'member') return moved;
    // upright sticks have no level reference of their own, so their section has to be turned along
    const up = memberFrame(i).up;
    return { ...moved, roll: tidy(rollFor(sub(moved.end, moved.start), vec(-up.y, up.x, up.z))) };
  });
}

const tidy = (deg: number) => {
  const r = Math.round(deg * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};

/** Cuts a member in two at `t` (0–1) of its length, square. */
export function splitMember(m: Member, t: number, newId: () => string): [Member, Member] {
  const p = lerp(m.start, m.end, t);
  return [
    { ...m, end: p, cutEnd: 0 },
    { ...m, id: newId(), start: p, cutStart: 0 },
  ];
}

/** Stretches a member to a length, keeping its start. */
export function withLength(m: Member, length: number): Member {
  const d = sub(m.end, m.start);
  const l = Math.hypot(d.x, d.y, d.z);
  return l > 0 && length > 0 ? { ...m, end: add(m.start, scale(d, length / l)) } : m;
}

/** Lowest corner of the items, a handy pivot and drop point. */
export function lowestCorner(items: readonly Item[], find: (id: string) => Material | undefined): Vec3 | null {
  return boundsOf(items.flatMap((i) => [...itemPoints(i, find)]))?.min ?? null;
}

/**
 * Groups whose items all moved by the same `move` take their footprint along, so that a roof can
 * still find the house. `move` maps a point; a quarter turn swaps length and width.
 */
export function carryFootprints(
  model: FramingModel,
  ids: ReadonlySet<string>,
  move: (corner: Vec3) => Vec3,
  turned = false,
): FramingModel['groups'] {
  return model.groups.map((g) => {
    if (!g.footprint || !model.items.every((i) => i.group !== g.id || ids.has(i.id))) return g;
    const { origin, length, width, top } = g.footprint;
    const corner = move(turned ? add(origin, vec(0, width, 0)) : origin);
    const size = turned ? { length: width, width: length } : { length, width };
    return { ...g, footprint: { ...size, origin: corner, top: top + corner.z - origin.z } };
  });
}
