import { SP20, SP64 } from '../library';
import { interpolate, n } from '../math';
import type { TimberCode } from './types';

const doc = 'sp64';
export const ru: TimberCode = {
  grades: (['2', '1', '3'] as const).map((id) => ({ id, name: id })),
  resist({ width: b, height: h }, grade, deadShare, lasts = 'snow') {
    const r = Object.entries(SP64.strength.value).find(([id]) => id === grade)?.[1];
    if (!r || h > 500) return null;
    // the row wants both sides above its bounds
    const along = b > 130 && h > 130 ? r.thick : b >= 110 && h >= 110 ? r.mid : r.any;
    const m = deadShare > 0.8 ? SP64.lasting.value.dead : SP64.lasting.value[lasts];
    return {
      bending: { value: along * m, how: `${n(along)} × ${m}`, ref: { doc, clause: '7.9, T 3, T 4' } },
      shear: { value: r.shear * m, how: `${n(r.shear)} × ${m}`, ref: { doc, clause: '7.10, T 3, T 4' } },
      compression(length, side) {
        const { a, limit, A } = SP64.column.value;
        const slim = (length * Math.sqrt(12)) / side;
        const phi = slim <= limit ? 1 - a * (slim / 100) ** 2 : A / slim ** 2;
        return { value: phi * along * m, how: `${n(phi)} × ${n(along)} × ${m}`, ref: { doc, clause: '7.2, 7.3, T 3, T 4' } };
      },
    };
  },
  e: () => SP64.e.value.mean * SP64.e.value.left,
  sag: (s, grade, q) => [
    {
      load: q.dead + 0.5 * q.snow,
      e: ru.e(s, grade),
      limit: (span) => interpolate(SP20.sag.value, span / 1000),
      how: `${n(q.dead)} + 0.5 × ${n(q.snow)}`,
      ref: { doc: 'sp20', clause: SP20.sag.clause },
    },
  ],
};
