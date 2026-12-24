import { outlineOf } from '@buildkit/physics';
import type { Flat } from '@buildkit/geometry';
import type { StickMaterial } from '../materials/materials';

/**
 * How a piece of wood is flipped over before it is measured: end for end, upside down, back to front.
 * A real stick can only do two of them at once; a third one is a mirror, which wood does not do.
 */
export interface Flip {
  readonly along: boolean;
  readonly up: boolean;
  readonly side: boolean;
  /** A square stick on its other side before that, so that its larger face is the one that was the smaller. */
  readonly isRolled?: true;
}
export const AS_IS: Flip = { along: false, up: false, side: false };
const FLIPS: readonly Flip[] = [
  AS_IS,
  { along: true, up: false, side: true },
  { along: false, up: true, side: true },
  { along: true, up: true, side: false },
];

/** The flips after which a section looks as it did; a deck board also keeps the face that is walked on. */
export function flipsOf(mat: StickMaterial): readonly Flip[] {
  if (!mat.profile && !mat.deck) return FLIPS;
  const { outline } = outlineOf(mat);
  const has = ([x, y]: Flat) => outline.some((p) => Math.abs(p[0] - x) < 0.01 && Math.abs(p[1] - y) < 0.01);
  const isSame = (t: Flip) => outline.every(([x, y]) => has([t.side ? -x : x, t.up ? -y : y]));
  return FLIPS.filter((t) => isSame(t) && !(mat.deck && t.side));
}

/** How far a cut goes along the stick for every mm up its larger side, at the start and at the end. */
export type Slants = readonly [start: number, end: number];
export function flippedSlants([a, b]: Slants, t: Pick<Flip, 'along' | 'up'>): Slants {
  const sign = t.along === t.up ? 1 : -1;
  const [start, end] = t.along ? [b, a] : [a, b];
  // without a minus nothing
  return [sign * start + 0, sign * end + 0];
}
