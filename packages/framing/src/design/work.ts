import type { FramingModel, Made } from '../model/model';
import { offered } from '../model/swap';
import type { PileFieldSpec } from '../generate/piles';
import { roofBases, type RoofBase } from '../generate/start';
import type { HouseSpec } from '../generate/walls';
import { Measure, type Design, type Find } from './measure';
import type { Plan } from './plan';
import { HOUSE_FREE, housePlan } from './house';
import { PILES_FREE, pilesPlan } from './piles';
import { ROOF_FREE, roofPlan, type RoofWish } from './roof';
import { search, type Found, type Looking } from './search';

/** What was chosen about something that is made as a whole. */
export type Choice = Readonly<Record<string, unknown>>;

/** What can be worked out about each thing that is made as a whole; the rest is for people to say. */
export const FREE: Readonly<Record<Made['by'], readonly string[]>> = {
  roof: ROOF_FREE,
  house: HOUSE_FREE,
  piles: PILES_FREE,
  loop: [],
};

/** Something to be worked out: its choices, with usual ones where nobody has said anything. */
export interface Wish {
  readonly by: Made['by'];
  readonly choice: Choice;
  /** Fields the search decides; all others stay as they are. */
  readonly auto: readonly string[];
  /** What a roof goes on, or piles stand under. */
  readonly base?: RoofBase;
  /** Id of an earlier version of it, which is not to be there with it. */
  readonly instead?: string;
}

/** What something that is made stands on, or under. */
export const baseOfMade = (model: Pick<FramingModel, 'items' | 'groups'>, { with: { on, under } }: Made): RoofBase | undefined =>
  roofBases(model).find((b) => b.key === (on ?? under));

/** To work out again what is there: what was worked out before, or all that can be when nothing was. */
export function wishAgain(
  model: FramingModel,
  { id, made }: { readonly id: string; readonly made: Made },
): Wish & { readonly auto: readonly string[] } {
  const { auto, on: _, ...choice } = made.with;
  const base = baseOfMade(model, made);
  return { by: made.by, choice, auto: (auto as readonly string[] | undefined) ?? FREE[made.by], instead: id, ...(base && { base }) };
}

/** Whether there is anything to work a design out for: snow and wind have to be known. */
export const hasLoads = ({ site }: Pick<FramingModel, 'site'>): boolean => site?.snow != null && site.wind != null;

function planOf({ by, choice, auto, base, instead }: Wish, model: FramingModel, find: Find): Plan<Choice> | null {
  const fixed = new Set(FREE[by].filter((f) => !auto.includes(f)));
  const without = new Set(instead ? [instead] : []);
  const on = { model, find, fixed };
  const of = (): unknown => {
    if (by === 'roof') return base ? roofPlan(on, base, choice as unknown as RoofWish, without) : null;
    if (by === 'house') return housePlan(on, choice as unknown as HouseSpec, instead ?? null, without);
    return by === 'piles' ? pilesPlan(on, choice as unknown as PileFieldSpec, !!base?.isBox, without) : null;
  };
  return of() as Plan<Choice> | null;
}

/** Whether anything comes to piles as they are chosen: what carries nothing cannot be worked out. */
function isLoaded(plan: Plan<Choice>, measure: Measure): boolean {
  const { items } = plan.build(plan.start);
  return measure.tried(items).distinct(items.map((i) => i.id)).length > 0;
}

/**
 * Works a wish out, a judging at a time: whoever runs it can let others have their turn in between.
 * Null when there are no loads to do it for, or nothing about it is open.
 */
export function* worked(wish: Wish, model: FramingModel, find: Find, looking?: Looking): Generator<void, Found<Choice> | null, void> {
  const plan = hasLoads(model) && wish.auto.length ? planOf(wish, model, find) : null;
  if (!plan) return null;
  const key = keyOf(wish, plan, looking);
  const known = lately.get(key);
  if (known) {
    // what is asked for again is kept longest
    lately.delete(key);
    lately.set(key, known);
    return known;
  }
  const measure = new Measure(plan.around, find, offered(model));
  if (wish.by === 'piles' && !isLoaded(plan, measure)) return null;
  const { best, all, why } = yield* search(plan, measure, looking);
  // the others are many, and only for those who compare
  const found = { best, all: looking?.all || !best ? all : [best], why };
  if (lately.size >= LATELY) lately.delete(lately.keys().next().value!);
  lately.set(key, found);
  return found;
}

const LATELY = 32;
/** What was worked out last: a form tries what it is going to do, and does it then; a script may be run again for every answer. */
const lately = new Map<string, Found<Choice>>();
/** All that an answer depends on. */
const keyOf = ({ by, choice, auto, base, instead }: Wish, { around }: Plan<Choice>, looking?: Looking): string =>
  JSON.stringify([by, choice, auto, base, instead, looking, { ...around, heat: null, protect: null }]);

/** Runs something to its end in one go. */
export function finished<R>(work: Generator<void, R, void>): R {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}

export type Merit = 'cheapest' | 'fewest' | 'lightest';
/** The best of all designs by each measure; one that is best by two of them comes once, with both. */
export function choices<C>(all: readonly Design<C>[]): { readonly design: Design<C>; readonly merits: readonly Merit[] }[] {
  const holding = all.filter((d) => !d.problems.length);
  const among = holding.length ? holding : all.slice(0, 1);
  const least = (by: (d: Design<C>) => number) =>
    among.reduce<Design<C> | null>((best, d) => (best && (by(best) - by(d) || best.cost.total - d.cost.total) <= 0 ? best : d), null);
  const picked: [Merit, Design<C> | null][] = [
    ['cheapest', among[0] ?? null],
    ['fewest', least((d) => d.pieces)],
    ['lightest', least((d) => Math.round(d.mass))],
  ];
  const out = new Map<Design<C>, Merit[]>();
  for (const [merit, d] of picked) if (d) out.set(d, [...(out.get(d) ?? []), merit]);
  return [...out].map(([design, merits]) => ({ design, merits }));
}
