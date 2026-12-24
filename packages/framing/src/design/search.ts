import { SpecError } from '../generate/builder';
import type { Item, Member } from '../model/model';
import type { Trial } from '../strength';
import { distinct } from './distinct';
import { faults, problemsOf, specProblem, type Design, type Measure } from './measure';
import type { OpenPart, OpenStep, Option, Plan, Problem } from './plan';

/** What a search came to. */
export interface Found<C> {
  /** The cheapest that holds. When none does, the one with the least wrong with it, which its `problems` say; null when nothing can be built. */
  readonly best: Design<C> | null;
  /** All it has looked at to the end, the best first. */
  readonly all: readonly Design<C>[];
  /** Why there is not even a design with something wrong: it cannot be put together. */
  readonly why: readonly Problem[];
}

export interface Looking {
  /** Look at every combination to the end, to compare them; otherwise what cannot win is left out. */
  readonly all?: boolean;
}

/** One combination of the steps, as the places of their values. */
interface Layout<C> {
  readonly at: readonly number[];
  readonly choice: C;
}
/** With the weakest sizes that may hold there, and what it would cost of them. */
interface Weakest<C> extends Layout<C> {
  readonly least: number;
  /** Parts for which nothing on offer is strong enough there. */
  readonly faults: number;
  /** How many failures were known then. */
  readonly known: number;
}

const ROUNDS = 8;
/** Rounds in which something that has failed may still come back. */
const SETTLING = 2;
const EPS = 1e-6;

/** Every combination of the values of all steps, the one with the least load on everything first. */
const layoutsOf = <C extends object>({ start, steps }: Plan<C>): Layout<C>[] =>
  steps.reduce<Layout<C>[]>(
    (all, s) => all.flatMap(({ at, choice }) => s.values.map((v, i) => ({ at: [...at, i], choice: taken(s, choice, v) }))),
    [{ at: [], choice: start }],
  );

const taken = <C extends object>(s: OpenStep<C>, choice: C, v: C[keyof C]): C => s.take?.(choice, v) ?? { ...choice, [s.field]: v };

/** Fewer open questions first, then cheaper, then with fewer pieces, so that it always comes out the same. */
export const better = <C>(a: Design<C>, b: Design<C>): number =>
  faults(a.problems) - faults(b.problems) ||
  a.cost.missing.length - b.cost.missing.length ||
  a.cost.total + a.aside - (b.cost.total + b.aside) ||
  a.pieces - b.pieces;

/**
 * Looks for the cheapest design that holds. For a combination of the steps the judge is asked once
 * with the weakest sizes in place; it says which others would bear the same forces, each part takes
 * the cheapest of those, and all of it is judged again until nothing changes. What is too weak there
 * is too weak wherever things are further apart, so every answer makes it clearer what the other
 * combinations cost at least, and those that cost more than the best so far are not looked at. It
 * stops after every judging, so whoever runs it can do something else in between.
 */
