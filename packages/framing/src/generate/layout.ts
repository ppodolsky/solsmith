/**
 * Centres of members set out from one end at `spacing`, as a tape is hooked on: the first and the
 * last sit flush with the ends, those between are on the module so sheet edges land on them. A
 * member that would touch the last one is left out.
 */
export function onModule(total: number, spacing: number, width: number): number[] {
  if (!(total > 0) || !(spacing > 0)) return [];
  if (total <= width) return [total / 2];
  const last = total - width / 2;
  const out = [width / 2];
  for (let x = spacing; x < last - width; x += spacing) out.push(x);
  out.push(last);
  return out;
}

/** Centres spread evenly with both ends flush, no further apart than `spacing`. */
export function evenly(total: number, spacing: number, width: number): number[] {
  if (!(total > 0) || !(spacing > 0)) return [];
  const span = total - width;
  if (span <= 0) return [total / 2];
  const n = Math.ceil(span / spacing - 1e-6);
  return Array.from({ length: n + 1 }, (_, i) => width / 2 + (span * i) / n);
}

export interface Run {
  readonly from: number;
  readonly to: number;
}

/**
 * What of a run is left when some of it is taken out; pieces shorter than `least` go as well.
 */
export function without(runs: readonly Run[], out: readonly Run[], least = 1): Run[] {
  return out
    .reduce<readonly Run[]>(
      (left, o) =>
        left.flatMap((r) =>
          o.to <= r.from || o.from >= r.to
            ? [r]
            : [
                { from: r.from, to: o.from },
                { from: o.to, to: r.to },
              ].filter((x) => x.to > x.from),
        ),
      runs,
    )
    .filter((r) => r.to - r.from >= least);
}

/**
 * Splits a run into pieces no longer than `max`, joined over supports where one is in reach.
 * `floating` counts joints that had to be made between supports.
 */
export function splitRun(from: number, to: number, supports: readonly number[], max: number): { runs: Run[]; floating: number } {
  const runs: Run[] = [];
  let at = from;
  let floating = 0;
  while (to - at > max + 1e-6 && max > 0) {
    const reach = supports.filter((s) => s > at + 1 && s <= at + max + 1e-6 && s < to - 1);
    const next = reach.length ? Math.max(...reach) : at + max;
    if (!reach.length) floating++;
    runs.push({ from: at, to: next });
    at = next;
  }
  runs.push({ from: at, to });
  return { runs, floating };
}

/** From the edge of a house to the middle of its piles, mm. */
export const PILE_EDGE = 75;
/** The step between supports over a length that are no further apart than `most`, mm, and how many there are. */
export function spread(length: number, most: number): readonly [step: number, count: number] {
  const gaps = Math.max(1, Math.ceil(length / most - 1e-6));
  return [Math.round(length / gaps), gaps + 1];
}
/** Along a house, from its corner: its piles, and what stands on them. */
export function baysOf(length: number, bay: number): number[] {
  const [step, count] = spread(length - 2 * PILE_EDGE, bay);
  return Array.from({ length: count }, (_, i) => PILE_EDGE + i * step);
}

/**
 * Boards side by side that bear as one, each `from` … `to`: they are pieced together over supports,
 * and no more than half of them at the same one where the supports allow it.
 */
export function pliesOf(from: number, to: number, supports: readonly number[], count: number, max: number) {
  const most = Math.max(1, Math.floor(count / 2));
  const joints = new Map<number, number>();
  const all = Array.from({ length: count }, () => {
    const free = supports.filter((s) => (joints.get(s) ?? 0) < most);
    const first = splitRun(from, to, free, max);
    const split = first.floating ? splitRun(from, to, supports, max) : first;
    for (const r of split.runs.slice(1)) joints.set(r.from, (joints.get(r.from) ?? 0) + 1);
    return split;
  });
  return { plies: all.map((x) => x.runs), floating: all.some((x) => x.floating > 0) };
}
