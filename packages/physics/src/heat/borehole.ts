import { GROUND_LOOP } from '../matter/heat';

/** A pipe with a cold liquid in the ground: metres, W, W/(m·K), J/(m³·K), °C, seconds. */

/** The exponential integral E₁, Abramowitz and Stegun 5.1.53 and 5.1.56. */
export function e1(x: number): number {
  if (x <= 0) return Infinity;
  if (x <= 1) {
    const c = [-0.57721566, 0.99999193, -0.24991055, 0.05519968, -0.00976004, 0.00107857];
    return c.reduce((s, a, i) => s + a * x ** i, 0) - Math.log(x);
  }
  const p = x ** 4 + 8.5733287401 * x ** 3 + 18.059016973 * x ** 2 + 8.6347608925 * x + 0.2677737343;
  const q = x ** 4 + 9.5733223454 * x ** 3 + 25.6329561486 * x ** 2 + 21.0996530827 * x + 3.9584969228;
  return (Math.exp(-x) / x) * (p / q);
}

export interface Ground {
  readonly lambda: number;
  readonly capacity: number;
}
/** How much colder ground gets `r` m from a line that has taken heat for `time`, K for every W/m. */
export const lineResponse = (g: Ground, r: number, time: number): number =>
  e1((r * r * g.capacity) / (4 * g.lambda * time)) / (4 * Math.PI * g.lambda);

/** K for every W/m between the liquid in a U of two pipes and the wall of its hole (Paul 1996). */
export function boreResistance(hole: number, pipe: { readonly d: number; readonly wall: number }, grout: number): number {
  const { shape, power } = GROUND_LOOP.bore.value;
  const plastic = Math.log(pipe.d / (pipe.d - 2 * pipe.wall)) / (4 * Math.PI * GROUND_LOOP.pipe.value);
  return plastic + 1 / (shape * (hole / pipe.d) ** power * grout);
}

export interface Pull {
  /** W out of the ground: over the years, over the coldest month, and at the peak. */
  readonly year: number;
  readonly month: number;
  readonly peak: number;
}
const HOUR = 3600;
/** Ten years, a month and six hours: how long each has been going when it is coldest. */
const LONG = { year: 10 * 365.25 * 24 * HOUR, month: 730 * HOUR, peak: 6 * HOUR };

/**
 * Metres of holes that keep the liquid at `least` on the coldest day after ten years: pulls of three
 * lengths on top of each other (Kavanaugh), and holes `apart` that cool each other.
 */
export function boreLength(
  g: Ground,
  o: { readonly hole: number; readonly resistance: number; readonly holes: number; readonly apart: number },
  pull: Pull,
  ground: number,
  least: number,
): number {
  if (ground <= least) return Infinity;
  const r = o.hole / 2;
  const at = (time: number) => lineResponse(g, r, time);
  // each pull goes on from where the longer one has got to
  const [long, mid, short] = [
    at(LONG.year + LONG.month + LONG.peak) - at(LONG.month + LONG.peak),
    at(LONG.month + LONG.peak) - at(LONG.peak),
    at(LONG.peak),
  ];
  const others = neighbours(o.holes, o.apart).reduce((s, d) => s + lineResponse(g, d, LONG.year), 0);
  return (pull.year * (long + others) + pull.month * mid + pull.peak * (short + o.resistance)) / (ground - least);
}

/** Distances from the hole that has most of them round it to the others, set out in a square. */
export function neighbours(holes: number, apart: number): number[] {
  const side = Math.ceil(Math.sqrt(holes));
  const at = Array.from({ length: holes }, (_, i) => [i % side, Math.floor(i / side)] as const);
  const far = (i: number) => at.flatMap((p, k) => (k === i ? [] : [Math.hypot(p[0] - at[i]![0], p[1] - at[i]![1]) * apart]));
  return at.map((_, i) => far(i)).reduce((a, b) => (sumInverse(b) > sumInverse(a) ? b : a), []);
}
const sumInverse = (d: readonly number[]) => d.reduce((s, x) => s + 1 / x, 0);

/** Heat given for every kWh of electricity between two liquids, °C; a real pump gets a part of what an ideal one would. */
export function pumpFactor(source: number, sink: number): number {
  const { share, across } = GROUND_LOOP.pump.value;
  return (share * (sink + across + 273.15)) / Math.max(5, sink - source + 2 * across);
}
