import type { Run } from './layout';

/** Where a beam rests: on posts that are there already, and on piles of its own between those. Along the beam, mm. */
export interface RestsSpec {
  /** Between two rests at most. */
  readonly bay: number;
  /** From the end of a beam to its first pile, as a rule. */
  readonly inset: number;
  /** Half of a pile's shaft: its middle is that far from the end at least. */
  readonly shaft: number;
  /** Between two piles at least, and whether they may be so near that this is what counts at a short beam. */
  readonly step: number;
  readonly isSpaced: boolean;
  /** What is in the way of a pile there: its id, '' for another pile of the same deck, null for nothing. */
  readonly who: (u: number) => string | null;
}
export interface Rests {
  /** Piles of its own, and those with the posts. */
  readonly own: readonly number[];
  readonly all: readonly number[];
}
/** Where there is no room for a pile within the bay, a beam may go on for so much more: whether it holds is for its checks to say. */
const LONGER = 1.5;
/** Of a bay, that a beam goes past its last rest at most. */
const FREE = 0.6;

/** The places, or what is in the way of them. */
export function restsUnder(line: Run, props: readonly number[], s: RestsSpec): Rests | { readonly blocked: string | null } {
  let blocked: string | null = null;
  for (const bay of s.isSpaced ? [s.bay, s.bay * LONGER] : [s.bay])
    // where one had to move far, the next try has one more
    for (let more = 0; more < 3; more++) {
      const found = placed(line, props, { ...s, bay }, more);
      if ('own' in found) return found;
      blocked = found.blocked ?? blocked;
    }
  return { blocked };
}

function placed(line: Run, props: readonly number[], s: RestsSpec, more: number): Rests | { readonly blocked: string | null } {
  const { bay, shaft, step, who } = s;
  const long = line.to - line.from;
  const usual = Math.min(s.inset, bay / 4, long / 5);
  // two piles of a short beam go as far apart as they can
  const end = s.isSpaced && long - 2 * usual < step + 1 ? Math.max(shaft, (long - step) / 2 - 1) : usual;
  const reach = Math.max(end, bay * (s.isSpaced ? FREE : 1 / 3)) + 1;
  const own: number[] = [];
  let blocked: string | null = null;
  const [least, most] = [line.from + Math.min(shaft, end), line.to - Math.min(shaft, end)];
  const nodes = [null, ...props, null];
  nodes.slice(1).forEach((next, i) => {
    const before = nodes[i] ?? null;
    const isNear = (before !== null && line.to - before <= reach) || (next !== null && next - line.from <= reach);
    if ((before === null) !== (next === null) && isNear) return;
    const [a, b] = [before ?? line.from + end, next ?? line.to - end];
    // of a beam on piles alone this is said as it always was: to the last digit
    const between = before === null && next === null ? long - 2 * end : b - a;
    const gaps = Math.max(1, Math.ceil(between / bay - 1e-6)) + (!s.isSpaced || between > bay / 2 ? more : 0);
    const by = between / gaps;
    for (let k = before === null ? 0 : 1; k <= (next === null ? gaps : gaps - 1); k++) {
      const want = a + by * k;
      const far = Math.ceil(Math.min(by / 2, 900) / 25);
      const tries = Array.from({ length: 2 * far + 1 }, (_, n) => want + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 25);
      const last = own.at(-1) ?? -Infinity;
      const at = tries.find((u) => u >= least - 0.5 && u <= most + 0.5 && u - last > step && who(u) === null);
      if (at === undefined) blocked = who(want) ?? '';
      else own.push(at);
    }
  });
  const all = [...own, ...props].sort((p, q) => p - q);
  const widest = Math.max(0, ...all.slice(1).map((u, i) => u - all[i]!));
  const isEnough = all.length > 1 && widest <= bay + 1 && all[0]! - line.from <= reach && line.to - all.at(-1)! <= reach;
  return isEnough ? { own, all } : { blocked };
}
