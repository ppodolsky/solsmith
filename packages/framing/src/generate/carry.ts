import { lerp, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import { boundsOf, itemPoints } from '../model/geometry';
import type { Footprint, FramingModel, Group, Made, Recipe } from '../model/model';
import { isMadeOn, isWhole, poseWith } from '../model/recipes';
import { after, facingAbout, posedItem, posedPlan, undone, type Facing, type Pose } from '../model/pose';
import { choicesAt, facingOf, placeOn, poseAt, standingOn, type PlacedAs } from './place';
import { withClamps } from '../model/edit';
import { baseNamed } from './bases';
import { baseAmong } from './start';

/** Moving, turning and mirroring: one way for whatever there is, made as a whole or not. */

type Model = Pick<FramingModel, 'items' | 'groups' | 'recipes'>;
type Find = (id: string) => Material | undefined;

const groupsIn = (model: Model, ids: ReadonlySet<string>): ReadonlySet<string> => {
  const left = new Set(model.items.flatMap((i) => (i.group && !ids.has(i.id) ? [i.group] : [])));
  return new Set(model.items.flatMap((i) => (i.group && !left.has(i.group) ? [i.group] : [])));
};
/** What a roof or a terrace round something was made on, by its key. */
const madeOn = ({ made }: Pick<Group, 'made'>): string | undefined => made?.with.on as string | undefined;
/** What it was made for, on it, beside it or under it. */
const madeFor = (g: Pick<Group, 'made'>): string | undefined => madeOn(g) ?? (g.made?.with.under as string | undefined);

/** These things, and what was made for them: a roof and piles go wherever their house or container goes. */
function withLoad(model: Model, ids: ReadonlySet<string>): ReadonlySet<string> {
  const whole = groupsIn(model, ids);
  const on = new Set(model.groups.flatMap((g) => (ids.has(madeFor(g) ?? '') || whole.has(madeFor(g) ?? '') ? [g.id] : [])));
  if (!on.size) return ids;
  return new Set([...ids, ...model.items.flatMap((i) => (i.group && on.has(i.group) ? [i.id] : []))]);
}

/** All that goes along with things: what was made for them, and the clamps in the corner fittings of containers. */
export const withAll = (model: Model, ids: ReadonlySet<string>): ReadonlySet<string> =>
  withClamps(model, withLoad(model, withClamps(model, ids)));

interface Chosen {
  readonly origin?: Vec3;
  readonly place?: PlacedAs;
}
const withPlace = ({ by, with: { place: _, ...choice } }: Made, now: Chosen): Made => ({ by, with: { ...choice, ...now } });

/** Without what only means something for a house that knows its front. */
const plainOf = ({ origin, length, width, top }: Footprint): Footprint => ({ origin, length, width, top });

/**
 * The things where a pose takes them. What was made as a whole knows its new place, and stands there
 * when it is made again. `isLoose`: as it was before version 9, when a roof went back to where it was
 * made, and what was turned could not be made again.
 */
export function carried(model: Model, ids: ReadonlySet<string>, move: Pose, find: Find, isLoose = false): Model {
  const items = model.items.map((i) => (ids.has(i.id) ? posedItem(i, move, find) : i));
  const whole = groupsIn(model, ids);
  /** What stands by itself, by its new origin. */
  const moved = (made: Made): Made => {
    const { origin, place } = made.with as Chosen;
    return origin ? withPlace(made, choicesAt(after(move, poseAt(origin, place)))) : made;
  };
  const stood = model.groups.map((g): Group => {
    if (!whole.has(g.id)) return g;
    const { made, footprint, ...rest } = g;
    const now = made && moved(made);
    const isForgotten = isLoose && move.turn > 0;
    const plan = footprint && isForgotten ? plainOf(footprint) : footprint;
    return { ...rest, ...(plan && { footprint: posedPlan(move, plan) }), ...(now && !isForgotten && { made: now }) };
  });
  if (isLoose) return { items, groups: stood };
  const stand = { items, groups: stood };
  /** What is on something, as seen from that. */
  const movedOn = <G extends Pick<Group, 'made'>>(g: G): G => {
    const on = madeOn(g);
    const [from, to] = [model, stand].map((m) => (on === undefined ? undefined : baseNamed(m, find, on)?.standing));
    if (!from || !to) return g;
    const place = placeOn(to, after(move, standingOn(from, g.made!.with.place as PlacedAs | undefined)));
    return { ...g, made: withPlace(g.made!, place ? { place } : {}) };
  };
  const groups = stood.map((g) => (whole.has(g.id) ? movedOn(g) : g));
  if (!model.recipes) return { items, groups };
  const keys = new Set([...ids, ...whole]);
  const recipes = model.recipes.map((r): Recipe => {
    if (!isWhole(model, r, ids)) return r;
    const { made } = r;
    return {
      ...r,
      ...(!isMadeOn(r, keys) && { pose: poseWith(r, move) }),
      made: {
        items: made.items.map((i) => posedItem(i, move, find)),
        groups: made.groups.map((g) => movedOn(g.made ? { ...g, made: moved(g.made) } : g)),
      },
    };
  });
  return { items, groups, recipes };
}

/** Which two sides change places in a mirror. */
export const MIRRORS = ['frontBack', 'leftRight'] as const;
export type Mirror = (typeof MIRRORS)[number];
const MIRRORED: Readonly<Record<Mirror, Facing>> = { frontBack: { mirror: true, turn: 0 }, leftRight: { mirror: true, turn: 2 } };

/**
 * A mirror for things, in the middle of them. Front, back, left and right are those of the house, the
 * container or whatever else was made as a whole, and a roof has the middle of what it is on, so it
 * comes to the other side of that; for anything else they are those of the drawing.
 */
export function mirrorOf(model: Model, ids: ReadonlySet<string>, way: Mirror, find: Find): Pose | null {
  const { facing, at } = axesOf(model, ids, find);
  if (!at) return null;
  const own: Pose = { ...facing, by: ZERO };
  return facingAbout(at, after(own, after({ ...MIRRORED[way], by: ZERO }, undone(own))));
}

function axesOf(model: Model, ids: ReadonlySet<string>, find: Find): { readonly facing: Facing; readonly at: Vec3 | null } {
  const whole = groupsIn(model, ids);
  const base = baseAmong(model, [...ids]);
  const isOn = (key: string, group: string | undefined, id: string) =>
    id === key || (!!group && whole.has(group) && (group === key || model.groups.some((g) => g.id === group && madeOn(g) === key)));
  const picked = model.items.filter((i) => ids.has(i.id));
  if (base && picked.every((i) => i.kind === 'part' || isOn(base.key, i.group, i.id))) {
    const { origin, length, width } = base.footprint;
    return { facing: base.standing.pose, at: vec(origin.x + length / 2, origin.y + width / 2, 0) };
  }
  const b = boundsOf(picked.flatMap((i) => [...itemPoints(i, find)]));
  const [only, ...others] = new Set(picked.map((i) => i.group));
  const made = only && !others.length && whole.has(only) ? model.groups.find((g) => g.id === only)?.made : undefined;
  return { facing: facingOf(made?.with.place as PlacedAs | undefined), at: b && lerp(b.min, b.max, 0.5) };
}
