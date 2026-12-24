import { add, dist, lerp, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from './geometry';
import { fittingPoints } from '../materials/iso-container';
import type { Material } from '../materials/materials';
import type { FramingModel, Group, Item, Made, Member, Recipe } from './model';
import { copiedRecipe, isWhole } from './recipes';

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

/** These things and the clamps in the corner fittings of the containers among them, which go wherever those go. A roof keeps its own. */
export function withClamps(model: Pick<FramingModel, 'items' | 'groups'>, ids: ReadonlySet<string>): ReadonlySet<string> {
  const holes = model.items.flatMap((i) => (i.kind === 'box' && ids.has(i.id) ? fittingPoints(i) : []));
  if (!holes.length) return ids;
  const roofs = new Set(model.groups.flatMap((g) => (g.made?.by === 'roof' ? [g.id] : [])));
  const clamps = model.items.filter(
    (i) => i.kind === 'part' && i.part === 'corner-clamp' && !(i.group && roofs.has(i.group)) && holes.some((h) => dist(h, i.at) < 1),
  );
  return new Set([...ids, ...clamps.map((i) => i.id)]);
}

/**
 * `count` copies, each `step` further than the one before. A copy of a whole group is a group of its
 * own; copies of some of its items stand alone.
 */
export function copyItems(
  model: Pick<FramingModel, 'items' | 'groups' | 'recipes'>,
  ids: ReadonlySet<string>,
  step: Vec3,
  count: number,
  newId: () => string,
): Pick<FramingModel, 'items' | 'groups'> & { readonly recipes: readonly Recipe[] } {
  const picked = model.items.filter((i) => ids.has(i.id));
  const whole = model.groups.filter((g) => {
    const own = model.items.filter((i) => i.group === g.id);
    return own.length > 1 && own.every((i) => ids.has(i.id));
  });
  const copies = Array.from({ length: count }, (_, k) => {
    const by = scale(step, k + 1);
    const names = new Map(whole.map(({ id }) => [id, newId()]));
    const items = picked.map((i) => {
      const id = newId();
      names.set(i.id, id);
      return { ...moveItem(i, by), id, group: i.group && names.get(i.group) };
    });
    const groups = whole.map(({ id, name, footprint: f, made }): Group => {
      const again =
        made &&
        renamedMade(
          madeAt(made, (p) => add(p, by)),
          names,
        );
      return {
        id: names.get(id)!,
        name,
        ...(f && { footprint: { ...f, origin: add(f.origin, by), top: f.top + by.z } }),
        ...(again && { made: again }),
      };
    });
    const recipes = (model.recipes ?? []).flatMap((r) => {
      if (!isWhole(model, r, ids)) return [];
      names.set(r.id, newId());
      return [copiedRecipe(r, by, names)];
    });
    return { items, groups, recipes };
  });
  return {
    items: copies.flatMap((c) => c.items),
    groups: copies.flatMap((c) => c.groups),
    recipes: copies.flatMap((c) => c.recipes),
  };
}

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

/** A roof belongs to the one thing it was made on, and so do piles: a copy to the copy of that, if there is one. */
export function renamedMade(made: Made, names: ReadonlyMap<string, string>): Made | undefined {
  const { on, under, ...choice } = made.with;
  const [over, below] = [on, under].map((key) => names.get(String(key)));
  if (on !== undefined && over === undefined) return undefined;
  return { ...made, with: { ...choice, ...(over && { on: over }), ...(below && { under: below }) } };
}

/** The same choices for another place; a roof has none of its own, it is where what it stands on is. */
export function madeAt(made: Made, move: (p: Vec3) => Vec3): Made {
  const { origin } = made.with as { readonly origin?: Vec3 };
  return origin ? { ...made, with: { ...made.with, origin: move(origin) } } : made;
}

/** How many sticks are wanted in a row: so many, so many times more, or one every so many mm. */
export type Spread = { readonly count: number } | { readonly times: number } | { readonly step: number };

interface RowOf {
  readonly items: Member[];
  /** Along the row. */
  readonly dir: Vec3;
}

/** Sticks that stand or lie side by side: of one size, length and direction, their middles in a line. */
function rowsOf(members: readonly Member[]): RowOf[] {
  const middle = (m: Member) => lerp(m.start, m.end, 0.5);
  const kinds = new Map<string, Member[]>();
  for (const m of members) {
    const d = sub(m.end, m.start);
    const l = Math.hypot(d.x, d.y, d.z);
    // a stick drawn from its other end is the same
    const sign = Math.sign(Math.abs(d.x) > 1 ? d.x : Math.abs(d.y) > 1 ? d.y : d.z) || 1;
    const way = [d.x, d.y, d.z].map((v) => Math.round(((v * sign) / l) * 100)).join(' ');
    const key = `${m.role} ${m.material} ${way} ${Math.round(l / 20)}`;
    kinds.set(key, [...(kinds.get(key) ?? []), m]);
  }
  return [...kinds.values()].flatMap((alike) => {
    const d = sub(alike[0]!.end, alike[0]!.start);
    const places = alike.map(middle);
    const size = (k: 'x' | 'y') => Math.max(...places.map((p) => p[k])) - Math.min(...places.map((p) => p[k]));
    // level across the sticks; uprights go along the longer side of their field
    const level = Math.hypot(d.x, d.y);
    const dir = level > 1 ? vec(-d.y / level, d.x / level, 0) : size('x') >= size('y') ? vec(1, 0, 0) : vec(0, 1, 0);
    const lines: { at: Vec3; items: Member[] }[] = [];
    alike.forEach((m, i) => {
      const p = places[i]!;
      const along = p.x * dir.x + p.y * dir.y;
      const at = sub(p, scale(dir, along));
      const line = lines.find((l) => Math.hypot(l.at.x - at.x, l.at.y - at.y, l.at.z - at.z) < 20);
      if (line) line.items.push(m);
      else lines.push({ at, items: [m] });
    });
    return lines.map((l) => ({ items: l.items, dir }));
  });
}

/**
 * Every row of the picked sticks with another number of them, evenly between its first and its last.
 * Rows of one stick stay as they are; null when there is no row at all.
 */
export function spreadItems(items: readonly Item[], ids: ReadonlySet<string>, how: Spread, newId: () => string): Item[] | null {
  const rows = rowsOf(items.filter((i): i is Member => i.kind === 'member' && ids.has(i.id))).filter((r) => r.items.length > 1);
  if (!rows.length) return null;
  const gone = new Set<string>();
  const made: Item[] = [];
  for (const { items: row, dir } of rows) {
    const at = (m: Member) => m.start.x * dir.x + m.start.y * dir.y;
    const sorted = [...row].sort((a, b) => at(a) - at(b));
    const [first, last] = [at(sorted[0]!), at(sorted.at(-1)!)];
    const wanted =
      'count' in how ? how.count : 'times' in how ? sorted.length * how.times : Math.ceil((last - first) / how.step - 1e-6) + 1;
    const n = Math.max(2, Math.round(wanted));
    sorted.forEach((m) => gone.add(m.id));
    for (let i = 0; i < n; i++) {
      const place = first + ((last - first) * i) / (n - 1);
      const near = sorted.reduce((a, b) => (Math.abs(at(b) - place) < Math.abs(at(a) - place) ? b : a));
      // those that were there keep their names as far as they go
      made.push({ ...moveItem(near, scale(dir, place - at(near))), id: sorted[i]?.id ?? newId() });
    }
  }
  return [...items.filter((i) => !gone.has(i.id)), ...made];
}