export function* search<C extends object>(plan: Plan<C>, measure: Measure, { all = false }: Looking = {}): Generator<void, Found<C>, void> {
  const seeker = new Seeker(plan, measure);
  const why: Problem[] = [];
  const found: Design<C>[] = [];
  /** Whether something cannot be better than what is found, whatever comes of it. */
  const isBeaten: Beaten = ({ faults: wrong, least }) => {
    const [best] = all ? [] : found;
    return !!best && (wrong - faults(best.problems) || least - best.cost.total - best.aside) >= 0;
  };
  const keep = (d: Design<C>) => {
    found.push(d);
    found.sort(better);
  };
  const [first, ...rest] = layoutsOf(plan);
  let waiting: (Layout<C> | Weakest<C>)[] = rest;
  for (let next: Layout<C> | undefined = first; next;) {
    const solved = yield* seeker.solve(next, isBeaten);
    if (solved && 'code' in solved) why.push(solved);
    else if (solved) keep(solved);
    next = undefined;
    while (waiting.length) {
      // the one that may be the cheapest, by all that is known by now
      waiting = waiting.flatMap((x) => {
        const seen = 'least' in x ? x : seeker.weakest(x);
        if ('problem' in seen) why.push(seen.problem);
        return 'problem' in seen || isBeaten(seen) ? [] : [seen];
      });
      const [nearest] = (waiting as Weakest<C>[]).sort((a, b) => a.faults - b.faults || a.least - b.least);
      if (!nearest) break;
      waiting = waiting.filter((x) => x !== nearest);
      if (nearest.known === seeker.known) {
        next = nearest;
        break;
      }
      const again = seeker.weakest(nearest);
      if ('problem' in again) why.push(again.problem);
      else if (again.faults === nearest.faults && again.least <= nearest.least + EPS) {
        next = again;
        break;
      } else waiting.push(again);
    }
    yield;
  }
  // a stronger part may let others be cheaper: tried on the best one, part by part
  const started = new Set<string>();
  for (let again = !all && found.length > 0; again;) {
    again = false;
    for (const part of plan.parts) {
      const [best] = found;
      const layout = { at: seeker.placeOf(best!.choice), choice: best!.choice };
      for (const option of seeker.stronger(best!, part)) {
        const pinned = { part, option };
        const weakest = seeker.weakest(layout, pinned);
        const start = JSON.stringify([option.material.id, 'choice' in weakest && weakest.choice]);
        if ('problem' in weakest || isBeaten(weakest) || started.has(start)) continue;
        started.add(start);
        const solved = yield* seeker.solve(layout, isBeaten, pinned);
        if (!solved || 'code' in solved || better(solved, found[0]!) >= 0) continue;
        keep(solved);
        again = true;
      }
    }
  }
  // and what there was at the start: usual sizes that hold are never given up for dearer ones
  if (found.length)
    for (const choice of [...(all ? [] : seeker.nearly(found[0]!)), plan.start]) {
      const solved = yield* seeker.judge(choice, isBeaten);
      if (solved) keep(solved);
    }
  return { best: found[0] ?? null, all: found, why: found.length ? [] : why.slice(0, 1) };
}

type Beaten = (x: Pick<Weakest<object>, 'faults' | 'least'>) => boolean;
interface Pinned<C> {
  readonly part: OpenPart<C>;
  readonly option: Option<C>;
}

/** A choice that can be put together, and the part that had to give way for that. */
interface Fitting<C> {
  readonly choice: C;
  readonly items: readonly Item[];
  readonly gave?: OpenPart<C>;
}

/** Sizes for one combination of the steps. */
class Seeker<C extends object> {
  /** What sticks of some lengths cost of a material: the same lengths come up in many combinations. */
  private readonly prices = new Map<string, number>();
  /** What was clearly too weak, and in which combination. */
  private readonly failures: { readonly at: readonly number[]; readonly part: OpenPart<C>; readonly name: string; readonly use: number }[] =
    [];

  /**
   * Choices with a size that failed by very little, or only where it lies on something narrow, and the
   * part that is of it; null where every part holds and only what fastens them does not.
   */
  private readonly misses = new Map<string, { readonly choice: C; readonly part: OpenPart<C> | null }>();

  constructor(
    private readonly plan: Plan<C>,
    private readonly measure: Measure,
  ) {}

  /** The sizes that held the last time. */
  private last: C | null = null;
  private warmed(choice: C): C {
    const { last } = this;
    if (!last) return choice;
    const next = this.plan.steps.reduce((c, s) => taken(s, c, choice[s.field]), last);
    return isItems(this.build(next)) ? next : choice;
  }

  get known(): number {
    return this.failures.length;
  }
  /** What cannot hold in a combination, because it did not where everything was as close or closer. */
  private tooWeak(part: OpenPart<C>, at: readonly number[]): ReadonlySet<string> {
    const { steps } = this.plan;
    const isSure = ({ at: there, use }: { readonly at: readonly number[]; readonly use: number }) =>
      there.every((v, i) => {
        const { field, values } = steps[i]!;
        if (v === at[i] || typeof values[0] !== 'number') return v === at[i];
        return v < at[i]! && use > (part.shifts?.includes(field) ? CLEARLY_SHIFTED : CLEARLY);
      });
    return new Set(this.failures.flatMap((f) => (at.length && f.part === part && isSure(f) ? [f.name] : [])));
  }

