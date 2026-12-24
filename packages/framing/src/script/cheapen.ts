import { command, DoneWith, outcome, ScriptError, type Command, type Json } from '@buildkit/script';
import {
  drawnPlan,
  faults,
  freeOf,
  hasLoads,
  holds,
  Measure,
  refitted,
  search,
  wishAgain,
  worked,
  type Choice,
  type Design,
  type LeftWhy,
  type Problem,
} from '../design';
import type { Find } from '../design/measure';
import { SpecError } from '../generate/builder';
import { memberLength } from '../model/geometry';
import type { FramingModel, Group, Item, Made, Member, Role } from '../model/model';
import { piecesOf } from '../model/recipes';
import { offered } from '../model/swap';
import { moneyOf } from '../prices';
import { BUILD, changedByHand } from './build';
import { checked, finder, idsOf, materialIn, optionsOf, some, textOf, whatOf } from './read';
import { change, type Project, type Verbs } from './state';
import { safetyIn, sayDesign } from './worked';

/**
 * The cheapest sizes that hold for anything there is. What was made as a whole and is as it was made
 * is made again, with all that can be worked out about it open; everything else, by whom it may be
 * drawn, keeps its places and gets other sticks.
 */

/** What a stick is made of, and for piles how long it is, mm. */
export interface SwapSize {
  readonly material: string;
  readonly length?: number;
}
/** Sticks that do the same, before and after; null for those there were none of, or are none of now. */
export interface Swap {
  readonly role: Role;
  readonly from: SwapSize | null;
  readonly to: SwapSize | null;
  readonly was: number;
  readonly count: number;
}

/** What came out, for a command to do it again: a group made with other choices, or sticks by what they are made of now. */
type Step = { readonly remake: string; readonly with: Choice } | { readonly sticks: Readonly<Record<string, readonly string[]>> };

export interface Cheaper {
  /** Of the things that were asked about, with all that has to change along with them. */
  readonly before: Design<null>;
  /** The same as `before` when there is nothing to change. */
  readonly after: Design<null>;
  readonly swaps: readonly Swap[];
  /** Sticks that were left as they are, by the reason. */
  readonly left: Readonly<Record<LeftWhy, readonly string[]>>;
  /** Whether all of it held before: if not, what holds may cost more. */
  readonly held: boolean;
  readonly holds: boolean;
  /** What does the change, as one step; empty when there is nothing to change. */
  readonly commands: readonly Command[];
  /** The model with it, and what the things that were asked about are in that. */
  readonly model: FramingModel;
  readonly ids: readonly string[];
}

type MadeGroup = Group & { readonly made: Made };
/** On top first: what is below bears what came out above. */
const ORDER: readonly Made['by'][] = ['roof', 'house', 'piles'];

/** All of what things belong to: a piece of something that was made stands for the whole of it. */
export function wholeOf(model: FramingModel, ids: Iterable<string>): ReadonlySet<string> {
  const all = new Set(ids);
  for (const r of model.recipes ?? []) {
    const own = piecesOf(model, r);
    if (own.some((i) => all.has(i.id))) for (const i of own) all.add(i.id);
  }
  const made = new Set(model.groups.flatMap((g) => (g.made ? [g.id] : [])));
  const picked = new Set(model.items.flatMap((i) => (i.group && made.has(i.group) && all.has(i.id) ? [i.group] : [])));
  for (const i of model.items) if (i.group && picked.has(i.group)) all.add(i.id);
  return all;
}

