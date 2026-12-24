import { PRACTICE } from '@buildkit/norms';
import {
  boreLength,
  boreResistance,
  GROUND_LOOP,
  lineResponse,
  pumpYears,
  waterHeat,
  type Ground,
  type Loop,
  type PumpYear,
  type SoilId,
} from '@buildkit/physics';
import type { LoopKind, LoopSpec } from '../generate/loop';
import type { StickMaterial } from '../materials/materials';
import type { HeatPlan } from '../model/model';

/** A heat pump on pipes in the ground: how much pipe a house needs, and what comes of it over the years. */
export interface PumpHouse {
  /** W on the coldest day, and kWh of every month. */
  readonly peak: number;
  readonly rooms: readonly number[];
  readonly inside: number;
  readonly design: number;
  readonly monthly: readonly number[];
  readonly mean: number;
  readonly swing: number;
  /** How deep the ground freezes, m. */
  readonly frost: number | null;
}
export interface GroundHeat {
  readonly loop: Pick<LoopSpec, 'kind' | 'holes' | 'deep' | 'apart' | 'length' | 'width' | 'step' | 'depth'>;
  readonly ground: Ground;
  /** kW of heat the pump gives at most: rooms on the coldest day, and hot water beside them. */
  readonly power: number;
  /** W out of every metre of hole or pipe on that day, and metres of them. */
  readonly perMetre: number;
  readonly metres: number;
  readonly first: PumpYear;
  readonly last: PumpYear;
  readonly years: number;
  /** °C of the liquid at its coldest in the last year; it has to stay over `least`. */
  readonly coldest: number;
  readonly least: number;
  readonly ok: boolean;
  /** kWh of heat a year. */
  readonly heat: number;
}

export const YEARS = 25;
const HOLE = 0.13; // m across
const HOUR = 3600;
const PEAK = 6 * HOUR;
const MONTH_HOURS = 730.5;

/** W/(m·K) and J/(m³·K) of the ground, by what a spade tells of it (ISO 13370, table 7). */
export function groundOfSoil(soil: SoilId | undefined): Ground {
  if (soil === 'firm' || soil === 'soft' || soil === 'sandyLoam') return { lambda: 1.5, capacity: 3e6 };
  return { lambda: 2, capacity: 2e6 };
}

/** °C of the heating water in a month: the colder it is, the warmer. */
export const flowIn = (t: number, h: Pick<PumpHouse, 'inside' | 'design'>, flow: number): number => {
  const { value: mild } = PRACTICE.curve;
  const share = Math.min(1, Math.max(0, (h.inside - t) / (h.inside - h.design)));
  return mild + (flow - mild) * share;
};

type Pipe = Pick<StickMaterial, 'width' | 'profile'>;
const pipeOf = (m: Pipe) => ({ d: m.width / 1000, wall: (m.profile?.shape === 'pipe' ? m.profile.wall : 3) / 1000 });