  /** Which combination a choice belongs to. */
  placeOf(choice: C): readonly number[] {
    return this.plan.steps.map(({ field, values }) => values.indexOf(choice[field]));
  }

  private along(items: readonly Item[], choice: C): readonly Item[] {
    return this.plan.along?.(items, choice) ?? [];
  }

  private build(choice: C): readonly Item[] | Problem {
    try {
      return this.plan.build(choice).items;
    } catch (e) {
      if (e instanceof SpecError) return specProblem(e);
      throw e;
    }
  }

  /** A part as it was before the search, with what goes along with it. */
  private asAtFirst(part: OpenPart<C>, choice: C): C {
    const before = nameIn(part, this.plan.start);
    if (nameIn(part, choice) === before) return choice;
    const usual = part.options(choice).find((o) => nameOf(o) === before);
    return usual ? usual.take(choice) : { ...choice, [part.field]: this.plan.start[part.field] };
  }

  private total(choice: C): number {
    const items = this.build(choice);
    return isItems(items) ? this.sum(items, choice) : Infinity;
  }
  /** What a choice comes to, with what it asks of others. */
  private sum(items: readonly Item[], choice: C): number {
    return this.measure.total(items) + this.aside(items, choice);
  }
  private aside(items: readonly Item[], choice: C): number {
    return this.plan.aside ? this.measure.total(this.plan.aside(items, choice)) : 0;
  }
  private design(choice: C, items: readonly Item[], trial: Trial): Design<C> {
    return { ...this.measure.design(choice, items, trial, this.along(items, choice)), aside: this.aside(items, choice) };
  }

  /** What the sticks of a part would cost of something else; endless when it cannot be made of that. */
  private priceOf(own: readonly Member[], option: Option<C>, part: OpenPart<C>, choice: C): number {
    const { material, length, plies } = option;
    const longest = Math.max(...material.stock);
    const isShort = (list: readonly Member[]) => list.some((m) => (length ?? lengthOf(m)) > longest + 1);
    const lengths = length ?? own.map((m) => Math.round(lengthOf(m))).join();
    const key = `${nameOf(option)} ${lengths} ${own.length} ${isShort(own) || plies ? JSON.stringify(choice) : ''}`;
    let price = this.prices.get(key);
    if (price === undefined) {
      let sticks = own;
      if (isShort(own) || plies) {
        // what is too long for a stick is joined over a support, if there is one, and more boards side by side are more to buy
        const other = option.take(choice);
        const items = this.build(other);
        sticks = isItems(items) ? part.own(items, other) : [];
      }
      const { total, missing } = this.measure.price(
        sticks.map((m) => ({ ...m, material: material.id, ...(length && shortened(m, length)) })),
      );
      // what nobody has a price for comes after everything that has one, the thinnest first
      price = !sticks.length || isShort(sticks) ? Infinity : missing.length ? UNPRICED * (1 + material.width * material.height) : total;
      this.prices.set(key, price);
    }
    return price;
  }

  /** What a part may be made of, the cheapest first. */
  private ranked(own: readonly Member[], part: OpenPart<C>, choice: C): readonly Option<C>[] {
    return part
      .options(choice)
      .map((option) => ({ option, price: this.priceOf(own, option, part, choice) }))
      .filter((x) => x.price < Infinity)
      .sort(
        (a, b) =>
          a.price - b.price || a.option.material.width * a.option.material.height - b.option.material.width * b.option.material.height,
      )
      .map((x) => x.option);
  }

