import { command, IdsUnder, ScriptError, type Command, type Json, type Language, type NewIds } from '@buildkit/script';
import type { Around } from '@buildkit/script/run';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from '../model/geometry';
import type { Grip, Recipe } from '../model/model';
import { Questions, type Answers } from '../presets/ask';
import { writeObjects } from '../presets/objects';
import type { Preset } from '../presets/preset';
import { placeFor } from './objects';
import { asPoint, finder, pointIn, textOf } from './read';
import { isPlayed, recipeNamed } from './recipe';
import type { Project } from './state';

/**
 * Runs generators for `make` and `remake`. A script says one of them by name; here its own script is run
 * on the project as it is, and what comes out goes into the command: plain commands, and where the first
 * thing went. The history does them again without a script to run.
 */

export type Source = Pick<Preset, 'name' | 'makes'>;
export interface Player<P extends Project> {
  /** `runScript`, which brings a parser along that is only loaded when there is a script. */
  readonly run: (source: string, on: P, language: Language<P>, around: Around<P>) => { readonly commands: readonly Command[] };
  readonly language: Language<P>;
  /** Finds a preset by its name or id. */
  readonly find: (name: string) => Source | null;
  /** The project without something that is made again. */
  readonly without: (p: P, r: Recipe) => P;
  readonly selected?: () => readonly string[];
}

/** Where commands put things that nobody has said a place for, by their place among what they are given. */
const PLACED: Readonly<Record<string, number>> = {
  container: 0,
  house: 0,
  loop: 0,
  piles: 0,
  terrace: 0,
  containerRow: 0,
  pileGrid: 0,
  put: 1,
};
const isOptions = (v: Json | undefined): v is Readonly<Record<string, Json | undefined>> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** The command with the place said that it would have found for itself. */
function withSpot(c: Command, spot: () => readonly Json[]): Command {
  const at = PLACED[c.do];
  if (at === undefined) return c;
  if (at) return c.args[at] === undefined ? { ...c, args: [...c.args.slice(0, at), spot()] } : c;
  const given = c.args[0] ?? {};
  if (!isOptions(given) || given.at !== undefined || given.under !== undefined || given.around !== undefined) return c;
  return { ...c, args: [{ ...given, at: spot() }, ...c.args.slice(1)] };
}

const MOST_WITHIN = 5;
const FAR = 100_000; // mm, where a question sets no limit
const ROOM = 2000; // mm, between what a generator puts side by side

/** For `Around.prepare` of a run. */
export function player<P extends Project>({ run, language, find, without, selected = () => [] }: Player<P>) {
  const said = (state: P, name: string, args: readonly Json[] = []) => language.queries[name]!.answer(state, args);
  const sourceOf = (name: Json | undefined): Source => {
    const source = find(textOf(name, 'the name of a generator'));
    if (!source) throw new ScriptError(`there is no preset ${JSON.stringify(name)}: see presets()`);
    return source;
  };

  /** Runs a script by itself. `first`: where its first thing goes, when it was made before. */
  function play(name: string, script: string, on: P, answers: Answers, id: string, first: Vec3 | null, depth: number) {
    if (depth > MOST_WITHIN) throw new ScriptError('these generators use one another without end');
    const questions = new Questions(answers);
    const known = new Set(on.model.items.map((i) => i.id));
    let at = first;
    // the same places each time, whatever else has come to stand on the site
    const spot = (state: P): readonly Json[] => {
      at ??= pointIn(said(state, 'freeSpot'), 'at');
      const own = state.model.items.filter((i) => !known.has(i.id));
      const { x } = boundsOf(own.flatMap((i) => [...itemPoints(i, finder(state.model))]))?.max ?? { x: -Infinity };
      if (x < at.x) return [at.x, at.y, at.z];
      return asPoint(placeFor(state.model, [Math.ceil((x + ROOM) / 100) * 100, at.y]));
    };
    try {
      const { commands } = run(script, on, language, {
        step: 0,
        ids: new IdsUnder(id),
        queries: { ask: questions.ask, freeSpot: spot, selected: () => selected() },
        prepare: (c, state, ids) =>
          prepared(
            withSpot(c, () => spot(state)),
            state,
            ids,
            depth + 1,
          ),
      });
      const asked = Object.fromEntries(questions.asked.map((q) => [q.label, q.value]));
      const strange = Object.keys(answers).find((k) => !Object.hasOwn(asked, k));
      const grips = questions.asked.flatMap((q): Grip[] =>
        q.kind === 'length' && q.along ? [{ name: q.label, along: q.along, min: q.min ?? 0, max: q.max ?? FAR }] : [],
      );
      return { asked, strange, how: { id, at: Object.values(at ?? vec(0, 0, 0)), does: commands, ...(grips.length && { grips }) } };
    } catch (e) {
      if (!(e instanceof ScriptError) || !depth) throw e;
      throw new ScriptError(`${name}: ${e.message}`, undefined, e);
    }
  }
  const isUnknown = (name: string, words: string, asked: object) =>
    new ScriptError(`${name} does not ask "${words}": it asks ${Object.keys(asked).map((k) => `"${k}"`).join(', ') || 'nothing'}`); // prettier-ignore

  function made(c: Command, state: P, ids: NewIds, depth: number): Command {
    const [name, answers, how] = c.args;
    const own = isOptions(how) && typeof how.script === 'string' ? how.script : null;
    const source: Source = own === null ? sourceOf(name) : { name: textOf(name, 'name'), makes: { kind: 'script', source: own } };
    const { makes } = source;
    if (makes.kind === 'objects')
      return withSpot(command('put', writeObjects(makes.objects)), () => said(state, 'freeSpot') as readonly Json[]);
    const id = ids.next(state);
    const given = (answers ?? {}) as Answers;
    const { how: played, asked, strange } = play(source.name, makes.source, state, given, id, null, depth);
    if (strange !== undefined) throw isUnknown(source.name, strange, asked);
    // one that another one uses is a part of that
    return command('make', source.name, asked, { script: makes.source, ...played, ...(depth > 1 && { alone: true }) });
  }
  function remade(c: Command, state: P, r: Recipe, depth: number): Command {
    const [what, answered, how] = c.args;
    const given = (answered ?? {}) as Answers;
    const answers = { ...(r.answers as Answers), ...given };
    const { how: played, asked } = play(r.name, r.script, without(state, r), answers, r.id, r.at, depth);
    const strange = Object.keys(given).find((k) => !Object.hasOwn(asked, k));
    if (strange !== undefined) throw isUnknown(r.name, strange, asked);
    return command('remake', what!, asked, { ...(isOptions(how) && how), ...played });
  }

  function prepared(c: Command, state: P, ids: NewIds, depth: number): Command {
    if (isPlayed(c.args[2])) return c;
    if (c.do === 'make') return made(c, state, ids, depth);
    const [what] = c.args;
    const r = c.do === 'remake' ? recipeNamed(state.model, what) : undefined;
    const isGroup = !!r && r.id !== what && state.model.groups.some((g) => g.made && g.name === what);
    return r && !isGroup ? remade(c, state, r, depth) : c;
  }
  return (c: Command, state: P, ids: NewIds): Command => prepared(c, state, ids, 1);
}
