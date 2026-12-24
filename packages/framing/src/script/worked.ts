import { outcome, ScriptError, type Json } from '@buildkit/script';
import { choices, FREE, freeOf, hasLoads, holds, wishAgain, worked, type Choice, type Design, type Wish } from '../design';
import type { FramingModel, Made } from '../model/model';
import { moneyOf } from '../prices';
import { SAFETY, safetyAsked } from '../strength';
import { finder, type Given } from './read';

/**
 * The words of the language for sizes that are worked out: how strong it has to be, with "auto" for
 * one of them; `auto` with a list is what the history says of sizes that are worked out already.
 */
export const AUTO_NAMES = ['safety', 'auto'] as const;
const AUTO = 'auto';

export interface Auto {
  /** Fields that are worked out, now or the last time. */
  readonly fields: readonly string[];
  /** Whether to work them out now; a history that is run again has the answer already. */
  readonly isAsked: boolean;
  /** The margin of safety asked for it; none when that of the project will do. */
  readonly safety?: number;
  /** What was said without the words for this. */
  readonly said: Given;
}

const namesIn = (v: Json, by: Made['by']): readonly string[] => {
  const names = Array.isArray(v) ? (v as readonly Json[]) : [];
  const strange = names.length || Array.isArray(v) ? names.find((n) => !FREE[by].includes(n as string)) : v;
  if (strange !== undefined) throw new ScriptError(`what can be worked out: ${FREE[by].map((f) => `"${f}"`).join(', ') || 'nothing here'}`);
  return names as readonly string[];
};

/** The margin of safety that is asked for; null for usual sizes, whatever they bear. */
export function safetyIn(v: Json | undefined): number | null | undefined {
  if (v === undefined || v === null) return v;
  const { least, most } = SAFETY;
  if (typeof v !== 'number') throw new ScriptError(`safety is a number from ${least} to ${most}, or null for the usual sizes`);
  if (v < least) throw new ScriptError(`safety cannot be below ${least}: that is what the code asks`);
  if (v > most) throw new ScriptError(`safety goes up to ${most}`);
  return v;
}

/**
 * What of a thing is to be worked out: all that is not said, unless somebody wants the usual sizes.
 * What is said stays as said, now and the next time. `made`: how it was made before; then it is what
 * was worked out at that time, and all of it once a margin of safety is asked for.
 */
export function autoIn(by: Made['by'], given: Given, made?: Made): Auto {
  const { auto, safety: asked, ...rest } = given;
  const safety = safetyIn(asked);
  const freed = Object.keys(rest).filter((k) => rest[k] === AUTO);
  if (freed.length) namesIn(freed, by);
  const said = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== AUTO));
  const own = safety === undefined ? (made?.with.safety as number | undefined) : (safety ?? undefined);
  const how = { said, ...(own !== undefined && { safety: own }) };
  if (auto !== undefined) return { ...how, fields: namesIn(auto, by), isAsked: false };
  const then = made ? autoOf(made) : [];
  // what it did not have then may be there now: joists in place of a slab
  const had = made ? freeOf(by, made.with) : [];
  const before = then.length ? [...then, ...FREE[by].filter((f) => !had.includes(f))] : [];
  const was = safety === null ? [] : before.length || (made && safety === undefined) ? before : FREE[by];
  const fields = FREE[by].filter((f) => (was.includes(f) || freed.includes(f)) && !(f in said));
  return { ...how, fields, isAsked: fields.length > 0 || (!!made && before.length > 0) };
}
/** Which sizes were worked out when it was made. */
export const autoOf = ({ with: { auto } }: Made) => (auto as readonly string[] | undefined) ?? [];

