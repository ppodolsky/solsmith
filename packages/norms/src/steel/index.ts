import { AISC360, EN1993, S16, SP16 } from '../library';
import { n } from '../math';
import type { Allowed, CodeId } from '../types';

/**
 * Plain structural steel, the weakest grade sold (S235, С235, A36), worked elastically: sections of
 * better steel only bear more. Columns take the lowest curve of each code, whatever their shape.
 */
interface Rules {
  readonly fy: number;
  /** Of the strength in bending, and of a column. */
  readonly share: number;
  readonly shear: number;
  readonly doc: Allowed['ref']['doc'];
  readonly clauses: { readonly bending: string; readonly shear: string; readonly column: string };
  /** Part of the strength left to a column by its slenderness: 1 where it buckles at the yield load. */
  buckling(slim: number): number;
}
const E = 206_000; // MPa, the lowest of the four

const RULES: Readonly<Record<CodeId, Rules>> = {
  ru: {
    fy: SP16.yield.value,
    share: SP16.share.value,
    shear: SP16.shear.value,
    doc: 'sp16',
    clauses: { bending: '8.2.1', shear: '8.2.1', column: SP16.column.clause },
    buckling(slim) {
      const { alpha, beta, stocky, slender, euler } = SP16.column.value;
      const s = slim * Math.PI; // this code leaves π out of its slenderness
      if (s < stocky) return 1;
      const d = 9.87 * (1 - alpha + beta * s) + s ** 2;
      return Math.min(1, (0.5 * (d - Math.sqrt(d ** 2 - 39.48 * s ** 2))) / s ** 2, s > slender ? euler / s ** 2 : 1);
    },
  },
  eu: {
    fy: EN1993.yield.value,
    share: EN1993.share.value,
    shear: EN1993.shear.value,
    doc: 'en1993',
    clauses: { bending: '6.2.5', shear: '6.2.6', column: '6.3.1' },
    buckling(s) {
      const { alpha, from } = EN1993.column.value;
      if (s <= from) return 1;
      const k = 0.5 * (1 + alpha * (s - from) + s ** 2);
      return 1 / (k + Math.sqrt(k ** 2 - s ** 2));
    },
  },
  us: {
    fy: AISC360.yield.value,
    share: AISC360.share.value,
    shear: AISC360.shear.value,
    doc: 'aisc360',
    clauses: { bending: 'F1', shear: 'G1', column: 'E3' },
    buckling(s) {
      const { base, to, slender } = AISC360.column.value;
      return s <= to ? base ** (s ** 2) : slender / s ** 2;
    },
  },
  ca: {
    fy: S16.yield.value,
    share: S16.share.value,
    shear: S16.shear.value,
    doc: 's16',
    clauses: { bending: '13.5', shear: '13.4', column: '13.3' },
    buckling: (s) => (1 + s ** (2 * S16.column.value)) ** (-1 / S16.column.value),
  },
};

export interface SteelResistance {
  readonly bending: Allowed;
  readonly shear: Allowed;
  /** Of a column by its length over its radius of gyration. */
  compression(slenderness: number): Allowed;
  /** MPa, for sag. */
  readonly e: number;
}

/** The most plain steel may be stressed, MPa. */
export function steel(code: CodeId): SteelResistance {
  const { fy, share, shear, doc, clauses, buckling } = RULES[code];
  const of = (value: number, how: string, clause: string): Allowed => ({ value, how, ref: { doc, clause } });
  return {
    bending: of(share * fy, `${share} × ${fy}`, clauses.bending),
    shear: of(share * shear * fy, `${share} × ${shear} × ${fy}`, clauses.shear),
    compression(slenderness) {
      const k = buckling((slenderness / Math.PI) * Math.sqrt(fy / E));
      return of(share * k * fy, `${share} × ${n(k)} × ${fy}`, clauses.column);
    },
    e: E,
  };
}

/**
 * kPa on the blade of a screw pile that bend it off the shaft: yield lines round the shaft and across
 * the ring outside it. `thickness` in mm, radii in metres.
 */
export function bladeStrength(code: CodeId, thickness: number, blade: number, shaft: number): number {
  const { fy, share } = RULES[code];
  const [R, r] = [blade / 2, shaft / 2];
  const plastic = (share * fy * thickness ** 2) / 4 / 1000; // kN·m per m
  return (plastic * R) / ((R ** 3 - r ** 3) / 3 - (r * (R ** 2 - r ** 2)) / 2);
}
