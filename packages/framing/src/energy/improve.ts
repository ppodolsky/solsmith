import type { Command, Language, Work } from '@buildkit/script';
import { Ids, perform, ScriptError } from '@buildkit/script';
import { heatOf, type HeatReport } from '../heat/report';
import type { Material } from '../materials/materials';
import { findMaterial } from '../materials/presets';
import type { FramingModel } from '../model/model';
import { ownMaterials } from '../model/swap';
import { takeoff } from '../order/takeoff';
import { costOf, type Cost } from '../prices/cost';
import { DEARER, machinePrice, type Machine } from '../prices/energy';
import type { Project } from '../script/state';
import { energyOf, type EnergyReport } from './report';
import { waysOf, type Way } from './ways';

/**
 * What to do first so that a house takes less energy. Every way is tried on the model itself and all of
 * it is counted again, heat, energy and the order, so what comes out is what the page will say after it.
 */
export interface Improvement extends Way {
  /** kWh brought to the house, kg of CO₂, and money, less in a year. */
  readonly kWh: number;
  readonly carbon: number;
  readonly saves: number | null;
  /** Money it takes; under 0 when it is cheaper than what is there. Null when a price is missing. */
  readonly cost: number | null;
  /** Some of the cost is nobody's price, only a likely one. */
  readonly isGuess: boolean;
  /** Years until it has paid for itself, with prices as they are; null when it never does. */
  readonly payback: number | null;
  readonly after: EnergyReport;
}
/** A better class, or everything that pays for itself within so many years. */
export type Goal = 'class' | { readonly years: number };
/** Several ways together, the best for the money first. */
export interface Bundle extends Omit<Improvement, 'key' | 'change'> {
  readonly ways: readonly Way[];
  readonly reached: boolean;
}

interface State {
  readonly project: Project;
  readonly heat: HeatReport;
  readonly energy: EnergyReport;
  readonly order: Cost;
}
/** Less of what it takes now is not worth a word. */
const LITTLE = 0.002;
/** Nobody changes what warms a house for less than this: machines differ by more than that. */
const MUCH = 0.05;

/** All that is counted of a house; in turns, for each part of it takes a while. */
function* measured(project: Project, house: string | undefined): Work<State | null> {
  const { model } = project;
  const find = finderOf(model);
  const heat = heatOf(model, find, house);
  if (typeof heat === 'string') return null;
  yield;
  // pipes in the ground come with the price of the heat pump
  const loop = model.groups.find((g) => g.made?.by === 'loop')?.id;
  const order = costOf(takeoff({ ...model, items: model.items.filter((i) => !loop || i.group !== loop) }, find), model, find);
  yield;
  return { project, heat, energy: energyOf(model, heat), order };
}

/** Tries ways on one house of a project. */
class Trying {
  private constructor(
    readonly start: State,
    private readonly language: Language<Project>,
  ) {}
  /** Null when there is no house, or nobody knows where it stands. */
  static *of(project: Project, house: string | undefined, language: Language<Project>): Work<Trying | null> {
    const start = yield* measured(project, house);
    return start && new Trying(start, language);
  }

  ways(from: State): readonly Way[] {
    const { model } = from.project;
    return waysOf(model, from.heat, finderOf(model));
  }

  /** The house with these commands done; null when it cannot be, or something in it goes wrong by them. */
  *after(from: State, commands: readonly Command[]): Work<State | null> {
    const project = done(this.language, from.project, commands);
    yield;
    const next = project && (yield* measured(project, from.heat.house));
    return next && wrongIn(next.heat) <= wrongIn(from.heat) ? next : null;
  }

  gain(from: State, to: State, commands: readonly Command[]): Omit<Improvement, 'key' | 'change'> {
    const machines = [this.machines(from), this.machines(to)] as const;
    const finer = this.finer(to) - this.finer(from);
    const known = machines[0] && machines[1] && to.order.missing.length <= from.order.missing.length;
    const cost = known ? to.order.total - from.order.total + finer + machines[1].total - machines[0].total : null;
    const saves = from.energy.cost === null || to.energy.cost === null ? null : from.energy.cost - to.energy.cost;
    return {
      commands,
      kWh: from.energy.total - to.energy.total,
      carbon: from.energy.carbon - to.energy.carbon,
      saves,
      cost,
      isGuess: finer !== 0 || isGuessed(from.order, to.order) || newGuess(machines[0], machines[1]),
      payback: cost === null || saves === null || saves <= 0 ? null : Math.max(0, cost) / saves,
      after: to.energy,
    };
  }