/** Some things of a project as it changes: groups as wholes, for their pieces come and go, and single ones. */
class Chosen {
  readonly groups = new Set<string>();
  readonly ids = new Set<string>();
  constructor(model: FramingModel, ids: ReadonlySet<string>) {
    this.add(
      model,
      model.items.filter((i) => ids.has(i.id)),
    );
  }
  private add({ groups }: FramingModel, items: readonly Item[]): void {
    const made = new Set(groups.flatMap((g) => (g.made ? [g.id] : [])));
    for (const i of items)
      if (i.group && made.has(i.group)) this.groups.add(i.group);
      else this.ids.add(i.id);
  }
  has = (i: Item): boolean => this.ids.has(i.id) || (!!i.group && this.groups.has(i.group));
  /** With what is not in both models as it was: posts that got longer, the roof of a house. */
  widen(before: FramingModel, after: FramingModel): void {
    const was = new Map(before.items.map((i) => [i.id, i]));
    const now = new Set(after.items.map((i) => i.id));
    this.add(after, after.items.filter((i) => was.get(i.id) !== i && JSON.stringify(was.get(i.id)) !== JSON.stringify(i))); // prettier-ignore
    this.add(before, before.items.filter((i) => !now.has(i.id))); // prettier-ignore
  }
}

/** Judges all that was asked about as it is in a model. */
function judged(model: FramingModel, find: Find, chosen: Chosen, safety: number | undefined) {
  const items = model.items.filter(chosen.has);
  const held = new Map(safety === undefined ? [] : items.map((i) => [i.id, safety]));
  const measure = new Measure({ ...model, items: model.items.filter((i) => !chosen.has(i)) }, find, offered(model), held);
  const trial = measure.tried(items);
  return { design: measure.design(null, items, trial), trial };
}

/**
 * Something about the things themselves that is not known or not strong enough, so that no size of
 * them is sure. Walls without boards against the wind want boards, whatever their sticks are.
 */
const isOpen = (p: Problem): boolean =>
  (p.code === 'part' && p.isOwn && p.kind !== 'pile') || (p.code === 'doubt' && p.what !== 'openSide' && faults([p]) > 0);
/** Less than this part of what it costs is not worth the change. */
const WORTH = 0.001;
function isBetter(now: Design<null>, old: Design<null>): boolean {
  if (now.problems.some(isOpen)) return false;
  const [a, b] = [faults(now.problems), faults(old.problems)];
  if (a !== b) return a < b;
  return now.cost.missing.length <= old.cost.missing.length && now.cost.total < old.cost.total * (1 - WORTH);
}

/** Does what came out. */
function stepped(p: Project, step: Step): Project {
  if ('remake' in step) {
    const done = BUILD.remake.run(p, [step.remake, step.with as unknown as Json]);
    return done.state;
  }
  const { model } = p;
  const materials = Object.entries(step.sticks).flatMap(([name, what]) => {
    const material = materialIn(model, name);
    return some(model, [...what]).map((i) => [i.id, material] as const);
  });
  return change(p, { items: checked(() => refitted(model, finder(model), new Map(materials))).items });
}

/**
 * Looks for the cheapest sizes that hold for some things, whatever they are, a judging at a time.
 * Every change is judged with all that is there before it is taken. Null until snow and wind are known.
 */
