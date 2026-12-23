import { interpolate, n } from '../math';
import type { TimberCode } from './types';

/** SP 64.13330.2017, table 3: pine and spruce, MPa, by grade: bending and compression along the grain by section, shear. */
const R: Readonly<Record<string, { any: number; mid: number; thick: number; shear: number }>> = {
  '2': { any: 19.5, mid: 21, thick: 22.5, shear: 2.4 },
  '1': { any: 21, mid: 22.5, thick: 24, shear: 2.7 },
  '3': { any: 13, mid: 15, thick: 16.5, shear: 2.4 },
};
/** SP 20.13330.2016, table Д.1, 2а: span in m and what the sag is a part of. */
const LIMIT = [
  [1, 120],
  [3, 150],
  [6, 200],
  [12, 250],
  [24, 300],
] as const;
const E = 10_000; // Е ср, appendix В

const doc = 'sp64';
export const ru: TimberCode = {
  grades: ['2', '1', '3'].map((id) => ({ id, name: id })),
  resist({ width: b, height: h }, grade, deadShare) {
    const r = R[grade];
    if (!r || h > 500) return null;
    // the row wants both sides above its bounds
    const along = b > 130 && h > 130 ? r.thick : b >= 110 && h >= 110 ? r.mid : r.any;
    const m = deadShare > 0.8 ? 0.53 : 0.66; // table 4: regimes Б and Г
    return {
      bending: { value: along * m, how: `${n(along)} × ${m}`, ref: { doc, clause: '7.9, T 3, T 4' } },
      shear: { value: r.shear * m, how: `${n(r.shear)} × ${m}`, ref: { doc, clause: '7.10, T 3, T 4' } },
      compression(length, side) {
        const slim = (length * Math.sqrt(12)) / side;
        const phi = slim <= 70 ? 1 - 0.8 * (slim / 100) ** 2 : 3000 / slim ** 2;
        return { value: phi * along * m, how: `${n(phi)} × ${n(along)} × ${m}`, ref: { doc, clause: '7.2, 7.3, T 3, T 4' } };
      },
    };
  },
  sag: (_s, _grade, q) => [
    {
      load: q.dead + 0.5 * q.snow,
      e: E * 0.9,
      limit: (span) => interpolate(LIMIT, span / 1000),
      how: `${n(q.dead)} + 0.5 × ${n(q.snow)}`,
      ref: { doc: 'sp20', clause: 'T Д.1' },
    },
  ],
};
