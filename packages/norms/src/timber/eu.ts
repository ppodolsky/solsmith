import { EN1995, EN338 } from '../library';
import { n } from '../math';
import type { TimberCode } from './types';

type Grade = keyof typeof EN338.grades.value;
const gradeOf = (id: string) => (id in EN338.grades.value ? EN338.grades.value[id as Grade] : undefined);

const doc = 'en1995';
export const eu: TimberCode = {
  grades: (['C24', 'C16', 'C18', 'C30'] as const).map((id) => ({ id, name: id })),
  resist({ height: h }, grade, deadShare, lasts = 'snow') {
    const c = gradeOf(grade);
    if (!c) return null;
    const [gamma, kcr, lasting, depth] = [EN1995.gamma.value, EN1995.cracks.value, EN1995.lasting.value, EN1995.depth.value];
    const kmod = Math.min(lasting[lasts], lasting.dead / Math.max(deadShare, 0.01));
    const kh = h < depth.to ? Math.min(depth.most, (depth.to / h) ** depth.power) : 1;
    const rest = `${n(kmod)} / ${gamma}`;
    return {
      bending: {
        value: (c.bending * kh * kmod) / gamma,
        how: `${c.bending} × ${kh > 1 ? `${n(kh)} × ` : ''}${rest}`,
        ref: { doc, clause: '6.1.6, T 2.3, T 3.1' },
      },
      shear: { value: (c.shear * kcr * kmod) / gamma, how: `${c.shear} × ${kcr} × ${rest}`, ref: { doc, clause: '6.1.7, T 2.3, T 3.1' } },
      compression(length, side) {
        const { beta, from } = EN1995.column.value;
        const rel = ((length * Math.sqrt(12)) / side / Math.PI) * Math.sqrt(c.along / c.e05);
        const k = 0.5 * (1 + beta * (rel - from) + rel ** 2);
        const kc = rel <= from ? 1 : 1 / (k + Math.sqrt(k ** 2 - rel ** 2));
        return {
          value: (kc * c.along * kmod) / gamma,
          how: `${n(kc)} × ${c.along} × ${rest}`,
          ref: { doc, clause: '6.3.2, T 2.3, T 3.1' },
        };
      },
    };
  },
  e: (_s, grade) => gradeOf(grade)?.e ?? 0,
  sag(s, grade, q) {
    const e = eu.e(s, grade);
    const [creep, { now, end }] = [EN1995.creep.value, EN1995.sag.value];
    const ref = { doc, clause: '2.2.3, T 3.2, T 7.2' } as const;
    return [
      { load: q.dead + q.snow, e, limit: () => now, how: `${n(q.dead)} + ${n(q.snow)}`, ref },
      { load: q.dead * (1 + creep) + q.snow, e, limit: () => end, how: `${n(q.dead)} × (1 + ${creep}) + ${n(q.snow)}`, ref },
    ];
  },
};
