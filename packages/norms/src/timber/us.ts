import { n } from '../math';
import type { Section, TimberCode } from './types';

const PSI = 0.00689476; // MPa
/** psi: Fb, Fv, Fc, E, Emin. */
type Row = readonly [number, number, number, number, number];
interface Species {
  readonly name: string;
  /** NDS 2018 Supplement, table 4A: 2" to 4" thick; by depth in table 4B, where the size factor is already in. */
  readonly lumber: Row | readonly (readonly [number, Row])[];
  /** Table 4D: 5" and thicker, posts and timbers, then beams and stringers. */
  readonly post: Row;
  readonly beam: Row;
}
const PINE: Row = [850, 165, 525, 1_200_000, 440_000];
const NO2: Readonly<Record<string, Species>> = {
  spf: {
    name: 'Spruce-Pine-Fir No. 2',
    lumber: [875, 135, 1150, 1_400_000, 510_000],
    post: [500, 125, 500, 1_000_000, 370_000],
    beam: [600, 125, 425, 1_000_000, 370_000],
  },
  dfl: {
    name: 'Douglas Fir-Larch No. 2',
    lumber: [900, 180, 1350, 1_600_000, 580_000],
    post: [750, 170, 700, 1_300_000, 470_000],
    beam: [875, 170, 600, 1_300_000, 470_000],
  },
  hf: {
    name: 'Hem-Fir No. 2',
    lumber: [850, 150, 1300, 1_300_000, 470_000],
    post: [575, 140, 575, 1_100_000, 400_000],
    beam: [675, 140, 500, 1_100_000, 400_000],
  },
  sp: {
    name: 'Southern Pine No. 2',
    lumber: [
      [92, [1100, 175, 1450, 1_400_000, 510_000]],
      [143, [1000, 175, 1400, 1_400_000, 510_000]],
      [190, [925, 175, 1350, 1_400_000, 510_000]],
      [240, [800, 175, 1300, 1_400_000, 510_000]],
      [290, [750, 175, 1250, 1_400_000, 510_000]],
    ],
    post: PINE,
    beam: PINE,
  },
};
/** Table 4A, size factors for Fb of 2" and 3" stock, of 4" stock, and for Fc, by actual depth in mm. */
const SIZE: readonly (readonly [number, number, number, number])[] = [
  [92, 1.5, 1.5, 1.15],
  [117, 1.4, 1.4, 1.1],
  [143, 1.3, 1.3, 1.1],
  [190, 1.2, 1.3, 1.05],
  [240, 1.1, 1.2, 1],
  [290, 1, 1.1, 1],
  [Infinity, 0.9, 1, 0.9],
];

interface Values {
  readonly row: Row;
  readonly cb: number;
  readonly cc: number;
  readonly table: string;
  readonly light: boolean;
}
/** Values and size factors for a section, whichever side stands up. */
function valuesOf({ width, height }: Section, grade: string): Values | null {
  const s = NO2[grade];
  const [thin, deep] = [Math.min(width, height), Math.max(width, height)];
  if (!s || thin < 37) return null;
  if (thin >= 114) {
    const row = deep - thin > 52 ? s.beam : s.post;
    return { row, cb: height > 305 ? (305 / height) ** (1 / 9) : 1, cc: 1, table: 'T 4D', light: false };
  }
  const size = SIZE.find(([to]) => deep <= to)!;
  if (typeof s.lumber[0] === 'number') {
    const row = s.lumber as Row;
    return { row, cb: thin > 80 ? size[2] : size[1], cc: size[3], table: 'T 4A', light: true };
  }
  const found = (s.lumber as readonly (readonly [number, Row])[]).find(([to]) => deep <= to);
  return found ? { row: found[1], cb: 1, cc: 1, table: 'T 4B', light: true } : null;
}

const doc = 'nds2018';
export const us: TimberCode = {
  grades: Object.entries(NO2).map(([id, s]) => ({ id, name: s.name })),
  resist(s, grade, deadShare) {
    const v = valuesOf(s, grade);
    if (!v) return null;
    const [fb, fv, fc, , eMin] = v.row;
    const time = Math.min(0.8, 0.6 / Math.max(deadShare, 0.01)); // appendix N: snow, and own weight alone
    const cr = s.shared && v.light ? 1.15 : 1;
    const f = (x: number) => `${n(x)}`;
    const size = (c: number) => (c === 1 ? '' : ` × ${n(c)}`);
    return {
      bending: {
        value: PSI * fb * 2.54 * 0.85 * time * v.cb * cr,
        how: `${f(fb)} × 2.54 × 0.85 × ${n(time)}${size(v.cb)}${size(cr)} psi`,
        ref: { doc, clause: `${v.table}, T 4.3.1` },
      },
      shear: {
        value: PSI * fv * 2.88 * 0.75 * time,
        how: `${f(fv)} × 2.88 × 0.75 × ${n(time)} psi`,
        ref: { doc, clause: `${v.table}, T 4.3.1` },
      },
      compression(length, side) {
        const star = fc * 2.4 * 0.9 * time * v.cc;
        const euler = (0.822 * eMin * 1.76 * 0.85) / (length / side) ** 2;
        const a = (1 + euler / star) / 1.6; // c = 0.8 for sawn lumber
        const cp = length / side > 50 ? 0 : a - Math.sqrt(a ** 2 - euler / star / 0.8);
        return {
          value: PSI * star * cp,
          how: `${f(fc)} × 2.4 × 0.9 × ${n(time)}${size(v.cc)} × ${n(cp)} psi`,
          ref: { doc, clause: `${v.table}, 3.7.1, T 4.3.1` },
        };
      },
    };
  },
  sag(s, grade, q) {
    const e = (valuesOf(s, grade)?.row[3] ?? 0) * PSI;
    // snow of ASCE 7-22 is at strength level: 0.7 of it bends the roof (footnote j)
    const ref = { doc: 'ibc2024', clause: 'T 1604.3' } as const;
    const snow = 0.7 * q.snow;
    return [
      { load: snow, e, limit: () => 180, how: `0.7 × ${n(q.snow)}`, ref },
      { load: q.dead + snow, e, limit: () => 120, how: `${n(q.dead)} + 0.7 × ${n(q.snow)}`, ref },
    ];
  },
};