export function* cheaper(
  model: FramingModel,
  asked: readonly string[],
  { safety }: { readonly safety?: number | undefined } = {},
): Generator<void, Cheaper | null, void> {
  if (!hasLoads(model)) return null;
  const find = finder(model);
  const whole = wholeOf(model, asked);
  const chosen = new Chosen(model, whole);
  const left: Record<LeftWhy, string[]> = { unloaded: [], long: [], pile: [] };
  const steps: Step[] = [];
  let now: Project = { name: '', model };
  let state = judged(model, find, chosen, safety);
  yield;

  const drawn = new Set(model.items.flatMap((i) => (chosen.ids.has(i.id) ? [i.id] : [])));
  const made = model.groups
    .filter((g): g is MadeGroup => !!g.made && chosen.groups.has(g.id))
    .sort((a, b) => ORDER.indexOf(a.made.by) - ORDER.indexOf(b.made.by));
  /** Takes steps when all that is there is better with them. */
  const take = (more: readonly Step[]): boolean => {
    let next = now;
    try {
      next = more.reduce(stepped, now);
    } catch (e) {
      if (e instanceof SpecError || e instanceof ScriptError) return false;
      throw e;
    }
    const size = [chosen.groups.size, chosen.ids.size].join();
    chosen.widen(now.model, next.model);
    const old = size === [chosen.groups.size, chosen.ids.size].join() ? state : judged(now.model, find, chosen, safety);
    const other = judged(next.model, find, chosen, safety);
    if (!isBetter(other.design, old.design)) return false;
    [now, state] = [next, other];
    steps.push(...more);
    return true;
  };

  for (const { id, made: before } of made) {
    if (before.by === 'loop') continue;
    if (changedByHand(now.model, id)) {
      for (const i of now.model.items) if (i.group === id) drawn.add(i.id);
      continue;
    }
    const group = now.model.groups.find((g): g is MadeGroup => g.id === id && !!g.made)!;
    const again = wishAgain(now.model, group);
    const choice = { ...again.choice, ...(safety !== undefined && { safety }) };
    const auto = freeOf(group.made.by, choice);
    const found = auto.length ? yield* worked({ ...again, choice, auto }, now.model, find) : null;
    if (!found) {
      const own = now.model.items.filter((i): i is Member => i.kind === 'member' && i.group === id);
      for (const m of own) left[m.role === 'pile' ? 'pile' : 'unloaded'].push(m.id);
      continue;
    }
    if (found.best) take([{ remake: id, with: { ...sayDesign(again.choice, found.best, auto), ...(safety !== undefined && { safety }) } }]);
    yield;
  }

  if (drawn.size) {
    const { trial } = state;
    const open = drawnPlan(now.model, find, drawn, trial);
    left.unloaded.push(...open.left.unloaded);
    left.long.push(...open.left.long);
    left.pile.push(...open.left.pile);
    if (open.plan) {
      const held = new Map(safety === undefined ? [] : [...drawn].map((id) => [id, safety]));
      const { best } = yield* search(open.plan, new Measure(open.plan.around, find, offered(model), held));
      const was = new Map(now.model.items.map((i) => [i.id, i]));
      const sticks: Record<string, string[]> = {};
      for (const [id, material] of best ? open.materials(best.choice) : [])
        if ((was.get(id) as Member).material !== material) (sticks[material] ??= []).push(id);
      if (Object.keys(sticks).length) take([{ sticks }]);
      yield;
    }
  }

  const before = judged(model, find, chosen, safety).design;
  const after = steps.length ? state.design : before;
  const what = new Set(asked).size === model.items.length ? 'all' : whatOf(model, asked);
  const there = idsOf(now.model.items);
  const isWhole = (i: Item) => !!i.group && chosen.groups.has(i.group) && whole.has(model.items.find((x) => x.group === i.group)!.id);
  return {
    before,
    after,
    left,
    swaps: steps.length ? swapsIn(before.items, after.items) : [],
    held: holds(before),
    holds: holds(after),
    commands: steps.length ? [command('cheapen', what, { ...(safety !== undefined && { safety }), sizes: steps })] : [],
    model: now.model,
    ids: asked.every((id) => there.has(id)) && !steps.some((s) => 'remake' in s) ? asked : now.model.items.flatMap((i) => (asked.includes(i.id) || isWhole(i) ? [i.id] : [])), // prettier-ignore
  };
}