  /** What better windows and doors cost more than those there were, where one usual price goes for both. */
  private finer({ heat, order }: State): number {
    const kinds = new Map(heat.units.map(({ unit }) => [unit.kind, unit.material] as const));
    const line = (of: Cost, id: string) => of.lines.find((l) => l.priceKey === id && l.usual);
    return [...kinds].reduce((s, [kind, now]) => {
      const was = this.start.heat.units.find((x) => x.unit.kind === kind)?.unit.material;
      const [a, b] = [was && line(this.start.order, was.id), line(order, now.id)];
      return was && a && b && a.usual === b.usual ? s + b.total! * DEARER.value.value * (was.u - now.u) : s;
    }, 0);
  }

  /** What is not in the drawing: what warms the house, what airs it, and work against leaks. */
  private machines({ project: { model }, heat, energy }: State): Machines | null {
    const { air, leak } = heat.plan;
    const area = heat.envelope.faces.reduce((s, f) => s + f.area, 0);
    const halved = Math.max(0, Math.log2(this.leakAtFirst / Math.max(0.1, leak)));
    const list: [Machine, number][] = [[energy.warmer, 1]];
    if (air !== 'natural') list.push([air, 1]);
    if (halved > 0) list.push(['tight', area * halved]);
    const priced = list.map(([what, count]) => ({ what, count, price: machinePrice(what, model) }));
    if (priced.some((p) => !p.price)) return null;
    return {
      total: priced.reduce((s, p) => s + p.count * p.price!.value, 0),
      guesses: priced.flatMap((p) => (p.price!.usual?.by === 'estimate' ? [p.what] : [])),
    };
  }
  private get leakAtFirst(): number {
    return this.start.heat.plan.leak;
  }
}
function done(language: Language<Project>, from: Project, commands: readonly Command[]): Project | null {
  try {
    return commands.reduce((p, c) => perform(language, p, c, new Ids(0)).state, from);
  } catch (e) {
    if (e instanceof ScriptError) return null;
    throw e;
  }
}
interface Machines {
  readonly total: number;
  readonly guesses: readonly Machine[];
}
const newGuess = (a: Machines | null, b: Machines | null): boolean => {
  const both = [a?.guesses ?? [], b?.guesses ?? []] as const;
  return both[0].some((g) => !both[1].includes(g)) || both[1].some((g) => !both[0].includes(g));
};
/** Whether what is bought more or less of has a price that is only likely. */
function isGuessed(before: Cost, after: Cost): boolean {
  const was = new Map(before.lines.map((l) => [l.id, l.total]));
  return after.lines.some((l) => l.usual?.by === 'estimate' && l.kind !== 'work' && Math.abs((was.get(l.id) ?? 0) - (l.total ?? 0)) > 0.01);
}
const finderOf = (model: FramingModel): ((id: string) => Material | undefined) => {
  const own = ownMaterials(model);
  return (id) => findMaterial(id, own);
};
/** Surfaces that get damp or too cold inside, and a loop that is too short. */
const wrongIn = (r: HeatReport): number =>
  r.faces.filter((f) => f.damp?.state === 'wet' || (f.skin?.spare ?? 0) < 0).length + (r.ground && !r.ground.ok ? 1 : 0);

const isWorth = ({ saves, kWh, change }: Improvement, now: EnergyReport): boolean => {
  const least = change.part === 'source' ? MUCH : LITTLE;
  return now.cost === null ? kWh > least * now.total : saves !== null && saves > least * now.cost;
};
/** Soonest paid back first; without prices, what saves most. */
const byPayback = (a: Improvement, b: Improvement): number =>
  less(a.payback ?? Infinity, b.payback ?? Infinity) || less(a.cost ?? 0, b.cost ?? 0) || less(b.kWh, a.kWh);
const less = (a: number, b: number): number => (a === b ? 0 : a < b ? -1 : 1);

