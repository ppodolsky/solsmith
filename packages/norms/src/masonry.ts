import { SP15 } from './library';
import { interpolate, n } from './math';
import type { Allowed } from './types';

export type MasonryId = keyof typeof SP15.strength.value;
export const isMasonry = (stuff: string): stuff is MasonryId => stuff in SP15.strength.value;

/** A load off the middle of a wall leaves this much of it at work: at a sixth of its thickness. */
const OFF_MIDDLE = 2 / 3;

/** MPa a wall `thick` and `high` mm bears, whatever the country: the strengths are those of the usual lower classes. */
export function masonryHolds(stuff: MasonryId, thick: number, high: number): { readonly press: Allowed; readonly slide: Allowed } {
  const { strength, slender, slide } = SP15;
  const [r, left] = [strength.value[stuff], interpolate(slender.value, high / thick)];
  return {
    press: {
      value: r * left * OFF_MIDDLE,
      how: `${n(r)} × ${n(left)} × 2/3`,
      ref: { doc: 'sp15', clause: `${strength.clause}, ${slender.clause}` },
    },
    slide: { value: slide.value, how: `${slide.value}`, ref: { doc: 'sp15', clause: slide.clause } },
  };
}
