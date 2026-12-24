import type { PieceKind } from './kinds';
import type { SawPlan } from './map';

/** The order to saw in: the blade is set once to every angle, and once to every length that comes again and again. */
export interface SawWork {
  /** Square cuts first: then two cuts that nearly meet do not spoil each other. */
  readonly settings: readonly { readonly angle: number; readonly cuts: number; readonly marks: readonly string[] }[];
  /** A block to push against, for lengths that come often; long ones first. */
  readonly blocks: readonly { readonly marks: readonly string[]; readonly length: number; readonly count: number }[];
}

/** From so many on a block is quicker than a tape: own estimate. */
const OFTEN = 4;
/** Further away than this nobody sets a block, mm: own estimate. */
const REACH = 3000;
/** Every mitre saw turns so far, degrees; steeper cuts are marked and sawn along the line. */
export const SAW_TURNS = 45;

export function workOf({ kinds, sticks }: SawPlan): SawWork {
  const angles = new Map<number, number>();
  for (const { lines, ids } of sticks)
    for (const { angle } of lines) angles.set(Math.abs(angle), (angles.get(Math.abs(angle)) ?? 0) + ids.length);
  const cut = new Set(sticks.flatMap((s) => (s.lines.length ? s.pieces.map((p) => p.kind) : [])));
  const lengths = new Map<number, PieceKind[]>();
  for (const k of kinds)
    if (cut.has(k) && k.blank.length <= REACH) lengths.set(k.blank.length, [...(lengths.get(k.blank.length) ?? []), k]);
  const has = (k: PieceKind, angle: number) => k.angles.some((a) => Math.abs(a) === angle);
  return {
    settings: [...angles]
      .sort(([a], [b]) => a - b)
      .map(([angle, cuts]) => ({ angle, cuts, marks: kinds.filter((k) => cut.has(k) && has(k, angle)).map((k) => k.mark) })),
    blocks: [...lengths]
      .map(([length, of]) => ({ length, marks: of.map((k) => k.mark), count: of.reduce((n, k) => n + k.ids.length, 0) }))
      .filter((x) => x.count >= OFTEN),
  };
}