  /**
   * The cheapest sizes nearest to a choice that can be put together: some do not go with each other,
   * such as rafters and posts that are both too low for a clamp.
   */
  private fitting(choice: C, at: readonly number[], pinned?: Pinned<C>): Fitting<C> | Problem {
    const items = this.build(choice);
    if (isItems(items)) return { choice, items };
    const first = this.build(this.plan.start);
    if (!isItems(first)) return items;
    let least: (Fitting<C> & { readonly price: number }) | null = null;
    for (const part of this.plan.parts) {
      if (part === pinned?.part) continue;
      const out = this.tooWeak(part, at);
      for (const option of this.ranked(part.own(first, this.plan.start), part, choice)) {
        if (out.has(nameOf(option))) continue;
        const other = option.take(choice);
        const built = this.build(other);
        if (!isItems(built)) continue;
        const price = this.sum(built, other);
        if (!least || price < least.price) least = { choice: other, items: built, price, gave: part };
        break;
      }
    }
    return least ?? items;
  }

  /** The combination with the cheapest of everything that is not known to be too weak there. */
  weakest({ at, choice }: Layout<C>, pinned?: Pinned<C>): Weakest<C> | { readonly problem: Problem } {
    const start = pinned ? pinned.option.take(choice) : choice;
    const fits = this.fitting(start, at, pinned);
    if ('code' in fits) return { problem: fits };
    const first = fits.items;
    let [now, wrong] = [fits.choice, 0];
    for (const part of this.plan.parts) {
      if (part === pinned?.part) continue;
      const out = this.tooWeak(part, at);
      const options = this.ranked(part.own(first, start), part, now);
      const cheapest = options.find((o) => !out.has(nameOf(o)));
      if (cheapest) now = cheapest.take(now);
      else if (options.length) wrong++;
    }
    const last = this.fitting(now, at, pinned);
    if ('code' in last) return { problem: last };
    return { at, choice: last.choice, least: this.sum(last.items, last.choice), faults: wrong, known: this.known };
  }

  /**
   * What just does not hold may do so beside something heavier or wider of another part: choices like
   * that which cost less than a design, the cheapest first.
   */
  nearly(best: Design<C>): readonly C[] {
    const least = faults(best.problems) ? Infinity : best.cost.total + best.aside;
    const tried = [...this.misses.values()].flatMap(({ choice, part }) => {
      const items = this.build(choice);
      if (!isItems(items) || this.total(choice) >= least) return [];
      return this.plan.parts.flatMap((other) =>
        other === part
          ? []
          : this.dearer(other.own(items, choice), other, choice).flatMap((o) => {
              const next = o.take(choice);
              const price = this.total(next);
              return price < least ? [{ next, price }] : [];
            }),
      );
    });
    return distinct(
      tried.sort((a, b) => a.price - b.price),
      (x) => JSON.stringify(x.next),
    )
      .slice(0, MISSES)
      .map((x) => x.next);
  }
  /** A choice as it is, when nothing better is known. */
  *judge(choice: C, isBeaten: Beaten): Generator<void, Design<C> | null, void> {
    const items = this.build(choice);
    if (!isItems(items) || isBeaten({ faults: 0, least: this.sum(items, choice) })) return null;
    const trial = this.measure.tried(items, this.along(items, choice));
    yield;
    const isWorse = isBeaten({ faults: faults(problemsOf(trial, items, this.along(items, choice))), least: this.sum(items, choice) });
    return isWorse ? null : this.design(choice, items, trial);
  }

  /** Dearer things a part of a design could be made of, the next few. */
  stronger({ items, choice }: Design<C>, part: OpenPart<C>): readonly Option<C>[] {
    return this.dearer(part.own(items, choice), part, choice);
  }
  private dearer(own: readonly Member[], part: OpenPart<C>, choice: C): readonly Option<C>[] {
    if (!own.length) return [];
    const all = this.ranked(own, part, choice);
    const at = all.findIndex((o) => isSame(o, own[0]!, part.plies?.(choice)));
    return all.slice(at + 1, at + 1 + DEARER);
  }

