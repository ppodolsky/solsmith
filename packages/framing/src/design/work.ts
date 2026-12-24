import type { FramingModel, Made } from '../model/model';
import { findMaterial } from '../materials/presets';
import { offered, ownMaterials } from '../model/swap';
import type { PileFieldSpec } from '../generate/piles';
import { baseNamed } from '../generate/bases';
import type { TerraceChoice } from '../generate/decks';
import { roofBases, type RoofBase } from '../generate/start';
import type { HouseSpec } from '../generate/walls';
import { safetyAsked } from '../strength';
import { Measure, type Design, type Find } from './measure';
import type { Plan } from './plan';
import { HOUSE_FREE, houseFree, housePlan } from './house';
import { PILES_FREE, pilesPlan } from './piles';
import { TERRACE_FREE, terracePlan } from './terrace';
import { ROOF_FREE, roofPlan, type RoofWish } from './roof';
import { search, type Found, type Looking } from './search';

/** What was chosen about something that is made as a whole. */
export type Choice = Readonly<Record<string, unknown>>;

/** What can be worked out about each thing that is made as a whole; the rest is for people to say. */
export const FREE: Readonly<Record<Made['by'], readonly string[]>> = {
  roof: ROOF_FREE,
  house: HOUSE_FREE,
  piles: PILES_FREE,
  terrace: TERRACE_FREE,
  loop: [],
};

/** The same for one thing as it is chosen. */
export const freeOf = (by: Made['by'], choice: Choice): readonly string[] =>
  by === 'house' ? houseFree(choice as unknown as HouseSpec) : FREE[by];

/** Something to be worked out: its choices, with usual ones where nobody has said anything. */
export interface Wish {
  readonly by: Made['by'];
  readonly choice: Choice;
  /** Fields the search decides; all others stay as they are. `safety` among the choices is how strong it has to be. */
  readonly auto: readonly string[];
  /** What a roof goes on, a terrace goes round, or piles stand under. */
  readonly base?: RoofBase;
  /** Id of an earlier version of it, which is not to be there with it. */
  readonly instead?: string;
}

/** What something that is made stands on, beside, or under. */
export function baseOfMade(
  model: Pick<FramingModel, 'items' | 'groups' | 'preset' | 'customMaterials'>,
  { by, with: { on, under } }: Made,
): RoofBase | undefined {
  if (by === 'terrace' && on !== undefined) return baseNamed(model, (id) => findMaterial(id, ownMaterials(model)), String(on));
  return roofBases(model).find((b) => b.key === (on ?? under));
}

/** To work out again what is there: what was worked out before, or all that can be when nothing was. */
export function wishAgain(
  model: FramingModel,
  { id, made }: { readonly id: string; readonly made: Made },
): Wish & { readonly auto: readonly string[] } {
  const { auto, on: _, ...choice } = made.with;
  const base = baseOfMade(model, made);
  return {
    by: made.by,
    choice,
    auto: (auto as readonly string[] | undefined) ?? freeOf(made.by, choice),
    instead: id,
    ...(base && { base }),
  };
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
    if (by === 'terrace') return terracePlan(on, choice as unknown as TerraceChoice, base ?? null, instead, without);
    return by === 'piles' ? pilesPlan(on, choice as unknown as PileFieldSpec, base, without) : null;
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
  const open = hasLoads(model) && wish.auto.length ? planOf(wish, model, find) : null;
  if (!open) return null;
  const plan = { ...open, around: heldTo(open.around, wish) };
  const key = keyOf(wish, plan, looking);
  const known = lately.get(key);
  if (known) {
    // what is asked for again is kept longest
    lately.delete(key);
    lately.set(key, known);
    return movedTo(wish.choice, known);
  }
  const measure = new Measure(plan.around, find, offered(model));
  if (wish.by === 'piles' && !isLoaded(plan, measure)) return null;
  const { best, all, why } = yield* search(plan, measure, looking);
  // the others are many, and only for those who compare
  const found = { best, all: looking?.all || !best ? all : [best], why };
  if (lately.size >= LATELY) lately.delete(lately.keys().next().value!);
  lately.set(key, { choice: wish.choice, found });
  return found;
}

/** More than a script waits for, see `patiently`. */
const LATELY = 128;
/** What was worked out last: a form tries what it is going to do, and does it then; a script may be run again for every answer. */
const lately = new Map<string, { readonly choice: Choice; readonly found: Found<Choice> }>();
/**
 * All that an answer depends on. On level ground the same thing in the same surroundings comes to the
 * same wherever it is, whatever it is called: twenty roofs in a yard are worked out once.
 */
function keyOf(wish: Wish, { around }: Plan<Choice>, looking?: Looking): string {
  const { by, auto, base, instead } = wish;
  const { origin, on: _, under: __, ...choice } = wish.choice;
  const { items, groups, heat: ___, protect: ____, ...rest } = around;
  const from = around.land ? { x: 0, y: 0 } : ((base?.footprint.origin ?? origin ?? { x: 0, y: 0 }) as { x: number; y: number });
  const { site } = around;
  const safe = new Map(groups.map((g) => [g.id, safetyAsked(site, g.made?.with.safety)]));
  const things = items.map(({ id: _id, group, ...i }) => ({ ...i, name: '', safe: (group && safe.get(group)) || 0 }));
  const roof = groups.find((g) => g.made?.by === 'roof' && g.made.with.on === instead)?.made?.with;
  const { key: _key, name: _called, ...under } = base ?? { key: '', name: '' };
  return JSON.stringify([by, choice, origin, auto, under, roof && { ...roof, on: null }, looking, things, rest], (k, v: unknown) =>
    k !== 'size' && isPlace(v) ? { ...v, x: near(v.x - from.x), y: near(v.y - from.y) } : typeof v === 'number' ? near(v) : v,
  );
}
const isPlace = (v: unknown): v is { x: number; y: number } =>
  typeof v === 'object' && v !== null && 'x' in v && 'y' in v && typeof v.x === 'number' && typeof v.y === 'number';
const near = (v: number) => Math.round(v * 1e4) / 1e4;

/** The same answer for the same thing in another place: its sizes, with what is said about this one. */
function movedTo(choice: Choice, { choice: was, found }: { readonly choice: Choice; readonly found: Found<Choice> }): Found<Choice> {
  if (JSON.stringify(choice) === JSON.stringify(was)) return found;
  const here = (d: Design<Choice>): Design<Choice> => ({
    ...d,
    choice: { ...choice, ...Object.fromEntries(Object.entries(d.choice).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k]))) },
  });
  return { ...found, best: found.best && here(found.best), all: found.all.map(here) };
}
/** With the margin of safety that is asked of it, for the judge to find. */
function heldTo({ groups, ...around }: FramingModel, { by, choice: { safety } }: Wish): FramingModel {
  return { ...around, groups: [...groups, { id: by, name: '', made: { by, with: { safety } } }] };
}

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
