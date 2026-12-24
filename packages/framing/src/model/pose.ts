import { add, scale, sub, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import { quarter, turnBy } from '../materials/parts';
import { boundsOf, memberFrame, rollFor } from './geometry';
import type { Footprint, Item, Member, Panel, Turn } from './model';

/**
 * How a thing stands in the drawing. Everything is made in axes of its own: X to the right along its
 * front, Y to its back, Z up. A pose mirrors that front to back, turns it by quarters, and moves it;
 * left and right change places by a mirror and two quarters. Moving, turning and mirroring a thing
 * are poses as well, so one after another they are one again, and nothing that is made has to know.
 */
export interface Pose {
  readonly mirror: boolean;
  readonly turn: Turn;
  readonly by: Vec3;
}

/** Without moving it. */
export type Facing = Pick<Pose, 'mirror' | 'turn'>;
export const AS_MADE: Facing = { mirror: false, turn: 0 };

const faced = ({ mirror, turn }: Facing, p: Vec3): Vec3 => quarter(mirror ? vec(p.x, -p.y, p.z) : p, turn);
/** Where a point of the thing's own axes comes to. */
export const posed = (pose: Pose, p: Vec3): Vec3 => add(faced(pose, p), pose.by);

/** First `b`, then `a`. */
export const after = (a: Pose, b: Pose): Pose => ({
  mirror: a.mirror !== b.mirror,
  turn: turnBy(a.turn, a.mirror ? -b.turn : b.turn),
  by: posed(a, b.by),
});
/** What undoes a pose. */
export function undone(p: Pose): Pose {
  const facing: Facing = { mirror: p.mirror, turn: p.mirror ? p.turn : turnBy(0, -p.turn) };
  return { ...facing, by: scale(faced(facing, p.by), -1) };
}

export const moving = (by: Vec3): Pose => ({ ...AS_MADE, by });
/** Turns and mirrors about a point, which stays where it is. */
export const facingAbout = (at: Vec3, facing: Facing): Pose => ({ ...facing, by: sub(at, faced(facing, at)) });

export const isFacing = (a: Facing, b: Facing): boolean => a.mirror === b.mirror && a.turn === b.turn;
export const isAsMade = (p: Pose): boolean => isFacing(p, AS_MADE) && !p.by.x && !p.by.y && !p.by.z;

/** An upright rectangle, its corner where X and Y are least; what bears it stays in its own axes. */
export function posedPlan(pose: Pose, { origin, length, width, top, ...own }: Footprint): Footprint {
  const { min, max } = boundsOf([origin, add(origin, vec(length, width, 0))].map((p) => posed(pose, p)))!;
  return { ...own, origin: min, length: max.x - min.x, width: max.y - min.y, top: top + pose.by.z };
}

const tidy = (deg: number) => {
  const r = Math.round(deg * 1e6) / 1e6;
  return r === -180 ? 180 : r + 0;
};

type Find = (id: string) => Material | undefined;
/** Sections that are another one in a mirror; the same stick the other way round is what a mirror shows. */
const HANDED: readonly string[] = ['angle', 'channel'];
const isHanded = (m: Member, find: Find): boolean => {
  const mat = find(m.material);
  return mat?.kind === 'stick' && !!mat.profile && HANDED.includes(mat.profile.shape);
};

function posedMember(m: Member, pose: Pose, find: Find): Member {
  const [start, end] = [posed(pose, m.start), posed(pose, m.end)];
  // upright sticks have no level reference of their own, so their section has to be turned along
  const up = faced(pose, memberFrame(m).up);
  // `up` goes along with the pose, so notches stay on the side they are on
  const now = { ...m, start, end, roll: tidy(rollFor(sub(end, start), up)) };
  if (!pose.mirror || !isHanded(m, find)) return now;
  return { ...now, start: end, end: start, roll: tidy(rollFor(sub(start, end), up)), cutStart: 0 - m.cutEnd, cutEnd: 0 - m.cutStart };
}

/** A mirrored ring runs the other way round; its first edge stays the first. */
function posedPanel(p: Panel, pose: Pose): Panel {
  const ring = (points: readonly Vec3[]) => {
    const there = points.map((q) => posed(pose, q));
    if (!pose.mirror) return there;
    const [a, b, ...rest] = there;
    return a && b ? [b, a, ...rest.reverse()] : there;
  };
  return { ...p, points: ring(p.points), holes: p.holes.map(ring) };
}

/** The items as they are after a pose, under the same ids. All hardware there is looks the same in a mirror. */
export const posedItem = (i: Item, pose: Pose, find: Find): Item => {
  switch (i.kind) {
    case 'member':
      return posedMember(i, pose, find);
    case 'panel':
      return posedPanel(i, pose);
    case 'part':
      return { ...i, at: posed(pose, i.at), turn: turnBy(pose.turn, pose.mirror ? 2 - i.turn : i.turn) };
    case 'box': {
      const { min, max } = boundsOf([i.origin, add(i.origin, i.size)].map((p) => posed(pose, p)))!;
      return { ...i, origin: min, size: sub(max, min) };
    }
  }
};

/** Which way of a thing's own a direction of the drawing is. */
export const ownWay = (facing: Facing, way: Vec3): Vec3 => faced(undone({ ...facing, by: ZERO }), way);
