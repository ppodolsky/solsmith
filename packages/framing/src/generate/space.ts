import { DOORS, WALL_DEPTH } from '../materials/iso-container';
import type { Material } from '../materials/materials';
import { levelsOf } from '../heat/envelope';
import { boundsOf, itemPoints } from '../model/geometry';
import type { FramingModel, Item, Member, Panel, Role } from '../model/model';
import { levelsAt } from '../model/pass';
import { posedItem, undone, type Pose } from '../model/pose';
import { itemsOfBase, type Base } from './bases';
import { coatsThickness } from './coats';
import type { HouseSpec } from './walls';

/** The room in a house or a container that ducts and vents are laid in, in axes of its own: X along its front, Y to its back. mm. */
export interface Space {
  readonly key: string;
  readonly pose: Pose;
  readonly length: number;
  readonly width: number;
  readonly isBox: boolean;
  /** From the corner line in to the face of the room, and out to that of the street. */
  readonly wall: number;
  readonly out: number;
  /** Levels: of the floor, of what is over the rooms, and of the top of the walls. */
  readonly floor: number;
  readonly lid: number;
  readonly top: number;
  /** Lowest level of the underside of the house: under it is the crawl space. */
  readonly under: number;
  /** Over the ceiling and its insulation, when a roof with a cold attic is over it. */
  readonly attic: number | null;
  /** What it is made of, with its roof. */
  readonly items: readonly Item[];
  /** Of the roof over it at a place; the top of the walls where there is none. */
  readonly roofAt: (x: number, y: number) => number;
  readonly ridge: number;
}

type Find = (id: string) => Material | undefined;
const TIES = 600; // mm over the walls: what lies there goes over the rooms, not under the ridge

export function spaceOf(model: Pick<FramingModel, 'items' | 'groups'>, base: Base, find: Find): Space {
  const { key, standing, isBox = false, footprint } = base;
  const { pose, length, width } = standing;
  const back = undone(pose);
  const own = (list: readonly Item[]) => list.map((i) => posedItem(i, back, find));
  const roofs = new Set(model.groups.flatMap((g) => (g.made?.by === 'roof' && g.made.with.on === key ? [g.id] : [])));
  const over = own(model.items.filter((i) => i.group !== undefined && roofs.has(i.group)));
  const cover = over.filter((i): i is Panel => i.kind === 'panel');
  const mine = own(itemsOfBase(model, key));
  const top = footprint.top - pose.by.z;
  const roofAt = (x: number, y: number) => levelsAt(cover, x, y)?.high ?? top;
  const ridge = Math.max(top, ...cover.flatMap((p) => p.points.map((q) => q.z)));
  const plain = { key, pose, length, width, isBox, top, items: [...mine, ...over], roofAt, ridge };
  const made = model.groups.find((g) => g.id === key)?.made;
  if (made?.by !== 'house') return { ...plain, wall: WALL_DEPTH, out: 0, floor: DOORS.sill, lid: top - WALL_DEPTH, under: 0, attic: null };
  const spec = made.with as unknown as HouseSpec;
  const l = levelsOf(mine, { ...spec, origin: { ...spec.origin, z: 0 } }, top, find);
  const isCold = !!spec.ceiling && cover.length > 0 && !cover.some((p) => p.role === 'insulation');
  const ties = over.filter((i): i is Member => i.kind === 'member' && i.role === 'tie');
  const low = ties.flatMap((t) => (Math.max(t.start.z, t.end.z) < top + TIES ? [boundsOf(itemPoints(t, find))!.max.z] : []));
  const bottom = boundsOf(mine.filter((i) => i.kind !== 'member' || i.role !== 'pile').flatMap((i) => [...itemPoints(i, find)]));
  return {
    ...plain,
    wall: l.depth + l.skin,
    out: coatsThickness(spec.outside ?? [], find),
    floor: l.floor,
    lid: l.lid,
    under: bottom?.min.z ?? 0,
    attic: isCold ? Math.max(top + coatsThickness(spec.ceiling.above, find), ...low) : null,
  };
}

/** Sticks that bear something: a duct goes round them, or takes a hole that has to be asked about. */
export const BEARING: readonly Role[] = ['stud', 'header', 'sill', 'plate', 'joist', 'beam', 'post', 'rafter', 'ridge', 'tie', 'course', 'pile']; // prettier-ignore
