import { AIR_PUMP, GROUND_LOOP } from '../matter/heat';
import { lineResponse, neighbours, pumpFactor, type Ground } from './borehole';
import { groundTemperature } from './ground';

/**
 * A heat pump on pipes in the ground, month by month over the years: what it takes cools the ground,
 * colder ground makes it work harder, and over the summer the ground gets some of it back.
 */
export type Loop =
  | {
      readonly kind: 'holes';
      readonly holes: number;
      /** m, each and between them, and m across. */
      readonly deep: number;
      readonly apart: number;
      readonly hole: number;
      /** K for every W/m between the liquid and the wall of the hole. */
      readonly resistance: number;
    }
  | {
      readonly kind: 'field';
      /** m of pipe, how deep it lies, between its runs, and across. */
      readonly pipe: number;
      readonly depth: number;
      readonly step: number;
      readonly d: number;
    };

export interface Place {
  readonly ground: Ground;
  /** °C of the air over the year, and from that to its coldest month. */
  readonly mean: number;
  readonly swing: number;
  /** How deep it freezes, m, where that is known: snow, and water that gives off heat as it freezes, keep it warmer than the air would. */
  readonly frost?: number | null;
}
export interface Demand {
  /** kWh of heat in every month, and °C of the water that brings it. */
  readonly rooms: readonly number[];
  readonly flow: readonly number[];
  /** kWh in a month for hot water, and its °C. */
  readonly water: number;
  readonly hot: number;
}
export interface PumpYear {
  /** Mean °C of the liquid in the pipes, by month. */
  readonly liquid: readonly number[];
  /** Heat for every kWh of electricity, and kWh of that electricity. */
  readonly factor: readonly number[];
  readonly electricity: readonly number[];
  /** Heat over electricity for the whole year. */
  readonly whole: number;
  /** Of the ground round the pipes at the end of its coldest month, had nothing been taken: °C. */
  readonly untouched: number;
}

const HOURS = 730.5;
const MONTH = HOURS * 3600; // s

const RUNS = 30; // on each side that still tell
/**
 * K for every W/m that runs of pipe side by side cool the ground round them after `time`: each of them a line, with
 * another one as far above the surface, which holds that to its own temperature. In the end it is what is known of
 * pipes in a row under a surface (Incropera, T 4.1, case 6).
 */
export function fieldResponse(g: Ground, d: number, depth: number, step: number, time: number): number {
  let all = 0;
  for (let i = -RUNS; i <= RUNS; i++) {
    const r = i ? Math.abs(i) * step : d / 2;
    all += lineResponse(g, r, time) - lineResponse(g, Math.hypot(r, 2 * depth), time);
  }
  return all;
}

/** Undisturbed °C of deep ground: a little warmer than the air, for the snow on it. */
export const deepGround = (mean: number): number => mean + GROUND_LOOP.warmer.value;

/** Swing of the surface that lets the ground freeze as deep as it is known to, K; never more than that of the air. */
export function surfaceSwing(deep: number, air: number, frost: number | null, g: Ground): number {
  if (frost === null || frost <= 0 || deep <= 0) return air;
  const damp = Math.sqrt(Math.PI / (365.25 * (g.lambda / g.capacity) * 86_400));
  return Math.min(air, deep * Math.exp(frost * damp));
}

/** The first year and the last of so many. */
export function pumpYears(loop: Loop, place: Place, want: Demand, years: number): { readonly first: PumpYear; readonly last: PumpYear } {
  const n = years * 12;
  const g = place.ground;
  const metres = loop.kind === 'holes' ? loop.holes * loop.deep : loop.pipe;
  // what a steady pull of 1 W/m has done after k months
  const after = (() => {
    if (loop.kind === 'field') {
      return Array.from({ length: n + 1 }, (_, k) => (k ? fieldResponse(g, loop.d, loop.depth, loop.step, k * MONTH) : 0));
    }
    const near = neighbours(loop.holes, loop.apart);
    return Array.from({ length: n + 1 }, (_, k) =>
      k ? lineResponse(g, loop.hole / 2, k * MONTH) + near.reduce((s, d) => s + lineResponse(g, d, k * MONTH), 0) : 0,
    );
  })();
  const own = loop.kind === 'holes' ? loop.resistance : 0;
  const deep = deepGround(place.mean);
  const swing = surfaceSwing(deep, place.swing, place.frost ?? null, g);
  const untouched = (month: number) =>
    loop.kind === 'holes' ? deep : groundTemperature(deep, swing, loop.depth, (month + 0.5) * (365.25 / 12) - 15, g.lambda, g.capacity);

  const pulls: number[] = [];
  const out: { liquid: number; factor: number; electricity: number }[] = [];
  for (let k = 0; k < n; k++) {
    const m = k % 12;
    // everything that was taken before still tells
    let before = 0;
    for (let j = 0; j < k; j++) before += pulls[j]! * (after[k + 1 - j]! - after[k - j]!);
    const [rooms, water] = [want.rooms[m]!, want.water];
    let liquid = untouched(m) - before;
    let electricity = 0;
    let pull = 0;
    for (let i = 0; i < 12; i++) {
      electricity = rooms / pumpFactor(liquid, want.flow[m]!) + water / pumpFactor(liquid, want.hot);
      pull = ((rooms + water - electricity) * 1000) / HOURS / metres;
      const next = untouched(m) - before - pull * (after[1]! + own);
      if (Math.abs(next - liquid) < 0.01) break;
      liquid = (liquid + next) / 2;
    }
    pulls.push(pull);
    out.push({ liquid, electricity, factor: electricity > 0 ? (rooms + water) / electricity : 0 });
  }
  const year = (from: number): PumpYear => {
    const months = out.slice(from, from + 12);
    const used = months.reduce((s, o) => s + o.electricity, 0);
    const heat = want.rooms.reduce((s, q) => s + q, 0) + 12 * want.water;
    return {
      liquid: months.map((o) => o.liquid),
      factor: months.map((o) => o.factor),
      electricity: months.map((o) => o.electricity),
      whole: used > 0 ? heat / used : 0,
      untouched: Math.min(...months.map((_, m) => untouched(m))),
    };
  };
  return { first: year(0), last: year(n - 12) };
}

/** The same for a heat pump that takes its heat from the air outside, °C; never less than a plain heater gives. */
export function airPumpFactor(air: number, sink: number): number {
  const [a, b, c] = AIR_PUMP.curve.value;
  const k = Math.max(AIR_PUMP.least.value, sink - air);
  return Math.max(1, AIR_PUMP.real.value * (a + b * k + c * k * k));
}

/** kWh in a month to warm so many litres a day from cold. */
export const waterHeat = (litres: number, cold: number, hot: number): number => ((litres * 4.186 * (hot - cold)) / 3600) * (365.25 / 12);
