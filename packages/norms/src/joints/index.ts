import { n } from '../math';
import type { Allowed } from '../timber';
import type { CodeId } from '../types';

/** What joints of softwood bear when wind or snow is on. Screws: with a wide head, thread in the lower stick. */
const PSI = 0.00689476; // MPa
const IN = 25.4;
const LB = 4.44822; // N

/** Across the grain, by the code's grade: MPa, or psi in the USA. */
const ACROSS: Readonly<Record<CodeId, Readonly<Record<string, number>>>> = {
  ru: {},
  eu: { C16: 2.2, C18: 2.2, C24: 2.5, C30: 2.7 },
  us: { spf: 425, dfl: 625, hf: 405, sp: 565 },
  ca: { spf: 5.3, dfl: 7, hf: 4.6 },
};
/** Weight of the wood against water, by grade. */
const DENSE: Readonly<Record<string, number>> = { spf: 0.42, dfl: 0.5, hf: 0.43, sp: 0.55 };

/** MPa where one stick lies across another. */
export function crushing(code: CodeId, grade: string): Allowed {
  const v = ACROSS[code][grade] ?? 0;
  switch (code) {
    case 'ru':
      return { value: 4.5 * 0.66, how: '4.5 × 0.66', ref: { doc: 'sp64', clause: 'T 3 (4а), T 4' } };
    case 'eu':
      return { value: (v * 0.8) / 1.3, how: `${v} × 0.8 / 1.3`, ref: { doc: 'en1995', clause: '6.1.5' } };
    case 'us':
      return { value: PSI * v * 1.67 * 0.9, how: `${v} × 1.67 × 0.9 psi`, ref: { doc: 'nds2018', clause: '3.10.2, T 4.3.1' } };
    case 'ca':
      return { value: 0.8 * v, how: `0.8 × ${v}`, ref: { doc: 'o86', clause: '6.5.7' } };
  }
}

/** Ø and thread in the lower stick, mm; the head as wide as makers of such screws have it. */
export interface Screw {
  readonly d: number;
  readonly deep: number;
  readonly head: number;
}
/** For rafters and beams, and for battens. */
export const SCREWS = { frame: { d: 8, deep: 80, head: 22 }, batten: { d: 5, deep: 40, head: 10 } } as const;

/** kN one screw holds against being pulled out, or its head being pulled through. */
export function screwHolds(code: CodeId, grade: string, { d, deep, head }: Screw): Allowed {
  const through = (10.5 * head ** 2 * 0.9) / 1.3 / 1000;
  const out = ((): Allowed => {
    const g = DENSE[grade] ?? 0.42;
    switch (code) {
      case 'ru':
        return {
          value: (1.5 * 0.8 * Math.PI * d * deep) / 1000,
          how: `1.5 × 0.8 × π × ${d} × ${deep} / 1000`,
          ref: { doc: 'sp64', clause: '8.31, T 4' },
        };
      case 'eu': {
        const f = 0.52 * d ** -0.5 * deep ** -0.1 * 310 ** 0.8 * Math.min(1, d / 8);
        return {
          value: (f * d * deep * 0.9) / 1.3 / 1000,
          how: `${n(f)} × ${d} × ${deep} × 0.9 / 1.3 / 1000`,
          ref: { doc: 'en1995', clause: '8.7.2' },
        };
      }
      case 'us': {
        const lb = 2850 * g ** 2 * (d / IN) * (deep / IN) * 3.32 * 0.65;
        return {
          value: (lb * LB) / 1000,
          how: `2850 × ${g}² × ${n(d / IN)} × ${n(deep / IN)} × 3.32 × 0.65 lb`,
          ref: { doc: 'nds2018', clause: '12.2.2' },
        };
      }
      case 'ca':
        return {
          value: (0.6 * 59 * d ** 0.82 * g ** 1.77 * deep) / 1000,
          how: `0.6 × 59 × ${d}^0.82 × ${g}^1.77 × ${deep} / 1000`,
          ref: { doc: 'o86', clause: '12.11' },
        };
    }
  })();
  return through < out.value
    ? { value: through, how: `10.5 × ${head}² × 0.9 / 1.3 / 1000`, ref: { doc: 'en1995', clause: '8.7.2 (6)' } }
    : out;
}

/**
 * kN an M12 bolt passes between two sticks side by side, across the grain of one of them. By SP 64,
 * table 18, for every code: it is on the low side of what the others give.
 */
export function boltPasses(thinner: number, thicker: number): Allowed {
  const [a, c] = [Math.min(thinner, thicker) / 10, Math.max(thinner, thicker) / 10];
  const d = 1.2;
  const bend = Math.min(2.2 * d ** 2 + 0.025 * Math.min(a, 0.6 * c) ** 2, 3.1 * d ** 2);
  const crush = Math.min(0.55 * c * d, 0.55 * a * d);
  const value = 0.66 * 0.7 * Math.min(bend, crush);
  return { value, how: `0.66 × 0.7 × ${n(Math.min(bend, crush))}`, ref: { doc: 'sp64', clause: '8.13, 8.14, T 18' } };
}
