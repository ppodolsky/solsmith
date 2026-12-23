import { n } from '../math';
import type { TimberCode } from './types';

/** EN 338:2016, table 1, MPa: bending, compression along the grain, shear, mean and 5 % modulus. */
const CLASS: Readonly<Record<string, readonly [number, number, number, number, number]>> = {
  C24: [24, 21, 4, 11_000, 7400],
  C16: [16, 17, 3.2, 8000, 5400],
  C18: [18, 18, 3.4, 9000, 6000],
  C30: [30, 24, 4, 12_000, 8000],
};
const GAMMA = 1.3; // table 2.3
const KCR = 0.67; // 6.1.7 (2)
const KDEF = 0.8; // table 3.2, service class 2: outdoors under a roof

const doc = 'en1995';
export const eu: TimberCode = {
  grades: ['C24', 'C16', 'C18', 'C30'].map((id) => ({ id, name: id })),
  resist({ height: h }, grade, deadShare) {
    const c = CLASS[grade];
    if (!c) return null;
    const [fm, fc, fv, , e05] = c;
    // table 2.2 lists snow as medium- and as short-term: the longer of the two; own weight alone gets 0.6
    const kmod = Math.min(0.8, 0.6 / Math.max(deadShare, 0.01));
    const kh = h < 150 ? Math.min(1.3, (150 / h) ** 0.2) : 1;
    const rest = `${n(kmod)} / ${GAMMA}`;
    return {
      bending: {
        value: (fm * kh * kmod) / GAMMA,
        how: `${fm} × ${kh > 1 ? `${n(kh)} × ` : ''}${rest}`,
        ref: { doc, clause: '6.1.6, T 2.3, T 3.1' },
      },
      shear: { value: (fv * KCR * kmod) / GAMMA, how: `${fv} × ${KCR} × ${rest}`, ref: { doc, clause: '6.1.7, T 2.3, T 3.1' } },
      compression(length, side) {
        const rel = ((length * Math.sqrt(12)) / side / Math.PI) * Math.sqrt(fc / e05);
        const k = 0.5 * (1 + 0.2 * (rel - 0.3) + rel ** 2);
        const kc = rel <= 0.3 ? 1 : 1 / (k + Math.sqrt(k ** 2 - rel ** 2));
        return { value: (kc * fc * kmod) / GAMMA, how: `${n(kc)} × ${fc} × ${rest}`, ref: { doc, clause: '6.3.2, T 2.3, T 3.1' } };
      },
    };
  },
  sag(_s, grade, q) {
    const e = CLASS[grade]?.[3] ?? 0;
    const ref = { doc, clause: '2.2.3, T 3.2, T 7.2' } as const;
    return [
      { load: q.dead + q.snow, e, limit: () => 300, how: `${n(q.dead)} + ${n(q.snow)}`, ref },
      { load: q.dead * (1 + KDEF) + q.snow, e, limit: () => 250, how: `${n(q.dead)} × (1 + ${KDEF}) + ${n(q.snow)}`, ref },
    ];
  },
};
