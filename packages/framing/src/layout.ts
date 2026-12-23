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
