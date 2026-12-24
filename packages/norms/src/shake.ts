import { G } from '@buildkit/physics';
import { EN1995, NBC9, PRACTICE, SP20 } from './library';
import { interpolate, n } from './math';
import type { Allowed, CodeId, FloorUse } from './types';

/** A joist of a floor as the rules about springy floors see it. Millimetres, MPa and kPa. */
export interface Springy {
  readonly span: number;
  /** Between joists. */
  readonly apart: number;
  readonly width: number;
  readonly height: number;
  readonly e: number;
  /** Of the boards on the joists; 0 when there are none. */
  readonly boards: number;
  readonly use: FloorUse;
  /** Own weight and people, as the code states them. */
  readonly dead: number;
  readonly live: number;
}

/** How a floor springs, `is`, and how it may: mm it goes down by, how often it swings, or its span, mm. */
export interface Shake extends Allowed {
  readonly use: number;
  readonly is: number;
  readonly unit: 'mm' | 'Hz' | 'span';
}

const inertia = (width: number, height: number) => (width * height ** 3) / 12;
const evenSag = (q: number, j: Springy) => (5 * q * (j.apart / 1000) * j.span ** 4) / (384 * j.e * inertia(j.width, j.height));

/** SP 20: under one person who walks and what is there every day the floor may go down by no more than people do not feel. */
function russian(j: Springy): Shake {
  const { people, crowd, live, steps, person, k, sag } = SP20.shake.value;
  const p = j.use === 'crowd' ? crowd : people;
  const p1 = live * j.live;
  const b = k * Math.sqrt(person / (p * (j.apart / 1000) * (j.span / 1000)));
  const all = p + p1 + j.dead;
  const allowed = (1000 * G * all) / (sag * steps ** 2 * (b * p + p1 + j.dead));
  const is = evenSag(all, j);
  const how = `${n(G)} × ${n(all)} / (${sag} × ${steps}² × (${n(b, 0)} × ${p} + ${n(p1 + j.dead)}))`;
  return { is, value: allowed, use: is / allowed, unit: 'mm', how, ref: { doc: 'sp20', clause: SP20.shake.clause } };
}

/** EN 1995: no slower than 8 Hz, and under 1 kN no lower than the British and the Irish annex let it. */
function european(j: Springy): Shake {
  const ei = j.e * inertia(j.width, j.height);
  const [span, kg] = [j.span / 1000, (j.dead * 1000) / G];
  const hertz = (Math.PI / (2 * span ** 2)) * Math.sqrt(ei / 1e6 / (j.apart / 1000) / kg);
  const least = EN1995.shake.value;
  const { short, to, a, b, share, ln, least: few, shear } = EN1995.shakeSag.value;
  const across = (PRACTICE.boards.value * j.boards ** 3 * 1000) / 12;
  const taken = across ? Math.min(1, Math.max(few, share - ln * Math.log((14 * across) / j.apart ** 4))) : 1;
  const is = (1000 * taken * j.span ** 3 * shear) / (48 * ei);
  const allowed = j.span <= to ? short : a / j.span ** b;
  const slow = least / hertz;
  return slow > is / allowed
    ? { is: hertz, value: least, use: slow, unit: 'Hz', how: '', ref: { doc: 'en1995', clause: EN1995.shake.clause } }
    : { is, value: allowed, use: is / allowed, unit: 'mm', how: `1 × ${n(taken)}`, ref: { doc: 'en1995', clause: '7.3.3 (2), NA' } };
}

/** The span up to which a floor does not feel springy, by the note to the Canadian span tables, mm. */
export function firmSpan(j: Pick<Springy, 'width' | 'height' | 'e' | 'apart' | 'boards'>): number {
  const { sag, b, apart, thin, thick, least, depth } = NBC9.shake.value;
  const under = (height: number) => ((48 * sag * j.e * inertia(j.width, height)) / 1000) ** (1 / 3);
  const line = (of: readonly number[]) =>
    interpolate(
      apart.map((s, i) => [s, of[i]!] as const),
      j.apart,
    );
  const a = line(j.boards >= thick.boards ? thick.a : thin.a);
  const [own, usual] = [under(j.height), under(depth)];
  const most = least / (least * Math.exp(-a) * usual ** -b) ** (1 / (1 - b));
  return Math.min(Math.exp(a - b * Math.log(own / usual)), most) * own;
}
const canadian = (j: Springy): Shake => {
  const value = firmSpan(j);
  return { is: j.span, value, use: j.span / value, unit: 'span', how: '', ref: { doc: 'nbc9', clause: NBC9.shake.clause } };
};

const RULES: Readonly<Partial<Record<CodeId, (j: Springy) => Shake>>> = { ru: russian, eu: european, ca: canadian };
const LIVED_IN: readonly FloorUse[] = ['home', 'office', 'crowd', 'balcony'];

/** Whether a floor is too springy to walk on; null where the code has no simple rule, and for attics. */
export const shakes = (code: CodeId, j: Springy): Shake | null => (LIVED_IN.includes(j.use) ? (RULES[code]?.(j) ?? null) : null);
