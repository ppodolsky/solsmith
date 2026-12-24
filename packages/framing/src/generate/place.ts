import { sub, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import type { Turn } from '../model/model';
import { after, AS_MADE, facingAbout, isAsMade, moving, posedItem, posedPlan, undone, type Facing, type Pose } from '../model/pose';
import type { Generated } from './builder';

/**
 * Where something that was made stands, when it is not as it would be made: a choice about it like
 * its sizes, so that it stays there when it is made again. What goes on something else is placed as
 * seen from that, about its middle; everything else about its own `origin`.
 */
export interface PlacedAs {
  /** Its front to its back. */
  readonly mirror?: true;
  readonly turn?: Turn;
  readonly shift?: Vec3;
}

/** What stands somewhere: its plan in its own axes, corner at 0, and its pose. */
export interface Standing {
  readonly pose: Pose;
  readonly length: number;
  readonly width: number;
}

export const facingOf = ({ mirror = false, turn = 0 }: Partial<Facing> = {}): Facing => ({ mirror, turn });
const middleOf = ({ length, width }: Standing) => vec(length / 2, width / 2, 0);

const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
/** A pose as a choice; undefined when it is as made. */
function placeOf({ mirror, turn, by }: Pose): PlacedAs | undefined {
  const shift = vec(round(by.x), round(by.y), round(by.z));
  const place: PlacedAs = { ...(mirror && { mirror }), ...(turn && { turn }), ...((shift.x || shift.y || shift.z) && { shift }) };
  return Object.keys(place).length ? place : undefined;
}

/** The pose of what is made about an origin. */
export const poseAt = (origin: Vec3, place: PlacedAs = {}): Pose => ({ ...facingOf(place), by: origin });
/** The same as the choices that make it. */
export function choicesAt(pose: Pose): { readonly origin: Vec3; readonly place?: PlacedAs } {
  const place = placeOf({ ...pose, by: ZERO });
  return { origin: pose.by, ...(place && { place }) };
}

/** The same place with its front to its back, as seen from what it is on. */
export function mirroredPlace(place: PlacedAs = {}): PlacedAs | undefined {
  return placeOf(after({ mirror: true, turn: 0, by: ZERO }, { ...facingOf(place), by: place.shift ?? ZERO }));
}

/** The pose of what is on something, seen from 0 of that. */
function poseOn(base: Standing, place: PlacedAs = {}): Pose {
  return after(moving(place.shift ?? ZERO), facingAbout(middleOf(base), facingOf(place)));
}
/** What is on a base, in the drawing. */
export const standingOn = (base: Standing, place?: PlacedAs): Pose => after(base.pose, poseOn(base, place));
/** The place on a base of what stands so in the drawing. */
export function placeOn(base: Standing, pose: Pose): PlacedAs | undefined {
  const own = after(undone(base.pose), pose);
  return placeOf({ ...own, by: sub(own.by, facingAbout(middleOf(base), own).by) });
}

/** What was made with its corner at `origin`, put where it stands. */
export function putAt(made: Generated, origin: Vec3, pose: Pose, find: (id: string) => Material | undefined): Generated {
  const move = after(pose, moving(sub(ZERO, origin)));
  if (isAsMade(move)) return made;
  const { footprint, ...group } = made.group;
  return {
    ...made,
    items: made.items.map((i) => posedItem(i, move, find)),
    group: { ...group, ...(footprint && { footprint: posedPlan(move, footprint) }) },
  };
}
export const asMade = (by: Vec3): Pose => ({ ...AS_MADE, by });
