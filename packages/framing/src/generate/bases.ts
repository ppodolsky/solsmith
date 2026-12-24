import { CONTAINER_TYPES, type ContainerType } from '@buildkit/pile-field';
import type { Flat } from '@buildkit/geometry';
import { sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { floorOf } from '../assembly/steps';
import { containerKind, DOORS } from '../materials/iso-container';
import type { Material } from '../materials/materials';
import { boundsOf, itemPoints } from '../model/geometry';
import { groundOf } from '../model/ground';
import type { Box, Footprint, FramingModel, Group, Item } from '../model/model';
import { containerBox, footprintOf, type ContainerHeight } from './container';
import { asMade, poseAt, type PlacedAs, type Standing } from './place';
import { freeSpot } from './start';
import type { HouseSpec } from './walls';

/**
 * What things are built on, beside or under. Roofs and piles go to containers and to what was made
 * as a whole. A terrace goes round anything there is: containers and houses say here what they want
 * of it, and a tank or a wall that somebody drew wants nothing.
 */

type Find = (id: string) => Material | undefined;
type Model = Pick<FramingModel, 'items' | 'groups'>;

/** What something can be built on, beside or under. */
export interface Base {
  /** Id of the container or of the group. */
  readonly key: string;
  readonly name: string;
  /** In the drawing. */
  readonly footprint: Footprint;
  /** In its own axes. */
  readonly standing: Standing;
  readonly isBox?: boolean;
  /** An ISO container: its corner fittings take clamps. */
  readonly clampable?: boolean;
}

function boxBase(b: Box): Base {
  const kind = containerKind(b);
  const { origin: o, size } = b;
  // a container is as long as it is, whichever way it lies
  const standing = kind?.turned
    ? { pose: { mirror: false, turn: 1, by: vec(o.x + size.x, o.y, o.z) } as const, length: size.y, width: size.x }
    : { pose: asMade(o), length: size.x, width: size.y };
  return { key: b.id, name: b.name, isBox: true, footprint: footprintOf(b), standing, clampable: !!kind };
}
/** What was built as a whole and has a top to build on. */
export function groupBase({ id, name, footprint, made }: Group): Base | null {
  if (!footprint) return null;
  const { origin, length, width } = footprint;
  const as = made?.with as { readonly origin?: Vec3; readonly place?: PlacedAs } | undefined;
  const pose = as?.origin && as.place ? poseAt(as.origin, as.place) : asMade(origin);
  const standing = pose.turn % 2 ? { pose, length: width, width: length } : { pose, length, width };
  return { key: id, name, footprint, standing };
}

/** What of a model can carry a roof; things of one name are numbered. */
export function roofBases(model: Model): Base[] {
  const count = new Map<string, number>();
  const boxes = model.items.flatMap((i): Base[] => {
    if (i.kind !== 'box') return [];
    const n = (count.get(i.name) ?? 0) + 1;
    count.set(i.name, n);
    return [{ ...boxBase(i), name: n > 1 ? `${i.name} (${n})` : i.name }];
  });
  return [...boxes, ...model.groups.flatMap((g) => groupBase(g) ?? [])];
}

/** The one container or house that picked things are, or belong to, or were made on, like its roof; null when it is not clear. */
export function baseAmong(model: Model, picked: readonly string[]): Base | null {
  const ids = new Set(picked);
  const groups = new Set(model.items.flatMap((i) => (ids.has(i.id) && i.group ? [i.group] : [])));
  const under = model.groups.flatMap((g) => (groups.has(g.id) && g.made?.with.on ? [g.made.with.on] : []));
  const found = roofBases(model).filter((b) => ids.has(b.key) || groups.has(b.key) || under.includes(b.key));
  return found.length === 1 ? found[0]! : null;
}

/** What a new roof goes on when nobody says: what is picked, else the only thing that has none yet; null when it has to be asked. */
export function nextBase(model: Model, picked: readonly string[]): Base | null {
  const all = roofBases(model);
  const bare = all.filter((b) => !model.groups.some((g) => g.made?.by === 'roof' && g.made.with.on === b.key));
  return baseAmong(model, picked) ?? (all.length === 1 ? all[0]! : bare.length === 1 ? bare[0]! : null);
}

/** What new piles go under when nobody says: what is picked, else the only container that is off the ground with nothing under it. */
export function nextToCarry(model: Pick<FramingModel, 'items' | 'groups' | 'land'>, picked: readonly string[]): Base | null {
  const ground = groundOf(model);
  const heads = model.items.flatMap((i) => (i.kind === 'member' && i.role === 'pile' ? [i.start.z > i.end.z ? i.start : i.end] : []));
  const inAir = roofBases(model).filter(({ isBox, footprint: { origin: o, length, width } }) => {
    const isOver = (p: Vec3) => p.x > o.x && p.x < o.x + length && p.y > o.y && p.y < o.y + width;
    return isBox && o.z > ground(o.x, o.y) + 1 && !heads.some(isOver);
  });
  return baseAmong(model, picked) ?? (inAir.length === 1 ? inAir[0]! : null);
}

/** Containers that could be added to carry a roof. */
export const newBases = (at: Vec3): (Base & { readonly type: ContainerType; readonly height: ContainerHeight })[] =>
  CONTAINER_TYPES.flatMap((type) =>
    (['standard', 'high'] as const).map((height) => ({
      ...boxBase(containerBox(`new:${type}-${height}`, type, height, at)),
      type,
      height,
    })),
  );

/** What a roof goes on, by its key, name or one of `newBases`, with the model it is in: a new container is put in first. */
export function baseFor(
  model: FramingModel,
  find: Find,
  on: string,
  id: () => string,
): { readonly model: FramingModel; readonly base: Base } | null {
  const there = roofBases(model).find((b) => b.key === on || b.name === on);
  if (there) return { model, base: there };
  const spot = freeSpot(model.items, find);
  const fresh = newBases(spot).find((b) => b.key === on);
  if (!fresh) return null;
  const box = containerBox(id(), fresh.type, fresh.height, spot);
  return { model: { ...model, items: [...model.items, box] }, base: boxBase(box) };
}

/** Room over some heights, in the axes of the thing it belongs to. */
export interface Room {
  readonly ring: readonly Flat[];
  readonly from: number;
  readonly to: number;
}
export interface Wants {
  /** Level of the doorstep, over which one goes in, in the drawing. */
  readonly level?: number;
  /** Where its doors swing. */
  readonly free: readonly Room[];
}

/** The things a key stands for: one, or all of a group. */
export const itemsOfBase = ({ items }: Pick<FramingModel, 'items'>, key: string): readonly Item[] =>
  items.filter((i) => i.id === key || i.group === key);

/** A container or a house by its key or name, or anything else by its id or the name of its group. */
export function anyBase(model: Model, find: Find, name: string): Base | undefined {
  const known = roofBases(model).find((b) => b.key === name || b.name === name);
  if (known) return known;
  const group = model.groups.find((g) => g.id === name) ?? model.groups.find((g) => g.name === name);
  const key = group?.id ?? name;
  const b = boundsOf(itemsOfBase(model, key).flatMap((i) => [...itemPoints(i, find)]));
  if (!b) return undefined;
  const { x: length, y: width } = sub(b.max, b.min);
  return {
    key,
    name: group?.name ?? name,
    footprint: { origin: b.min, length, width, top: b.max.z },
    standing: { pose: asMade(b.min), length, width },
  };
}

export function wantsOf(model: Model, find: Find, { key, standing }: Base): Wants {
  const item = model.items.find((i) => i.id === key);
  if (item?.kind === 'box' && containerKind(item)) {
    const { origin: o, size } = item;
    const { length: l, width: w } = standing;
    const { swing } = DOORS;
    const ring = [[l, -swing], [l + swing, -swing], [l + swing, w + swing], [l, w + swing]] as const; // prettier-ignore
    return { level: o.z + DOORS.sill, free: [{ ring, from: DOORS.low, to: size.z }] };
  }
  const made = model.groups.find((g) => g.id === key)?.made;
  if (made?.by === 'house') return { level: floorOf(model.items, key, made.with as unknown as HouseSpec, find), free: [] };
  return { free: [] };
}