/** Every way by itself, the soonest paid back first. A step at a time, for a page to stay alive. */
export function* improvementsOf(project: Project, house: string | undefined, language: Language<Project>): Work<readonly Improvement[]> {
  const trying = yield* Trying.of(project, house, language);
  if (!trying) return [];
  const { start } = trying;
  const out: Improvement[] = [];
  for (const way of trying.ways(start)) {
    const to = yield* trying.after(start, way.commands);
    if (!to) continue;
    const gain = { ...way, ...trying.gain(start, to, way.commands) };
    if (isWorth(gain, start.energy)) out.push(gain);
  }
  return out.sort(byPayback);
}

const STEPS = 40;
/** What a step is worth for its money: more is better, Infinity when it costs nothing. */
function worth(goal: Goal, from: State, to: State, g: Improvement): number {
  // a better class is no use when the house costs more to live in
  if (g.cost === null || !isWorth(g, from.energy)) return 0;
  const [a, b] = [from.energy.rating, to.energy.rating];
  const gain = goal === 'class' ? (a && b ? a.value - b.value : 0) : (g.saves ?? 0);
  if (gain <= 1e-6) return 0;
  return g.cost <= 0 ? Infinity : gain / g.cost;
}

interface Taken {
  readonly way: Way;
  readonly to: State;
}
/**
 * The way that is worth most for its money now. A way is never worth more than it was before others were
 * taken: so only the first in the row is tried again, until one stays first.
 */
function* nextBest(trying: Trying, now: State, goal: Goal, known: Map<string, number>): Work<Taken | null> {
  const least = goal === 'class' ? 0 : 1 / goal.years;
  const ways = trying.ways(now);
  const tried = new Map<string, State | null>();
  const worthOf = (w: Way) => known.get(w.key) ?? Infinity;
  for (;;) {
    const [way] = [...ways].sort((a, b) => less(worthOf(b), worthOf(a)));
    if (!way || worthOf(way) <= least) return null;
    const there = tried.get(way.key);
    if (there) return { way, to: there };
    const to = yield* trying.after(now, way.commands);
    tried.set(way.key, to);
    known.set(way.key, to ? worth(goal, now, to, { ...way, ...trying.gain(now, to, way.commands) }) : 0);
  }
}

/**
 * The best ways together: always the step that is worth most for its money next, tried on the house with
 * all steps before it, since every one leaves less for the others to save.
 */
export function* bestTogether(project: Project, house: string | undefined, language: Language<Project>, goal: Goal): Work<Bundle | null> {
  const trying = yield* Trying.of(project, house, language);
  if (!trying) return null;
  const { start } = trying;
  const { rating } = start.energy;
  const target = goal === 'class' && rating?.kind === 'class' ? rating.next?.most : undefined;
  if (goal === 'class' && target === undefined) return null;
  const isThere = (s: State) => target !== undefined && s.energy.rating!.value <= target;
  const known = new Map<string, number>();
  const taken: Taken[] = [];
  while (taken.length < STEPS && !isThere(taken.at(-1)?.to ?? start)) {
    const next = yield* nextBest(trying, taken.at(-1)?.to ?? start, goal, known);
    if (!next) break;
    taken.push(next);
  }
  if (!taken.length) return null;
  const ways = taken.map((x) => x.way);
  const commands = joined(ways.flatMap((w) => w.commands));
  // all at once comes to the same but for a loop, which is as long as the house needs in the end
  const end = yield* trying.after(start, commands);
  return end && { ...trying.gain(start, end, commands), ways, reached: goal !== 'class' || isThere(end) };
}

const ORDER = ['warmth', 'remake', 'loop', 'energy'];
/** Commands about the same thing as one: the last word about each choice counts. */
export function joined(commands: readonly Command[]): readonly Command[] {
  const by = new Map<string, Command>();
  for (const c of commands) {
    const key = JSON.stringify([c.do, ...c.args.slice(0, -1)]);
    const before = by.get(key);
    const [last, was] = [c.args.at(-1), before?.args.at(-1)] as [object, object | undefined];
    by.set(key, before ? { ...c, args: [...c.args.slice(0, -1), { ...was, ...last }] } : c);
  }
  return [...by.values()].sort((a, b) => ORDER.indexOf(a.do) - ORDER.indexOf(b.do));
}
