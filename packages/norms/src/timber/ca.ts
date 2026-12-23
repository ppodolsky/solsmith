import { n } from '../math';
import type { Section, TimberCode } from './types';

/** MPa: fb, fv, fc, E, E05. */
type Row = readonly [number, number, number, number, number];
interface Species {
  readonly name: string;
  /** 38 to 89 mm thick: No. 1 and No. 2 are the same. */
  readonly lumber: Row;
  /** 114 mm and thicker, No. 2: posts and timbers, then beams and stringers. */
  readonly post: Row;
  readonly beam: Row;
}
/**
 * CSA O86. Bending, shear and E of heavy timbers are worked back from the beam tables of the Wood
 * Design Manual 2017 (errata of February 2020, p. 66); their fc and E05 have no source confirmed.
 */
const NO2: Readonly<Record<string, Species>> = {
  spf: {
    name: 'S-P-F No. 2',
    lumber: [11.8, 1.5, 11.5, 9500, 6500],
    post: [4.2, 1.2, 5.4, 6500, 4500],
    beam: [6.3, 1.2, 5.4, 6500, 4500],
  },
  dfl: {
    name: 'D.Fir-L No. 2',
    lumber: [10, 1.9, 14, 11_000, 7000],
    post: [6, 1.5, 7.5, 9500, 6000],
    beam: [9, 1.5, 7.2, 9500, 6000],
  },
  hf: {
    name: 'Hem-Fir No. 2',
    lumber: [12, 1.6, 14.9, 10_000, 7000],
    post: [4.5, 1.2, 6.7, 8000, 5500],
    beam: [6.7, 1.2, 6.4, 8000, 5500],
  },
};
/** Size factors for bending and shear by depth: 38–64 mm thick, 89 mm, 114 mm and thicker. */
const SIZE: readonly (readonly [number, number, number, number])[] = [
  [92, 1.7, 1.7, 1.3],
  [117, 1.5, 1.6, 1.3],
  [143, 1.4, 1.5, 1.3],
  [192, 1.2, 1.3, 1.3],
  [242, 1.1, 1.2, 1.2],
  [293, 1, 1.1, 1.1],
  [344, 0.9, 1, 1],
  [Infinity, 0.8, 0.9, 0.9],
];

function valuesOf({ width, height }: Section, grade: string) {
  const s = NO2[grade];
  const [thin, deep] = [Math.min(width, height), Math.max(width, height)];
  if (!s || thin < 37) return null;
  const heavy = thin >= 114;
  const size = SIZE.find(([to]) => deep <= to)!;
  return { row: heavy ? (deep - thin > 52 ? s.beam : s.post) : s.lumber, kz: size[heavy ? 3 : thin > 80 ? 2 : 1], heavy };
}

const doc = 'o86';
export const ca: TimberCode = {
  grades: Object.entries(NO2).map(([id, s]) => ({ id, name: s.name })),
  resist(s, grade, deadShare) {
    const v = valuesOf(s, grade);
    if (!v) return null;
    const [fb, fv, fc, , e05] = v.row;
    const kd = Math.min(1, 0.65 / Math.max(deadShare, 0.01)); // snow is standard-term
    const kh = s.shared && !v.heavy ? 1.1 : 1;
    const more = (k: number) => (k === 1 ? '' : ` × ${n(k)}`);
    return {
      bending: {
        value: 0.9 * fb * kd * kh * v.kz,
        how: `0.9 × ${n(fb)}${more(kd)}${more(kh)}${more(v.kz)}`,
        ref: { doc, clause: '6.3, 6.4.5, 6.5.4' },
      },
      shear: { value: 0.9 * fv * kd * v.kz, how: `0.9 × ${n(fv)}${more(kd)}${more(v.kz)}`, ref: { doc, clause: '6.3, 6.4.5, 6.5.5' } },
      compression(length, side) {
        const kzc = Math.min(1.3, 6.3 * (side * length) ** -0.13);
        const slim = length / side;
        const kc = slim > 50 ? 0 : 1 / (1 + (fc * kd * kzc * slim ** 3) / (35 * e05));
        return {
          value: 0.8 * fc * kd * kzc * kc,
          how: `0.8 × ${n(fc)}${more(kd)} × ${n(kzc)} × ${n(kc)}`,
          ref: { doc, clause: '6.3, 6.5.6' },
        };
      },
    };
  },
  sag: (s, grade, q) => [
    {
      load: q.dead + 0.9 * q.snow,
      e: valuesOf(s, grade)?.row[3] ?? 0,
      limit: () => 180,
      how: `${n(q.dead)} + 0.9 × ${n(q.snow)}`,
      ref: { doc: 'nbc2020', clause: 'T 9.4.3.1' },
    },
  ],
};