const sizeIn = (m: Member): SwapSize => ({ material: m.material, ...(m.role === 'pile' && { length: Math.round(memberLength(m)) }) });
/** What is made of something else now, or of another number of pieces. */
function swapsIn(before: readonly Item[], after: readonly Item[]): Swap[] {
  const sticks = (items: readonly Item[]) => items.filter((i): i is Member => i.kind === 'member');
  const [old, now] = [sticks(before), sticks(after)];
  const nameOf = (role: Role, s: SwapSize | null) => `${role} ${s?.material ?? ''} ${s?.length ?? ''}`;
  const all = new Map<string, Swap>();
  const add = (role: Role, from: SwapSize | null, to: SwapSize | null, was: number, count: number) => {
    const key = `${nameOf(role, from)} > ${nameOf(role, to)}`;
    const own = all.get(key) ?? { role, from, to, was: 0, count: 0 };
    all.set(key, { ...own, was: own.was + was, count: own.count + count });
  };
  // pieces of what is made again are numbered anew, so an id may be that of another part by now
  const idOf = (m: Member) => `${m.role} ${m.id}`;
  const [then, there] = [new Set(old.map(idOf)), new Map(now.map((m) => [idOf(m), m]))];
  for (const m of old) {
    const next = there.get(idOf(m));
    if (next) add(m.role, sizeIn(m), sizeIn(next), 1, 1);
  }
  /** One that is gone or new goes with others of its size, or else with whatever does the same. */
  const beside = (m: Member, own: 'from' | 'to', other: 'from' | 'to', others: readonly Member[]) => {
    const size = nameOf(m.role, sizeIn(m));
    const alike = [...all.values()].find((s) => s.role === m.role && nameOf(m.role, s[own]) === size);
    const [any] = others.filter((o) => o.role === m.role);
    return alike ? alike[other] : any ? sizeIn(any) : null;
  };
  for (const m of old) if (!there.has(idOf(m))) add(m.role, sizeIn(m), beside(m, 'from', 'to', now), 1, 0);
  for (const m of now) if (!then.has(idOf(m))) add(m.role, beside(m, 'to', 'from', old), sizeIn(m), 0, 1);
  return [...all.values()].filter((s) => nameOf(s.role, s.from) !== nameOf(s.role, s.to) || s.was !== s.count);
}

const round = (v: number) => Math.round(v);

export const CHEAPEN = {
  cheapen: {
    says: 'finds the cheapest sizes that hold for anything: a roof, a house or piles that were made as a whole are made again with all that can be worked out, everything else keeps its places and gets other sticks, beams with their upper face where it is. A piece of something that was made stands for the whole of it. Piles that are drawn and sticks that nothing says a load for stay as they are; what does not hold gets the cheapest sizes that do. Gives { holds, held, was, cost, money, swaps, left }',
    takes: 'what, { safety?: how strong, as in roof() }',
    example: 'cheapen("all")',
    run: (p, [what, how]) => {
      const { safety: asked, sizes } = optionsOf(how, ['safety', 'sizes']);
      if (sizes !== undefined) return sizesIn(sizes).reduce(stepped, p);
      const safety = safetyIn(asked) ?? undefined;
      const ids = [...idsOf(some(p.model, what))];
      const found = outcome(cheaper(p.model, ids, { safety }));
      if (!found) return new DoneWith(p, { holds: false, wants: ['site({ code, snow, wind })'] }, [what!, { sizes: [] }]);
      const { before, after, swaps, left, held, commands } = found;
      const [done] = commands;
      const told = {
        ...{ holds: found.holds, held, was: round(before.cost.total), cost: round(after.cost.total), money: moneyOf(p.model) },
        ...(after.cost.isAbout && { about: true }),
        ...{ swaps, left },
        ...(after.problems.length && { problems: after.problems }),
      };
      return new DoneWith({ ...p, model: found.model }, JSON.parse(JSON.stringify(told)) as Json, [what!, done?.args[1] ?? { sizes: [] }]);
    },
  },
} as const satisfies Verbs;

/** What a history says came out then. */
function sizesIn(v: Json): readonly Step[] {
  if (!Array.isArray(v)) throw new ScriptError('sizes are a list, as cheapen() leaves them in the history');
  return (v as readonly Json[]).map((s) => {
    const { remake, with: choice, sticks } = optionsOf(s, ['remake', 'with', 'sticks']);
    if (remake !== undefined) return { remake: textOf(remake, 'remake'), with: optionsOf(choice, Object.keys((choice ?? {}) as object)) };
    const all = optionsOf(sticks, Object.keys((sticks ?? {}) as object));
    if (!Object.keys(all).length || !Object.values(all).every(Array.isArray)) throw new ScriptError('sticks go in { "material": [ids] }');
    return { sticks: all as Readonly<Record<string, readonly string[]>> };
  });
}
