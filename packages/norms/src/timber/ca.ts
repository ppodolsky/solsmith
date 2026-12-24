import { NBC2020, O86 } from '../library';
import type { SpeciesCa } from '../library/o86';
import { n } from '../math';
import { dampFactor, saying } from './damp';
import type { Section, TimberCode } from './types';

const GRADES = O86.grades.value;

function valuesOf({ width, height }: Section, grade: string) {
  const s = grade in GRADES ? GRADES[grade as SpeciesCa] : undefined;
  const [thin, deep] = [Math.min(width, height), Math.max(width, height)];
  if (!s || thin < 37) return null;
  const heavy = thin >= 114;
  const size = O86.size.value.find(([to]) => deep <= to)!;
  return { row: heavy ? (deep - thin > 52 ? s.beam : s.post) : s.lumber, kz: size[heavy ? 3 : thin > 80 ? 2 : 1], heavy };
}

const doc = 'o86';
export const ca: TimberCode = {
  grades: Object.entries(GRADES).map(([id, s]) => ({ id, name: s.name })),
  resist(s, grade, deadShare, lasts = 'snow', air = 'inside') {
    const v = valuesOf(s, grade);
    if (!v) return null;
    const [fb, fv, fc, , e05] = v.row;
    const phi = O86.phi.value;
    const kd = Math.min(O86.lasting.value[lasts], O86.lasting.value.dead / Math.max(deadShare, 0.01));
    const kh = s.shared && !v.heavy ? O86.shared.value : 1;
    const [wetB, wetV, wetC, wetE] = (['bending', 'shear', 'along', 'stiffness'] as const).map((of) => dampFactor('ca', air, of, s)) as [number, number, number, number]; // prettier-ignore
    const more = (k: number) => (k === 1 ? '' : ` × ${n(k)}`);
    return {
      bending: {
        value: phi.bending * fb * kd * kh * v.kz * wetB,
        how: `${phi.bending} × ${n(fb)}${more(kd)}${more(kh)}${more(v.kz)}${more(wetB)}`,
        ref: { doc, clause: '6.3, 6.4.5, 6.5.4' },
        ...saying(air, wetB),
      },
      shear: {
        value: phi.bending * fv * kd * v.kz * wetV,
        how: `${phi.bending} × ${n(fv)}${more(kd)}${more(v.kz)}${more(wetV)}`,
        ref: { doc, clause: '6.3, 6.4.5, 6.5.5' },
        ...saying(air, wetV),
      },
      compression(length, side) {
        const { a, b, most, e, limit } = O86.column.value;
        const kzc = Math.min(most, a * (side * length) ** b);
        const slim = length / side;
        const kc = slim > limit ? 0 : 1 / (1 + (fc * wetC * kd * kzc * slim ** 3) / (e * e05 * wetE));
        return {
          value: phi.along * fc * wetC * kd * kzc * kc,
          how: `${phi.along} × ${n(fc)}${more(kd)}${more(wetC)} × ${n(kzc)} × ${n(kc)}`,
          ref: { doc, clause: '6.3, 6.5.6' },
          ...saying(air, wetC),
        };
      },
    };
  },
  e: (s, grade, air = 'inside') => (valuesOf(s, grade)?.row[3] ?? 0) * dampFactor('ca', air, 'stiffness', s),
  sag(s, grade, q, air = 'inside') {
    const { limit, ofSnow } = NBC2020.sag.value;
    return [
      {
        load: q.dead + ofSnow * q.snow,
        e: ca.e(s, grade, air),
        limit: () => limit,
        how: `${n(q.dead)} + ${ofSnow} × ${n(q.snow)}`,
        ref: { doc: 'nbc2020', clause: NBC2020.sag.clause },
        ...saying(air, dampFactor('ca', air, 'stiffness', s)),
      },
    ];
  },
};
