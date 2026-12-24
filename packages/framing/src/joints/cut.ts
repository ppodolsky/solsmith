import { clipped, hull, type Flat } from '@buildkit/geometry';
import { add, dot, scale, sub, type Vec3 } from '@buildkit/geometry/vec3';
import { lettingIn, notchAllows, type Allowed, type Notched } from '@buildkit/norms';
import type { Material } from '../materials/materials';
import type { Member } from '../model/model';
import type { On } from './connect';
import type { Cutout, CutoutKind } from './cutout';
import { blockOf, type Block, type Joint } from './touch';

/**
 * What has to be sawn out of a stick for a joint to close: where two sticks are drawn in the same place,
 * one of them gives way. A rafter gets a level seat over its beam, a joist or a post a notch, and two
 * sticks that cross at one height half a lap each.
 */
export interface Cut {
  readonly kind: CutoutKind;
  /** The sticks that are sawn, and what goes from each. */
  readonly sawn: readonly { readonly id: string; readonly cutout: Cutout }[];
  /** How deep it is at its deepest, square to the stick, mm. */
  readonly deep: number;
  /** How deep the code lets it be; null where that cannot be told. */
  readonly most: Allowed | null;
  readonly isOver: boolean;
  readonly isMade: boolean;
}

const LEAST = 3; // mm that nobody saws out: wood gives way that much under the screws
const ROUNDING = 0.5;
const SQUARE = 0.98; // of the sine between them: sticks askew are left to the carpenter
/** The part of a stick beyond a support that is more than an overhang. */
const SPAN = 1 / 4;
const FREE = { bent: null, sheared: null };

interface Bite {
  readonly outline: readonly Flat[];
  readonly face: Cutout['face'];
  readonly deep: number;
  readonly notched: Omit<Notched, 'bent' | 'sheared'>;
}

/** What `other` takes out of a stick, coming at it along `n`; `part` of the depth where both give way. */
function bite(b: Block, other: Block, n: Vec3, part = 1): Bite | null {
  const [up, side] = Math.abs(dot(b.axes[1], n)) > Math.abs(dot(b.axes[2], n)) ? [1, 2] : [2, 1];
  if (Math.abs(dot(other.axes[0], b.axes[side]!)) < SQUARE) return null;
  const [length, half] = [2 * b.half[0], b.half[up]!];
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) =>
    other.axes.reduce((p, a, i) => add(p, scale(a, (k & (1 << i) ? 1 : -1) * other.half[i]!)), sub(other.mid, b.mid)),
  );
  const shadow = hull(corners.map((p): Flat => [dot(p, b.axes[0]) + b.half[0], dot(p, b.axes[up]!)]));
  // from the edge of the stick that the other one is at
  const edge = dot(sub(other.mid, b.mid), b.axes[up]!) < 0 ? -1 : 1;
  const depthAt = (p: Flat) => half - edge * p[1];
  const inside = [(p: Flat) => p[0], (p: Flat) => length - p[0], (p: Flat) => half - p[1], (p: Flat) => half + p[1]].reduce<Flat[]>(clipped, shadow); // prettier-ignore
  if (inside.length < 3) return null;
  const whole = Math.max(...inside.map(depthAt));
  if (part === 1 && whole > 2 * half - 1) return null;
  const outline = part === 1 ? inside : clipped(inside, (p) => part * whole - depthAt(p));
  const deep = whole * part;
  if (deep < LEAST || outline.length < 3) return null;
  const along = outline.map((p) => p[0]);
  const [from, to] = [Math.min(...along), Math.max(...along)];
  const corner = outline.filter((p) => depthAt(p) > deep - ROUNDING).map((p) => p[0]);
  // towards each side that spans on, how gently it goes from the deepest place to the face of the stick
  const slopes = [
    ...(from > SPAN * length ? [(Math.min(...corner) - from) / deep] : []),
    ...(length - to > SPAN * length ? [(to - Math.max(...corner)) / deep] : []),
  ];
  const notched = {
    width: 2 * b.half[side]!,
    height: 2 * half,
    long: to - from,
    out: Math.max(0, Math.min(from, length - to)),
    slope: slopes.length ? Math.min(...slopes) : 0,
    far: Math.max(...corner.map((x) => Math.abs(x - (from + to) / 2))),
  };
  return { outline, face: half >= b.half[side]! ? 'wide' : 'narrow', deep, notched };
}

const isLying = (b: Block) => Math.abs(b.axes[0].z) < 0.1;
const isUpright = (b: Block) => Math.abs(b.axes[0].z) > 0.9;

/** Which sticks of a joint are sawn, and for what. */
function sawnIn(j: Joint, a: Block, b: Block): { kind: CutoutKind; sticks: readonly (readonly [Block, Block])[]; part?: number } | null {
  if (j.kind === 'rafter' && !j.slanted) return { kind: 'seat', sticks: [[a, b]] };
  if (j.kind === 'joist' && !j.slanted) return { kind: 'notch', sticks: [[a, b]] };
  if (j.kind !== 'other' && j.kind !== 'side') return null;
  if (Math.abs(j.dir.z) < 0.5) return isLying(a) && isUpright(b) ? { kind: 'notch', sticks: [[b, a]] } : null;
  return isLying(a) && isLying(b) ? { kind: 'lap', sticks: [[a, b], [b, a]], part: 0.5 } : null; // prettier-ignore
}

/** What a joint wants sawn out; null when its sticks only touch. `isWanted`: what somebody has said about it. */
export function cutIn(j: Joint, isWanted: boolean | undefined, { code, find, used = FREE }: On): Cut | null {
  const block = (m: Member | null): Block | null => {
    const mat: Material | undefined = m ? find(m.material) : undefined;
    return m && mat?.kind === 'stick' ? blockOf(m, mat) : null;
  };
  const [a, b] = [block(j.first), block(j.second)];
  const plan = a && b && sawnIn(j, a, b);
  if (!plan) return null;
  const { kind, sticks, part } = plan;
  const bites = sticks.map(([stick, other]) => ({ stick, bite: bite(stick, other, j.dir, part) }));
  if (bites.some((x) => !x.bite)) return null;
  const isPost = isUpright(sticks[0]![0]);
  const isRafter = j.kind === 'rafter';
  const limits = bites.map(({ bite: x }) =>
    isPost ? lettingIn(x!.notched.height) : notchAllows(code, { ...x!.notched, ...(isRafter ? used : FREE) }),
  );
  const deep = Math.max(...bites.map((x) => x.bite!.deep));
  const most = limits.reduce((p, q) => (p && q ? (q.value < p.value ? q : p) : (p ?? q)));
  const isOver = !!most && deep > most.value + ROUNDING;
  return {
    kind,
    sawn: bites.map(({ stick, bite: x }) => ({ id: stick.m.id, cutout: { kind, face: x!.face, outline: x!.outline, joint: j.id } })),
    deep,
    most,
    isOver,
    isMade: isWanted ?? !isOver,
  };
}
