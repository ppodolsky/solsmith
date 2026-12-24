import { SP20, SP64 } from '../library';
import { interpolate, n } from '../math';
import { dampFactor, saying } from './damp';
import type { TimberCode } from './types';

const doc = 'sp64';
export const ru: TimberCode = {
  grades: (['2', '1', '3'] as const).map((id) => ({ id, name: id })),
  resist(s, grade, deadShare, lasts = 'snow', air = 'inside') {
    const { width: b, height: h } = s;
    const r = Object.entries(SP64.strength.value).find(([id]) => id === grade)?.[1];
    if (!r || h > 500) return null;
    // the row wants both sides above its bounds
    const along = b > 130 && h > 130 ? r.thick : b >= 110 && h >= 110 ? r.mid : r.any;
    const m = deadShare > 0.8 ? SP64.lasting.value.dead : SP64.lasting.value[lasts];
    const wet = dampFactor('ru', air, 'bending', s);
    const [times, note, also] = [wet === 1 ? `${m}` : `${m} × ${wet}`, saying(air, wet), wet === 1 ? '' : ', T 9'];
    return {
      bending: { value: along * m * wet, how: `${n(along)} × ${times}`, ref: { doc, clause: `7.9, T 3, T 4${also}` }, ...note },
      shear: { value: r.shear * m * wet, how: `${n(r.shear)} × ${times}`, ref: { doc, clause: `7.10, T 3, T 4${also}` }, ...note },
      compression(length, side) {
        const { a, limit, A } = SP64.column.value;
        const slim = (length * Math.sqrt(12)) / side;
        const phi = slim <= limit ? 1 - a * (slim / 100) ** 2 : A / slim ** 2;
        return {
          value: phi * along * m * wet,
          how: `${n(phi)} × ${n(along)} × ${times}`,
          ref: { doc, clause: `7.2, 7.3, T 3, T 4${also}` },
          ...note,
        };
      },
    };
  },
  e: (s, _, air = 'inside') => SP64.e.value.mean * SP64.e.value.left * dampFactor('ru', air, 'stiffness', s),
  sag: (s, grade, q, air = 'inside') => [
    {
      load: q.dead + 0.5 * q.snow,
      e: ru.e(s, grade, air),
      limit: (span) => interpolate(SP20.sag.value, span / 1000),
      how: `${n(q.dead)} + 0.5 × ${n(q.snow)}`,
      ref: { doc: 'sp20', clause: SP20.sag.clause },
      ...saying(air, dampFactor('ru', air, 'stiffness', s)),
    },
  ],
};
