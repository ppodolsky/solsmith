import { boltPasses, connectorHolds, DCA6, H_TIES, ratedFor, type Allowed, type CodeId, type Notched } from '@buildkit/norms';
import { cross, dot, vec } from '@buildkit/geometry/vec3';
import { CONNECTORS, type Connector, type ConnectorFamily } from '../materials/connectors';
import type { Material } from '../materials/materials';
import { hungIn } from './ends';
import { blockIn, reach, thickness, type Block, type Joint, type JointKind } from './touch';

type Find = (id: string) => Material | undefined;

/** By what joints are judged. */
export interface On {
  readonly code: CodeId;
  readonly grade: string;
  readonly find: Find;
  /** How much of the worst rafter is used, once the loads are known. */
  readonly used?: Pick<Notched, 'bent' | 'sheared'>;
}

/** Connectors that a kind of joint can be made with. */
export const CONNECTED: Readonly<Partial<Record<JointKind, readonly ConnectorFamily[]>>> = {
  pile: ['shoe'],
  hung: ['hanger'],
  joist: ['tie', 'angle'],
  rafter: ['tie', 'angle'],
  beam: ['cap', 'angle'],
};

/** A joint as its connector sees it: what is held, a joist, a rafter, a post, and what holds it. */
export interface Held {
  readonly held: Block;
  readonly holder: Block;
}
const UP = vec(0, 0, 1);
const isUpright = (b: Block) => Math.abs(b.axes[0].z) > 0.9;

export function heldIn(j: Joint, find: Find): Held | null {
  const { kind, first, second } = j;
  const [a, b] = [first, second].map((m) => blockIn(j, m, find));
  if (!a || !b) return null;
  const isSwapped =
    kind === 'pile' ||
    (kind === 'hung' && hungIn(j) === second) ||
    // an angle holds the post by its sides, and lies on what is over or under it
    (kind === 'beam' && !isUpright(a));
  return isSwapped ? { held: b, holder: a } : { held: a, holder: b };
}

/** mm by which a hanger may be wider than its joist, and by which sizes on paper differ from those of a shop: own estimates. */
const LOOSE = 4;
const TIGHT = 0.5;
const SAME = 2;
const near = (a: number, b: number) => Math.abs(a - b) <= SAME;

type Room = (c: Connector, sides: Held, j: Joint) => number;
/** How many of a connector of each family have room in one place. */
const ROOM: Readonly<Record<ConnectorFamily, Room>> = {
  hanger: (c, { held, holder }) => {
    const [low, high] = [held, holder].map((b) => 2 * reach(b, UP)) as [number, number];
    const gap = c.wide - thicknessOf(held);
    const isWideEnough = gap >= -TIGHT && gap <= LOOSE;
    return isWideEnough && c.tall >= DCA6.hangers.value * Math.min(low, high) - SAME && c.tall <= Math.min(low, high) + SAME ? 1 : 0;
  },
  tie: (c, { held, holder }, j) => {
    const thick = thicknessOf(held);
    if (j.slanted || thick < c.wide - 1) return 0;
    return across(holder, held) >= 2 * c.wide || thick >= H_TIES.twice.value ? 2 : 1;
  },
  angle: (c, { held, holder }, j) => {
    const isPost = j.kind === 'beam';
    if (!isPost && j.slanted) return 0;
    const over = across(holder, held);
    const wide = isPost ? Math.min(2 * reach(held, cross(holder.axes[0], UP)), over) : over;
    if (wide < c.wide || 2 * reach(holder, UP) < c.nails.length) return 0;
    // screws from both sides meet in a thin stick, unless the brackets stand at a slant from each other
    return thicknessOf(held) >= 2 * c.nails.length || wide >= 2 * c.wide ? 2 : 1;
  },
  cap: (c, { held, holder }, j) =>
    !j.slanted && !j.isSpliced && near(thicknessOf(held), c.wide) && near(across(holder, held), c.wide) ? 1 : 0,
  shoe: (c, { held }) => (isUpright(held) && [held.half[1], held.half[2]].some((h) => near(2 * h, c.wide)) ? 1 : 0),
};

/** How many of a connector there is room for in one place; 0 where it does not fit. */
export function roomFor(c: Connector, j: Joint, find: Find): number {
  const sides = heldIn(j, find);
  return sides && CONNECTED[j.kind]?.includes(c.family) ? ROOM[c.family](c, sides, j) : 0;
}
/** Between the sides of a stick that a connector goes to. */
function thicknessOf(b: Block): number {
  if (isUpright(b)) return 2 * Math.min(b.half[1], b.half[2]);
  const side = cross(b.axes[0], UP);
  return thickness(b, side) / Math.hypot(side.x, side.y);
}
/** How wide the holder is where the held one crosses it. */
const across = (holder: Block, held: Block): number => {
  const side = cross(holder.axes[0], UP);
  const length = Math.hypot(side.x, side.y) || 1;
  const wide = thickness(holder, side) / length;
  return isUpright(held) ? wide : wide / Math.max(0.5, Math.abs(dot(held.axes[0], side)) / length);
};

/** Those of the code's market that fit a joint, the closest in width, and the weaker first. */
export function fitting(j: Joint, code: CodeId, find: Find): readonly Connector[] {
  if (!CONNECTED[j.kind]) return [];
  const all = CONNECTORS.filter((c) => c.sold === ratedFor(code) && roomFor(c, j, find) > 0);
  const hangers = all.filter((c) => c.family === 'hanger');
  const closest = Math.min(...hangers.map((c) => c.wide));
  return all.filter((c) => c.family !== 'hanger' || c.wide <= closest + 1);
}

/** kN one connector holds with all its nails. */
export function partHolds(c: Connector, kind: JointKind, grade: string): Allowed {
  if (c.rating) return connectorHolds(grade, c.rating, kind === 'hung' ? 'floor' : 'wind');
  // a bolt through a stick between two plates holds in both
  const one = boltPasses(c.wide, c.wide);
  const times = 2 * c.nails.count[0];
  return { ...one, value: times * one.value, how: `${times} × ${one.how}` };
}

/** Which connector a joint takes and how many: the one named, else the first that holds, else the strongest. */
export function connected(
  j: Joint,
  wish: { readonly part?: string | undefined; readonly count?: number | undefined },
  force: number | null,
  { code, grade, find }: On,
): { readonly part: Connector; readonly count: number } | null {
  const all = fitting(j, code, find);
  const named = all.find((c) => c.id === wish.part);
  const tries = (named ? [named] : all).map((part) => {
    const room = roomFor(part, j, find);
    const needed = Math.ceil((force ?? 0) / partHolds(part, j.kind, grade).value - 1e-9);
    // angles at one side only turn the stick
    const usual = Math.max(part.family === 'angle' ? 2 : 1, needed);
    return { part, count: Math.min(room, wish.count ?? usual), isEnough: needed <= (wish.count ?? room) };
  });
  if (!tries.length) return null;
  // of a joist whose load is not known, the largest hanger that fits
  if (force === null && j.kind === 'hung') return tries.at(-1)!;
  const strength = ({ part, count }: (typeof tries)[number]) => count * partHolds(part, j.kind, grade).value;
  return tries.find((t) => t.isEnough) ?? tries.reduce((p, q) => (strength(q) > strength(p) ? q : p));
}
