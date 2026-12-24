import { DCA6, EN1995, IRC_NOTCH, NBC9, SP64 } from '../library';
import { n } from '../math';
import type { Allowed, CodeId } from '../types';

/** A piece sawn out of the lower side of a stick where it lies on something. Sizes in mm. */
export interface Notched {
  readonly width: number;
  readonly height: number;
  /** How long it is along the stick. */
  readonly long: number;
  /** What is left of the stick past it, to its nearer end. */
  readonly out: number;
  /** How much further along it gets by each mm of depth, on the side of the span: 0 for a saw cut square to the stick. */
  readonly slope: number;
  /** From the middle of what bears it to the inner corner. */
  readonly far: number;
  /** How much of its strength in bending and in shear is used with its whole section, 1 being all of it; null when not known. */
  readonly bent: number | null;
  readonly sheared: number | null;
}

/** EN 1995-1-1, (6.60) to (6.62): whether what is left over the support takes the shear. */
function eurocodeTakes(s: Notched, deep: number, sheared: number): boolean {
  const { kn, slope, power, far } = EN1995.notch.value;
  const [h, left] = [s.height, s.height - deep];
  const a = left / h;
  const top = kn * (1 + (slope * s.slope ** power) / Math.sqrt(h));
  const under = Math.sqrt(h) * (Math.sqrt(a * (1 - a)) + far * (s.far / h) * Math.sqrt(1 / a - a ** 2));
  const kv = Math.min(1, under > 0 ? top / under : 1);
  return (sheared * h) / left <= kv;
}

/**
 * How deep a stick may be cut where it lies on something, mm; null when the code asks for the seat and
 * what it allows cannot be told without the loads. SP 64 stands in for Europe, which gives a formula for
 * the shear only and no plain limit.
 */
export function notchAllows(code: CodeId, s: Notched): Allowed | null {
  const h = s.height;
  switch (code) {
    case 'us': {
      const [{ end, inner, long }, tail] = [IRC_NOTCH.notch.value, IRC_NOTCH.tail.value];
      const ref = { doc: 'ircNotch', clause: IRC_NOTCH.notch.clause } as const;
      if (s.out < 1) return { value: h * end, how: `${n(h)} × 1/4`, ref };
      if (s.out <= tail.out)
        return { value: Math.max(0, h - tail.left), how: `${n(h)} − ${tail.left}`, ref: { ...ref, clause: IRC_NOTCH.tail.clause } };
      return { value: s.long <= h * long + 0.5 ? h * inner : 0, how: `${n(h)} × 1/6, ≤ ${n(h * long)}`, ref };
    }
    case 'ca':
      return s.bent === null
        ? null
        : {
            value: h * Math.max(0, 1 - Math.sqrt(s.bent)),
            how: `${n(h)} × (1 − √${n(s.bent)})`,
            ref: { doc: 'nbc9', clause: NBC9.notch.clause },
          };
    default: {
      const most = SP64.notch.value * h;
      const plain: Allowed = { value: most, how: `${SP64.notch.value} × ${n(h)}`, ref: { doc: 'sp64', clause: SP64.notch.clause } };
      const { sheared } = s;
      if (code === 'ru' || sheared === null || eurocodeTakes(s, most, sheared)) return plain;
      let deep = Math.floor(most);
      while (deep > 0 && !eurocodeTakes(s, deep, sheared)) deep--;
      return { value: deep, how: '(6.60)', ref: { doc: 'en1995', clause: EN1995.notch.clause } };
    }
  }
}

/** How deep a beam may be let into the side of a post `thick` mm that way: American decks leave no less than so much beside it. */
export const lettingIn = (thick: number): Allowed => ({
  value: Math.max(0, thick - DCA6.notchedPost.value),
  how: `${n(thick)} − ${DCA6.notchedPost.value}`,
  ref: { doc: 'dca6', clause: DCA6.notchedPost.clause },
});
