import { densityOf, flowThrough, type Through, type Went } from './links';

/**
 * Air in rooms, attics, ducts and outside, joined by whatever lets it through: pressures at which as
 * much comes into every place as leaves it. Wind, warmth and fans act at once. The method is that of
 * AIRNET and CONTAM (Walton, NISTIR 89-4072): Newton's, with a step cut short where it would overshoot.
 * As every link lets more through at more pressure, there is one answer, and each step comes nearer.
 */
export interface AirPlace {
  readonly id: string;
  /** °C. */
  readonly t: number;
  /** Pa at level 0; what is outside has it from the wind, and everything else is looked for. */
  readonly pressure?: number;
}
export interface AirLink {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** Levels of its two ends, m; of an opening, its sill. */
  readonly at: number;
  readonly end?: number;
  readonly by: Through;
  /** °C of the air in a duct that rises; that of `from` when left out. */
  readonly t?: number;
}
export interface Flowed extends Went {
  readonly id: string;
  /** Pa between its ends that push air through it. */
  readonly pressure: number;
}
export interface Solved {
  /** Whether as much comes into every place as leaves it; the flows of a network that does not are no good. */
  readonly converged: boolean;
  /** kg/s that are left over at the worst place. */
  readonly rest: number;
  readonly steps: number;
  /** Pa at level 0 over the air outside there. */
  readonly pressures: Readonly<Record<string, number>>;
  readonly links: readonly Flowed[];
}

const G = 9.80665;
const STEPS = 60;
const FINE = 1e-7; // kg/s, and that share of all that goes round

export function airflows(places: readonly AirPlace[], links: readonly AirLink[]): Solved {
  const known = new Map(places.map((p) => [p.id, p]));
  const free = places.filter((p) => p.pressure === undefined);
  const index = new Map(free.map((p, i) => [p.id, i]));
  const placeOf = (id: string): AirPlace => {
    const p = known.get(id);
    if (!p) throw new Error(`no place ${id}`);
    return p;
  };
  const ready = links.map((l) => {
    const [a, b] = [placeOf(l.from), placeOf(l.to)];
    const end = l.end ?? l.at;
    // the columns of air under both ends, and the one in the link itself
    const lift = G * (densityOf(b.t) * end - densityOf(a.t) * l.at - densityOf(l.t ?? a.t) * (end - l.at));
    return { l, a, b, i: index.get(l.from), j: index.get(l.to), lift };
  });
  const at = (p: readonly number[], i: number | undefined, place: AirPlace) => (i === undefined ? place.pressure! : p[i]!);

  /** What is left over at each place, and what goes through each link. */
  const run = (p: readonly number[]) => {
    const over = free.map(() => 0);
    let round = 0;
    const went = ready.map(({ l, a, b, i, j, lift }): Flowed => {
      const pressure = at(p, i, a) - at(p, j, b) + lift;
      const w = flowThrough(l.by, pressure, a, b);
      const net = w.there - w.back;
      if (i !== undefined) over[i]! -= net;
      if (j !== undefined) over[j]! += net;
      round += w.there + w.back;
      return { id: l.id, pressure, ...w };
    });
    return { over, went, rest: Math.max(0, ...over.map(Math.abs)), round };
  };

  let p: readonly number[] = free.map(() => 0);
  let now = run(p);
  let steps = 0;
  const isFine = () => now.rest <= FINE * (1 + now.round);
  while (!isFine() && steps < STEPS) {
    steps++;
    const j = free.map(() => free.map(() => 0));
    ready.forEach(({ i, j: k }, n) => {
      const { slope } = now.went[n]!;
      if (i !== undefined) j[i]![i]! += slope;
      if (k !== undefined) j[k]![k]! += slope;
      if (i !== undefined && k !== undefined) {
        j[i]![k]! -= slope;
        j[k]![i]! -= slope;
      }
    });
    const way = solveEven(j, now.over);
    if (!way) break; // a place that nothing joins to the rest
    const step = shorten(p, way, now.over, run);
    p = p.map((v, i) => v + step * way[i]!);
    now = run(p);
  }
  return {
    converged: isFine(),
    rest: now.rest,
    steps,
    pressures: Object.fromEntries(places.map((x) => [x.id, at(p, index.get(x.id), x)])),
    links: now.went,
  };
}

type Run = (p: readonly number[]) => { readonly over: readonly number[] };
/**
 * How much of a step to take. Along it what is left over only falls and then turns round; where it
 * has turned further than half of what it was, the step was too long, and the turn is looked for.
 */
function shorten(p: readonly number[], way: readonly number[], over: readonly number[], run: Run): number {
  const along = (o: readonly number[]) => o.reduce((s, v, i) => s + v * way[i]!, 0);
  const first = along(over);
  const left = (t: number) => along(run(p.map((v, i) => v + t * way[i]!)).over);
  if (left(1) >= -0.5 * first) return 1;
  let [a, b] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const t = (a + b) / 2;
    const v = left(t);
    if (Math.abs(v) <= 0.25 * first) return t;
    if (v > 0) a = t;
    else b = t;
  }
  return (a + b) / 2;
}

/** Solves an even matrix that is heavy on its diagonal; null when it has no answer. */
function solveEven(matrix: readonly (readonly number[])[], right: readonly number[]): number[] | null {
  const m = matrix.map((row, i) => [...row, right[i]!]);
  const n = m.length;
  const scale = Math.max(...matrix.map((row, i) => row[i]!));
  for (let i = 0; i < n; i++) {
    const pivot = m[i]![i]!;
    if (!(pivot > 1e-13 * scale)) return null;
    for (let r = i + 1; r < n; r++) {
      const f = m[r]![i]! / pivot;
      if (f) for (let c = i; c <= n; c++) m[r]![c]! -= f * m[i]![c]!;
    }
  }
  const x = right.map(() => 0);
  for (let i = n - 1; i >= 0; i--) {
    let s = m[i]![n]!;
    for (let c = i + 1; c < n; c++) s -= m[i]![c]! * x[c]!;
    x[i] = s / m[i]![i]!;
  }
  return x;
}
