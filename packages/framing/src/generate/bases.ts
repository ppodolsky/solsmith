import type { Flat } from '@buildkit/geometry';
import { sub } from '@buildkit/geometry/vec3';
import { floorOf } from '../assembly/steps';
import { containerKind, DOORS } from '../materials/iso-container';
import type { Material } from '../materials/materials';
import { boundsOf, itemPoints } from '../model/geometry';
import type { FramingModel, Item } from '../model/model';
import { asMade } from './place';
import { roofBases, type RoofBase } from './start';
import type { HouseSpec } from './walls';

/**
 * What can have something built beside or round it: whatever there is. Containers and houses say what
 * they want of it here; anything else, such as a tank or a wall that somebody drew, wants nothing.
 */

type Find = (id: string) => Material | undefined;
type Model = Pick<FramingModel, 'items' | 'groups'>;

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
export function baseNamed(model: Model, find: Find, name: string): RoofBase | undefined {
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

export function wantsOf(model: Model, find: Find, { key, standing }: RoofBase): Wants {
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