  /**
   * The cheapest sizes that hold; a part for which nothing is strong enough gets the strongest there
   * is, and is one of the problems of the design. Null once it is clear that something better is known.
   */
  *solve(layout: Layout<C>, isBeaten: Beaten, pinned?: Pinned<C>): Generator<void, Design<C> | Problem | null, void> {
    const weakest = this.weakest(layout, pinned);
    if ('problem' in weakest) return weakest.problem;
    // sizes that held somewhere else are nearer to what will hold here than the weakest there are
    let choice = pinned ? weakest.choice : this.warmed(weakest.choice);
    const state: Settling<C> = { at: layout.at, pinned, failed: new Map(), hopeless: new Set(), isFinal: false };
    let settled: Design<C> | null = null;
    let last: Judging<C> | null = null;
    for (let round = 0; round < ROUNDS; round++) {
      state.isFinal = round >= SETTLING;
      const fits = this.fitting(choice, layout.at, pinned);
      if ('code' in fits) return settled ?? fits;
      const { items, gave } = fits;
      if (gave) out(state, gave).add(nameIn(gave, choice));
      choice = fits.choice;
      if (isBeaten({ faults: state.hopeless.size, least: this.sum(items, choice) })) {
        if (!last || settled) return settled;
        // it got there by sizes that failed beside others: beside these they may do
        const trial = this.measure.tried(items, this.along(items, choice));
        yield;
        return yield* this.lowered({ choice, items, trial }, isBeaten, pinned);
      }
      const trial = this.measure.tried(items, this.along(items, choice));
      yield;
      last = { choice, items, trial };
      if (round < BLAMED) this.blame(choice, items, trial, state);
      let next = this.next(choice, items, trial, state);
      if (next === choice) {
        this.last = choice;
        const isWorse = isBeaten({ faults: faults(problemsOf(trial, items, this.along(items, choice))), least: this.sum(items, choice) });
        const design = isWorse ? null : this.design(choice, items, trial);
        if (design?.problems.some((p) => p.code === 'joint')) this.misses.set(JSON.stringify(choice), { choice, part: null });
        if (settled || !design) {
          const found = settled && (!design || better(settled, design) <= 0) ? settled : design;
          const lower = yield* this.lowered(last, isBeaten, pinned);
          return found && (!lower || better(found, lower) <= 0) ? found : lower;
        }
        // sizes that failed beside others may do beside these
        settled = design;
        state.failed.clear();
        state.hopeless.clear();
        next = this.next(choice, items, trial, state);
        if (next === choice) return settled;
      }
      choice = next;
    }
    return settled ?? { code: 'spec', what: 'noEnd' };
  }

  /**
   * Goes down from sizes that hold, one part at a time, with the others as they are. How hard two
   * sticks press on each other goes by the width of both, so what fails beside something thin may do
   * beside something thick. Null when that comes to nothing better than what is known.
   */
  private *lowered(from: Judging<C>, isBeaten: Beaten, pinned?: Pinned<C>): Generator<void, Design<C> | null, void> {
    let now = from;
    let found: Design<C> | null = null;
    for (let tries = 0, again = true; again && tries < LOWERINGS;) {
      again = false;
      for (const part of this.plan.parts) {
        if (part === pinned?.part) continue;
        const { choice, items, trial } = now;
        const own = part.own(items, choice);
        if (!own.length) continue;
        const plies = part.plies?.(choice);
        const on: Bears = { trial, loaded: trial.distinct(own.map((m) => m.id)), isByCustom: !!part.isByCustom, plies };
        const options = this.ranked(own, part, choice);
        const cheaper = options.slice(0, Math.max(0, options.findIndex((o) => isSame(o, own[0]!, plies)))); // prettier-ignore
        const holds = cheaper.find((o) => worstUse(on, o) <= 1 + EPS);
        const next = holds?.take(choice);
        const built = next && this.build(next);
        if (!next || !built || !isItems(built)) continue;
        const least = this.sum(built, next);
        if (least >= this.sum(items, choice) || isBeaten({ faults: 0, least })) continue;
        const judged = this.measure.tried(built, this.along(built, next));
        yield;
        tries++;
        const design = this.design(next, built, judged);
        if (found ? better(found, design) <= 0 : isBeaten({ faults: faults(design.problems), least })) continue;
        [now, found, again] = [{ choice: next, items: built, trial: judged }, design, true];
      }
    }
    return found;
  }

