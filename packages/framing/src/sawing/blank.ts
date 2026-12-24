import { clipped, inches, type Flat } from '@buildkit/geometry';
import { RAD } from '@buildkit/geometry/vec3';
import type { StickMaterial } from '../materials/materials';
import { cutMark, type LengthUnits } from '../materials/units';
import { cutLength } from '../model/geometry';
import type { Member } from '../model/model';
import { flippedSlants, flipsOf, type Slants, type Flip } from './flips';

/** The finest mark that is measured to: a millimetre, or a sixteenth of an inch. */
export const markOf = (units: LengthUnits): number => (units === 'mm' ? 1 : inches(1 / 16));

/** A piece before anything is sawn out of it. */
export interface Blank {
  /** From tip to tip, up to the next mark: a hair long rather than short. */
  readonly length: number;
  readonly slants: Slants;
}
/** Flips after which the ends of a stick are those of its blank. */
export interface Flipped {
  readonly blank: Blank;
  readonly flips: readonly Flip[];
}

/** To a tenth of a degree, the same both ways: no saw is set finer. */
const settable = (deg: number) => (Math.sign(deg) * Math.round(Math.abs(deg) * 10 + 1e-6)) / 10 + 0;
export const angleOf = (slant: number): number => settable(Math.atan(slant) / RAD);

/**
 * What a stick is cut from, the way it is drawn whoever drew it: its near edge the longer one, its
 * square end first, and otherwise with its first tip at the near edge, where the tape is hooked.
 */
export function blankOf(m: Member, mat: StickMaterial, units: LengthUnits): Flipped {
  const exact = cutLength(m, mat);
  const mark = cutMark(exact, units);
  // a whole 16 ft stick is 4876.8: rounding up must not make it longer than itself
  const length = mat.stock.find((l) => exact <= l + 0.01 && l < mark) ?? mark;
  const own: Slants = [Math.tan(settable(m.cutStart) * RAD), Math.tan(settable(m.cutEnd) * RAD)];
  const ways = flipsOf(mat).map((flip) => ({ flip, slants: flippedSlants(own, flip) }));
  const rank = ([a, b]: Slants) => [b - a, Math.abs(a), -a];
  const best = ways.reduce((p, q) => (isBefore(rank(q.slants), rank(p.slants)) ? q : p)).slants;
  const isBest = ([a, b]: Slants) => Math.abs(a - best[0]) < 1e-9 && Math.abs(b - best[1]) < 1e-9;
  return { blank: { length, slants: best }, flips: ways.filter((w) => isBest(w.slants)).map((w) => w.flip) };
}
function isBefore(a: readonly number[], b: readonly number[]): boolean {
  const at = a.findIndex((v, i) => Math.abs(v - b[i]!) > 1e-9);
  return at >= 0 && a[at]! < b[at]!;
}

/** Where the ends of a blank cross a line `up` from its middle, mm from its first tip. */
export function endsAt({ length, slants: [a, b] }: Blank, high: number, up: number): readonly [number, number] {
  return [(high / 2) * Math.abs(a) + up * a, length - (high / 2) * Math.abs(b) + up * b];
}
/** The larger face of a blank: along it from its first tip, and up from its middle line. */
export function blankOutline(blank: Blank, high: number): Flat[] {
  const h = high / 2;
  const [low, top] = [endsAt(blank, high, -h), endsAt(blank, high, h)];
  if (low[1] > low[0] && top[1] > top[0]) return [[low[0], -h], [low[1], -h], [top[1], h], [top[0], h]]; // prettier-ignore
  // so short that its cuts cross
  const whole: Flat[] = [[0, -h], [blank.length, -h], [blank.length, h], [0, h]]; // prettier-ignore
  const start = clipped(whole, ([x, u]) => x - endsAt(blank, high, u)[0]);
  return clipped(start, ([x, u]) => endsAt(blank, high, u)[1] - x);
}
/** Whether both edges are there, so that others can lie close to its slanted ends. */
export const isRegular = (blank: Blank, high: number): boolean =>
  [-high / 2, high / 2].every((up) => {
    const [a, b] = endsAt(blank, high, up);
    return b >= a;
  });

/** A length in parts of an inch as builders say a slope: 26.6° is 6 in 12. */
export const inTwelve = (deg: number): number => Math.round(Math.tan(Math.abs(deg) * RAD) * 12 * 4) / 4;
