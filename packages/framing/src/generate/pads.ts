import type { Flat } from '@buildkit/geometry';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { PRACTICE } from '@buildkit/norms';
import type { Material, StickMaterial } from '../materials/materials';
import { SpecError, type Builder } from './builder';
import { levelLayer } from './coats';
import { grown, type Obstacle } from './obstacles';
import { overlap, rectOf, type Rect } from './region';

/** Slabs that a deck stands on: some on top of each other, on a bed of rammed gravel in the ground. mm. */

const BED = PRACTICE.bed.value;
export const GRAVEL = 'x-gravel';
/** Between a slab and what stands beside it. */
const CLEAR = 20;

/** Slabs on top of each other at most, and how high that is. */
export const mostSlabs = ({ width, stock }: StickMaterial): number => Math.max(1, Math.floor((width * PRACTICE.stack.value) / stock[0]!));
export const highestStack = (m: StickMaterial): number => mostSlabs(m) * m.stock[0]!;
/** From its top down to the bottom of its bed at most. */
export const padReach = (m: StickMaterial): number => highestStack(m) + BED.deep;
/** Between the middles of two at least, along either side: their beds do not share gravel. */
export const padsApart = (m: StickMaterial): number => m.width + 2 * BED.round;
/** How far beside a beam so wide the middle of a slab may be, with all of the beam still on it. */
export const padAside = (m: StickMaterial, beam: number): number => Math.max(0, (m.width - beam) / 2);

const squareAt = ([x, y]: Flat, side: number): Rect => ({ x0: x - side / 2, x1: x + side / 2, y0: y - side / 2, y1: y + side / 2 });
/** The place that one takes. */
export const padAt = (m: StickMaterial, at: Flat): Rect => squareAt(at, m.width);
export const isPadOver = (m: StickMaterial, at: Flat, o: Obstacle): boolean => overlap(padAt(m, at), rectOf(grown(o.ring, CLEAR)));

interface Under {
  readonly ground: (x: number, y: number) => number;
  readonly find: (id: string) => Material | undefined;
  /** How high a deck on them can be, to say it. */
  readonly most: number;
}
/** One place of them: as many slabs as bring its head up from the ground, the lowest let into it. */
export function layPads(b: Builder, m: StickMaterial, head: Vec3, { ground, find, most }: Under): void {
  const thick = m.stock[0]!;
  const r = squareAt([head.x, head.y], m.width);
  const low = Math.min(ground(head.x, head.y), ...[r.x0, r.x1].flatMap((x) => [r.y0, r.y1].map((y) => ground(x, y))));
  const count = Math.max(1, Math.ceil((head.z - low) / thick - 1e-6));
  if (count > mostSlabs(m)) throw new SpecError('terraceHigh', most);
  const foot = head.z - count * thick;
  b.stick('pile', m, head, vec(head.x, head.y, foot));
  const gravel = find(GRAVEL);
  if (gravel && gravel.kind !== 'stick')
    levelLayer(b, 'cushion', gravel, squareAt([head.x, head.y], m.width + 2 * BED.round), foot, 'down', BED.deep);
}
