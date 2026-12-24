import { ScriptError, type Json } from '@buildkit/script';
import { choices, finished, FREE, hasLoads, holds, wishAgain, worked, type Choice, type Design, type Found, type Wish } from '../design';
import type { FramingModel, Made } from '../model/model';
import { moneyOf } from '../prices';
import { finder, type Given } from './read';

/** The words of the language for sizes that are worked out: `cheapest: true`, and "auto" for one of them. */

/** What `cheapest` and the words of the history that go with it are called. */
export const AUTO_NAMES = ['cheapest', 'auto'] as const;
const AUTO = 'auto';

export interface Auto {
  /** Fields that are worked out, now or the last time. */
  readonly fields: readonly string[];
  /** Whether to work them out now; a history that is run again has the answer already. */
  readonly isAsked: boolean;
  /** What was said without the words for this. */
  readonly said: Given;
}

const namesIn = (v: Json, by: Made['by']): readonly string[] => {
  const names = Array.isArray(v) ? (v as readonly Json[]) : [];
  const strange = names.length || Array.isArray(v) ? names.find((n) => !FREE[by].includes(n as string)) : v;
  if (strange !== undefined) throw new ScriptError(`what can be worked out: ${FREE[by].map((f) => `"${f}"`).join(', ') || 'nothing here'}`);
  return names as readonly string[];
};

/**
 * What of a thing is to be worked out. What somebody says stays as said, now and the next time;
 * `before`: what was worked out when it was made.
 */
export function autoIn(by: Made['by'], given: Given, before: readonly string[] = []): Auto {
  const { cheapest, auto, ...rest } = given;
  if (cheapest !== undefined && typeof cheapest !== 'boolean') throw new ScriptError('cheapest is true or false');
  const freed = Object.keys(rest).filter((k) => rest[k] === AUTO);
  if (freed.length) namesIn(freed, by);
  const said = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== AUTO));
  if (auto !== undefined) return { fields: namesIn(auto, by), isAsked: false, said };
  const was = before.length || !cheapest ? before : FREE[by];
  const fields = cheapest === false ? [] : FREE[by].filter((f) => (was.includes(f) || freed.includes(f)) && !(f in said));
  return { fields, isAsked: fields.length > 0, said };
}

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
  const { fields, isAsked } = auto;
  const { auto: _, ...plain } = choice;
  const as = (c: Choice, design?: Json): Solved => {
    const names = fields.length ? { auto: fields } : {};
    // said even when there is none left, so that running it again forgets them too
    const found = isAsked || fields.length ? json({ ...(isAsked && cameOut(plain, c, fields)), auto: fields }) : {};
    return { choice: { ...c, ...names }, found: found as Given, ...(design !== undefined && { design }) };
  };
  if (!isAsked) return as(plain);
  if (!hasLoads(model)) return as(plain, UNLOADED);
  const best = bestOf(finished(worked({ by, choice: plain, auto: fields, ...around }, model, finder(model))));
  return best ? as(best.choice, json(toldOf(model, best))) : as(plain, nothingOn(by, model));
}
function bestOf(found: Found<Choice> | null): Design<Choice> | null {
  if (!found) return null;
  if (found.best) return found.best;
  const [why] = found.why;
  throw new ScriptError(`this cannot be built: ${why?.code === 'spec' ? why.what : 'nothing on offer fits'}`);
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
  const found = finished(worked(wish, model, finder(model), { all: true }));
  return json(
    choices(found?.all ?? []).map(({ design, merits }) => ({
      best: merits,
      ...toldOf(model, design),
      choice: pick(design.choice, wish.auto),
    })),
  );
}