  /** What does not lie on its supports in this size, such as a thin plate that reaches far out, is not to be of it. */
  private blame(choice: C, items: readonly Item[], trial: Trial, state: Settling<C>): void {
    const ids = new Set(trial.judged.flatMap(({ v }) => v?.doubts.flatMap((d) => (d.code === 'loose' ? d.ids : [])) ?? []));
    if (!ids.size) return;
    for (const part of this.plan.parts) {
      const [first] = part.own(items, choice).filter((m) => ids.has(m.id));
      const option = first && part !== state.pinned?.part && part.options(choice).find((o) => isSame(o, first, part.plies?.(choice)));
      if (!option) continue;
      const name = nameOf(option);
      out(state, part).add(name);
      if (state.at.length) this.failures.push({ at: state.at, part, name, use: Infinity });
    }
  }

  /** What to try after a verdict; the same choice when there is nothing better to do. */
  private next(choice: C, items: readonly Item[], trial: Trial, state: Settling<C>): C {
    const heeded = this.plan.heeds?.(choice, items, trial.judged) ?? choice;
    const next = this.refitted(choice, items, trial, state);
    return heeded === choice ? next : (this.plan.heeds?.(next, items, trial.judged) ?? next);
  }

  /** Each part of the cheapest that would bear what it bears now; the same choice when it is that already. */
  private refitted(choice: C, items: readonly Item[], trial: Trial, state: Settling<C>): C {
    const { at, pinned, hopeless, isFinal } = state;
    const missed: [OpenPart<C>, Option<C>][] = [];
    let next = choice;
    for (const part of this.plan.parts) {
      if (hopeless.has(part)) continue;
      const own = part.own(items, choice);
      const options = part === pinned?.part ? [pinned.option] : own.length ? this.ranked(own, part, next) : [];
      if (!options.length) continue;
      const loaded = trial.distinct(own.map((m) => m.id));
      const plies = part.plies?.(choice);
      const on: Bears = { trial, loaded, isByCustom: !!part.isByCustom, plies };
      const known = this.tooWeak(part, at);
      const gone = out(state, part);
      let hasMissed = false;
      const holds = options.find((o) => {
        const name = nameOf(o);
        if (gone.has(name) || known.has(name)) return false;
        const now = worstUse(on, o);
        if (now <= 1 + EPS) return true;
        // others may yet change so that it presses on more: at first that is left open
        if (isFinal) gone.add(name);
        const use = worstUse(on, o, true);
        if (!pinned && !hasMissed && (use <= 1 || now <= NEARLY)) {
          hasMissed = true;
          missed.push([part, o]);
        }
        if (use > CLEARLY && at.length && !pinned) this.failures.push({ at, part, name, use });
        return false;
      });
      if (!holds) {
        hopeless.add(part);
        next = strongest(on, options)?.take(next) ?? this.asAtFirst(part, next);
      } else if (!isSame(holds, own[0]!, plies)) {
        const now = options.find((o) => isSame(o, own[0]!, plies));
        const other = holds.take(next);
        // pieces come out in other lengths of another size: what does hold only gives way to what is cheaper as built
        if (now && !gone.has(nameOf(now)) && worstUse(on, now) <= 1 + EPS && this.total(other) >= this.total(next)) gone.add(nameOf(holds));
        else next = other;
      }
    }
    for (const [part, o] of missed) {
      const other = o.take(next);
      this.misses.set(JSON.stringify(other), { choice: other, part });
    }
    return next;
  }
}