export function groundHeat(loop: GroundHeat['loop'], pipe: Pipe, ground: Ground, h: PumpHouse, plan: HeatPlan): GroundHeat {
  const { litres, hot, cold } = PRACTICE.water.value;
  const water = waterHeat(litres * plan.people, cold, hot);
  const p = pipeOf(pipe);
  const resistance = boreResistance(HOLE, p, GROUND_LOOP.grout.value);
  const metres = metresOf(loop);
  const real: Loop =
    loop.kind === 'holes'
      ? { kind: 'holes', holes: loop.holes, deep: (loop.deep - loop.depth) / 1000, apart: loop.apart / 1000, hole: HOLE, resistance }
      : { kind: 'field', pipe: metres, depth: loop.depth / 1000, step: loop.step / 1000, d: p.d };
  const { first, last } = pumpYears(
    real,
    { ground, mean: h.mean, swing: h.swing, frost: h.frost },
    { rooms: h.rooms, flow: h.monthly.map((t) => flowIn(t, h, plan.flow)), water, hot },
    YEARS,
  );
  // on the coldest day it pulls harder than over the month, for some hours
  const power = h.peak + (water * 1000) / MONTH_HOURS;
  const worst = last.liquid.indexOf(Math.min(...last.liquid));
  const cop = Math.max(1.5, last.factor[worst]!);
  const pull = (power * (1 - 1 / cop)) / metres;
  const usual = ((h.rooms[worst]! + water - last.electricity[worst]!) * 1000) / MONTH_HOURS / metres;
  const quick = lineResponse(ground, (real.kind === 'holes' ? HOLE : p.d) / 2, PEAK) + (real.kind === 'holes' ? resistance : 0);
  const coldest = last.liquid[worst]! - Math.max(0, pull - usual) * quick;
  const least = leastOf(loop.kind);
  return {
    loop,
    ground,
    power,
    perMetre: pull,
    metres,
    first,
    last,
    years: YEARS,
    coldest,
    least,
    ok: coldest >= least - 0.05,
    heat: h.rooms.reduce((s, q) => s + q, 0) + 12 * water,
  };
}

/** °C that the liquid may cool to: round a field of pipe the ground may freeze, round a hole it must not. */
const leastOf = (kind: LoopKind): number => (kind === 'holes' ? PRACTICE.coldest : PRACTICE.coldestField).value;

/** m of holes, or of pipe in a field. */
export function metresOf(s: GroundHeat['loop']): number {
  if (s.kind === 'holes') return (s.holes * (s.deep - s.depth)) / 1000;
  const runs = Math.floor(s.width / s.step) + 1;
  return (runs * s.length + (runs - 1) * s.step) / 1000;
}

const APART = 6000;
const FIELD = { step: 1000, least: 1200, below: 200 };

/** The smallest loop that keeps the liquid warm enough over the years. */
export function fitLoop(kind: LoopKind, pipe: Pipe, ground: Ground, h: PumpHouse, plan: HeatPlan): GroundHeat {
  const [deepest, shallowest] = PRACTICE.holeDeep.value as readonly [number, number];
  const trench = Math.round(Math.max(FIELD.least, (h.frost ?? 0) * 1000 + FIELD.below) / 100) * 100;
  const at = (n: number): GroundHeat['loop'] => {
    const plain = { apart: APART, step: FIELD.step, depth: trench, holes: 1, deep: 0, length: 0, width: 0 };
    if (kind === 'holes') {
      const holes = Math.max(1, Math.ceil(n / deepest));
      return { ...plain, kind, holes, deep: Math.max(shallowest, Math.ceil(n / holes / 5) * 5) * 1000 + trench };
    }
    // a field about as wide as it is long
    const runs = Math.max(2, Math.ceil(Math.sqrt((n * 1000) / FIELD.step)));
    return { ...plain, kind, width: (runs - 1) * FIELD.step, length: Math.max(4000, Math.ceil(n / runs) * 1000) };
  };
  const pull = { year: (h.rooms.reduce((s, q) => s + q, 0) * 1000 * 0.7) / 8766, month: h.peak * 0.4, peak: h.peak * 0.7 };
  const first = boreLength(ground, { hole: HOLE, resistance: 0.13, holes: 1, apart: 6 }, pull, h.mean + 1, leastOf(kind));
  let [low, high] = [10, Number.isFinite(first) ? Math.max(40, first * 2) : 400];
  const tried = (n: number) => groundHeat(at(n), pipe, ground, h, plan);
  const start = tried(high);
  let best = start;
  for (let i = 0; i < 6 && !best.ok; i++) {
    low = high;
    best = tried((high *= 2));
  }
  // where the ground itself is as cold as the liquid may get, no length is enough: no use in a huge one
  if (!best.ok) return start;
  for (let i = 0; i < 9 && best.ok && high - low > 5; i++) {
    const mid = (low + high) / 2;
    const x = tried(mid);
    if (x.ok) [high, best] = [mid, x];
    else low = mid;
  }
  return best;
}