export interface Solved {
  /** With what was worked out in it, and the names of that. */
  readonly choice: Choice;
  /** What goes into the history beside what was said. */
  readonly found: Given;
  /** What a script is told about it; none when nothing was worked out. */
  readonly design?: Json;
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;
const pick = (c: Choice, fields: readonly string[]) => Object.fromEntries(fields.map((f) => [f, c[f]]));
/** What was worked out, and what followed from it: a ridge is cut from the same sticks as the rafters. */
const cameOut = (before: Choice, after: Choice, fields: readonly string[]) => {
  const others = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
  return pick(after, [...new Set([...fields, ...others])]);
};
const UNLOADED = { holds: false, wants: ['site({ code, snow, wind })'] };
/** Piles that nothing stands on, or walls of timbers and blocks. */
const NOTHING_ON_IT = { holds: false, wants: ['nothing here says what loads this: its sizes are the usual ones'] };
const nothingOn = (by: Made['by'], { site }: FramingModel) =>
  by === 'piles' && (site?.cargo == null || !site.soil) ? { holds: false, wants: ['site({ cargo, soil })'] } : NOTHING_ON_IT;
const round = (v: number, step = 0.01) => Math.round(v / step) / Math.round(1 / step);

/** A design in a few numbers. */
export function toldOf(model: FramingModel, d: Design<Choice>) {
  const { cost } = d;
  return {
    holds: holds(d),
    safety: safetyAsked(model.site, d.choice.safety),
    cost: Math.round(cost.total),
    money: moneyOf(model),
    ...(cost.isAbout && { about: true }),
    ...(cost.missing.length && { withoutPrice: cost.missing }),
    pieces: d.pieces,
    mass: round(d.mass, 1),
    volume: round(d.volume),
    use: round(d.use),
    ...(d.problems.length && { problems: d.problems }),
  };
}

/** Works out what is open about a choice; without loads the usual sizes stay. */
export function solved(
  model: FramingModel,
  by: Made['by'],
  choice: Choice,
  auto: Auto,
  around: Pick<Wish, 'base' | 'instead'> = {},
): Solved {
  const { isAsked, safety } = auto;
  const free = freeOf(by, choice);
  // a history says which were worked out then, and that stays
  const fields = isAsked ? auto.fields.filter((f) => free.includes(f)) : auto.fields;
  const { auto: _, safety: __, ...bare } = choice;
  const plain = { ...bare, ...(safety !== undefined && { safety }) };
  const as = (c: Choice, design?: Json): Solved => {
    const names = fields.length ? { auto: fields } : {};
    // said even when there is none left, so that running it again forgets them too
    const found = isAsked || fields.length ? json({ ...(isAsked && cameOut(plain, c, fields)), auto: fields }) : {};
    return { choice: { ...c, ...names }, found: found as Given, ...(design !== undefined && { design }) };
  };
  if (!isAsked || !auto.fields.length) return as(plain);
  if (!hasLoads(model)) return as(plain, UNLOADED);
  const found = fields.length && outcome(worked({ by, choice: plain, auto: fields, ...around }, model, finder(model)));
  if (!found) return as(plain, nothingOn(by, model));
  const { best, why } = found;
  // what cannot be put together says so itself when it is built
  return best ? as(best.choice, json(toldOf(model, best))) : as(plain, json({ holds: false, problems: why }));
}

/** What to say in a command to have a design: every size that came out, and which of them were worked out. */
export const sayDesign = (before: Choice, { choice }: Design<Choice>, fields: readonly string[]): Choice => ({
  ...cameOut(before, choice, fields),
  auto: fields,
});

/** The few best designs for something that is there. */
export function alternatives(model: FramingModel, group: { readonly id: string; readonly made: Made }): Json {
  const wish = wishAgain(model, group);
  if (!wish.auto.length) throw new ScriptError('there is nothing to work out about this');
  if (!hasLoads(model)) return [UNLOADED];
  const found = outcome(worked(wish, model, finder(model), { all: true }));
  return json(
    choices(found?.all ?? []).map(({ design, merits }) => ({
      best: merits,
      ...toldOf(model, design),
      choice: pick(design.choice, wish.auto),
    })),
  );
}