/** A choice with what the judge said of it. */
interface Judging<C> {
  readonly choice: C;
  readonly items: readonly Item[];
  readonly trial: Trial;
}
/** What is remembered while the sizes for one combination settle. */
interface Settling<C> {
  readonly at: readonly number[];
  readonly pinned: Pinned<C> | undefined;
  /** What has failed is not taken again, or sizes could go round in a circle. */
  readonly failed: Map<OpenPart<C>, Set<string>>;
  /** Parts for which nothing on offer is strong enough. */
  readonly hopeless: Set<OpenPart<C>>;
  isFinal: boolean;
}
const out = <C>({ failed }: Settling<C>, part: OpenPart<C>): Set<string> => {
  const now = failed.get(part) ?? new Set<string>();
  failed.set(part, now);
  return now;
};

/** How many smaller sizes are judged beside others that hold. */
const LOWERINGS = 6;
/** Rounds in which what does not lie on its supports gives way to another size. */
const BLAMED = 4;
/** Own weight changes a little from one combination to another: what fails by less may hold elsewhere. */
const CLEARLY = 1.03;
/** A few loads may come down right over the posts, where many are spread between them. */
const CLEARLY_SHIFTED = 1.4;
/** How many sizes above the cheapest one that holds are given a chance. */
const DEARER = 4;
/** So little too weak that the rest of the design decides. */
const NEARLY = 1.08;
/** How many choices with such things are judged. */
const MISSES = 16;
const UNPRICED = 1e9;
const isItems = (x: readonly Item[] | Problem): x is readonly Item[] => Array.isArray(x);
const lengthOf = (m: Member) => Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y, m.end.z - m.start.z);
/** A pile keeps its head and ends higher or lower. */
const shortened = (m: Member, length: number): Pick<Member, 'start' | 'end'> => {
  const head = m.start.z > m.end.z ? m.start : m.end;
  return { start: head, end: { ...head, z: head.z - length } };
};
/** Where the sticks of a part are, and how many side by side share what comes to each place now. */
interface Bears {
  readonly trial: Trial;
  readonly loaded: readonly string[];
  /** The code may have no values for it. */
  readonly isByCustom?: boolean;
  readonly plies: number | undefined;
}
/** How much of its strength something would use in one of the places: with more boards each bears less. */
const useAt = ({ trial, plies = 1 }: Bears, id: string, o: Bearing, alone = false): number | null => {
  const use = trial.use(id, o.material, o.length, alone);
  return use == null ? null : (use * plies) / (o.plies ?? plies);
};
const worstUse = (on: Bears, o: Bearing, alone = false): number =>
  on.loaded.reduce(
    (worst, id) => (worst > CLEARLY_SHIFTED ? worst : Math.max(worst, useAt(on, id, o, alone) ?? (on.isByCustom ? 0 : Infinity))),
    0,
  );
/** What comes nearest to holding where nothing does; none when the code has no values for any of it. */
function strongest<C>(on: Bears, options: readonly Option<C>[]): Option<C> | null {
  const use = (o: Bearing) => on.loaded.reduce((worst, id) => Math.max(worst, useAt(on, id, o) ?? Infinity), 0);
  const [best] = options
    .map((o) => ({ o, use: use(o) }))
    .filter((x) => x.use < Infinity)
    .sort((a, b) => a.use - b.use);
  return best?.o ?? null;
}
type Bearing = Pick<Option<never>, 'material' | 'length' | 'plies'>;
const nameOf = (o: Bearing) => `${o.material.id}@${o.length ?? 0}${o.plies ? `×${o.plies}` : ''}`;
/** What a part is made of in a choice. */
const nameIn = <C>(part: OpenPart<C>, choice: C): string => {
  const own = part.options(choice).find((o) => JSON.stringify(o.take(choice)[part.field]) === JSON.stringify(choice[part.field]));
  return own ? nameOf(own) : '';
};
const isSame = ({ material, length, plies }: Bearing, m: Member, now?: number): boolean =>
  material.id === m.material && (length === undefined || Math.abs(length - lengthOf(m)) < 1) && plies === now;
