import { DoneWith, IdsUnder, perform, ScriptError, type Command, type Json, type Language, type Verb } from '@buildkit/script';
import { add, sub, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import { byHand, countOf, withByHand } from '../generate/byhand';
import { carried } from '../generate/carry';
import { asMade } from '../generate/place';
import type { FramingModel, Grip, Group, Item, Made, Recipe } from '../model/model';
import type { Pose } from '../model/pose';
import { piecesOf } from '../model/recipes';
import { changedByHand, editsKept, followed, redoneWith } from './made';
import { checked, finder, idsOf, optionsOf, pointIn, textOf } from './read';
import { readGrips } from '../file/file';
import { prune, withRecipes, type Project } from './state';

/**
 * What a generator makes, as one thing: `make("Fence", { Length: 8000 })`, and then
 * `remake("Fence", { Length: 9000 })`. The script itself only runs where scripts run (`play.ts`): the
 * commands that came out of it go into the history, and do the same again without it.
 */

const HOW = ['script', 'id', 'at', 'does', 'edits', 'alone', 'grips'];
/** What the player of a script adds to a command. */
export interface Played {
  readonly script?: string;
  /** Of the recipe, under which everything in it is named. */
  readonly id: string;
  readonly at: Vec3;
  readonly does: readonly Command[];
  readonly grips?: readonly Grip[];
}
export const isPlayed = (how: Json | undefined): boolean => how !== null && typeof how === 'object' && !Array.isArray(how) && 'does' in how;

export function playedIn(how: Json | undefined): Played & { readonly drop: boolean; readonly alone: boolean } {
  const { script, id, at, does, edits, alone, grips } = optionsOf(how, HOW);
  if (!Array.isArray(does)) throw new ScriptError('this has to be done by a script');
  const commands = (does as readonly Json[]).map((c): Command => {
    const { do: verb, args } = c as unknown as Partial<Command>;
    if (typeof verb !== 'string' || !Array.isArray(args)) throw new ScriptError('this is not a command');
    return { do: verb, args };
  });
  return {
    ...(script !== undefined && { script: textOf(script, 'script') }),
    id: textOf(id, 'id'),
    at: pointIn(at, 'at'),
    does: commands,
    ...(grips !== undefined && { grips: checked(() => readGrips(grips)) }),
    drop: edits === 'drop',
    alone: alone === true,
  };
}

const answersIn = (v: Json | undefined): Readonly<Record<string, Json>> => {
  if (v === undefined || v === null) return {};
  if (typeof v !== 'object' || Array.isArray(v)) throw new ScriptError('answers go in { "the question": answer }');
  return v as Readonly<Record<string, Json>>;
};

/** What a name or an id means among the things scripts made. */
export function recipeNamed(m: FramingModel, what: Json | undefined): Recipe | undefined {
  if (typeof what !== 'string') return undefined;
  const said = what.toLowerCase();
  return m.recipes?.find((r) => r.id === what) ?? m.recipes?.find((r) => r.name.toLowerCase() === said);
}

/** The project without it, as it was before it was made; what somebody put on it since stays. */
export function withoutRecipe<P extends Project>(p: P, r: Recipe): P {
  const own = idsOf(piecesOf(p.model, r));
  const groups = new Set(r.made.groups.map((g) => g.id));
  const model = { ...p.model, items: p.model.items.filter((i) => !own.has(i.id)), groups: p.model.groups.filter((g) => !groups.has(g.id)) };
  return {
    ...p,
    model: prune(
      withRecipes(
        model,
        model.recipes?.filter((x) => x.id !== r.id),
      ),
    ),
  };
}

/** Parts of a project that a generator may ask about but has no business to change, or it cannot be run again. */
const AROUND = ['preset', 'site', 'heat', 'energy', 'land', 'joints', 'settings'] as const;
const sameJson = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** What these commands made, unless they did something else as well. */
function madeBetween(before: FramingModel, after: FramingModel, does: readonly Command[]): Recipe['made'] | null {
  if (does.some((c) => c.do === 'remake') || AROUND.some((k) => !sameJson(before[k], after[k]))) return null;
  const old = new Map(before.groups.map((g) => [g.id, g]));
  // a roof takes the place of another one
  const groups = after.groups.filter((g) => !g.plan && (!old.has(g.id) || (g.made?.by === 'roof' && g.made !== old.get(g.id)!.made)));
  const own = new Set(groups.map((g) => g.id));
  const known = new Map(before.items.map((i) => [i.id, i]));
  const isNew = (i: Item) => !known.has(i.id) || (!!i.group && own.has(i.group));
  const items = after.items.filter(isNew);
  const others = after.items.filter((i) => !isNew(i));
  const left = before.items.filter((i) => !(i.group && own.has(i.group)));
  if (!items.length || others.length !== left.length || others.some((i) => !sameJson(i, known.get(i.id)))) return null;
  const chosen = new Set(groups.flatMap((g) => (g.made ? [g.id] : [])));
  return {
    items: items.filter((i) => !(i.group && chosen.has(i.group))),
    groups: groups.map(({ id, made }) => ({ id, ...(made && { made }) })),
  };
}

type Head = Omit<Recipe, 'made' | 'pose'>;
function madeBy<P extends Project>(language: Language<P>, p: P, head: Head, does: readonly Command[]): { state: P; recipe: Recipe | null } {
  const ids = new IdsUnder(head.id);
  let state = p;
  // what gives way to it is not made by it, and does so when all of it is there
  const alone: Language<P> = { verbs: language.verbs, queries: language.queries };
  for (const c of does) {
    if (language.verbs[c.do]?.replaces) throw new ScriptError(`a generator cannot use "${c.do}"`);
    ({ state } = perform(alone, state, c, ids));
  }
  const made = madeBetween(p.model, state.model, does);
  if (!made) return { state, recipe: null };
  const recipe: Recipe = { ...head, made };
  return { state: { ...state, model: withRecipes(state.model, [...(state.model.recipes ?? []), recipe]) }, recipe };
}

const isSameChoice = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.01;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  const [x, y] = [a, b] as readonly Readonly<Record<string, unknown>>[];
  return [...new Set([...Object.keys(x!), ...Object.keys(y!)])].every((k) => isSameChoice(x![k], y![k]));
};
/** Choices as they come out of a script now, with those that somebody had changed after it. */
function choicesKept(was: Made, now: Made, next: Made): Made['with'] | null {
  const changed = [...new Set([...Object.keys(was.with), ...Object.keys(now.with)])].filter(
    (k) => k !== 'on' && k !== 'under' && !isSameChoice(was.with[k], now.with[k]),
  );
  if (!changed.length) return null;
  const own = changed.map((k): readonly [string, unknown] => {
    const [a, b, c] = [was, now, next].map((m) => m.with[k]);
    // moved by so much from where the script had put it
    return [k, k === 'origin' && a && b && c ? add(c as Vec3, sub(b as Vec3, a as Vec3)) : b];
  });
  return Object.fromEntries(Object.entries({ ...next.with, ...Object.fromEntries(own) }).filter(([, v]) => v !== undefined));
}

const posed = (m: FramingModel, r: Recipe, pose: Pose): FramingModel => ({ ...m, ...carried(m, idsOf(piecesOf(m, r)), pose, finder(m)) });

type WithMade = Group & { readonly made: Made };
/** A recipe that was just made again, with what had been changed by hand in what it had made before. */
function withHand(before: FramingModel, old: Recipe, after: FramingModel, next: Recipe): { model: FramingModel; lost: number } {
  let [model, lost] = [after, 0];
  const find = finder(after);
  const drop = (ids: ReadonlySet<string>) => (model = { ...model, items: model.items.filter((i) => !ids.has(i.id)) });

  // pieces, those on their own and those of each group
  const plain = ({ made: { groups } }: Recipe) => [undefined, ...groups.flatMap((g) => (g.made ? [] : [g.id]))];
  const [names, places] = [plain(old), plain(next)];
  const isIn = (r: Recipe, group: string | undefined) => {
    const own = new Set(plain(r));
    return (i: Item) => (group === undefined ? !(i.group && own.has(i.group)) : i.group === group);
  };
  const there = piecesOf(before, old).filter((i) => !(i.group && old.made.groups.some((g) => g.id === i.group && g.made)));
  const madeIds = idsOf(old.made.items);
  names.forEach((name, k) => {
    const was = old.made.items.filter(isIn(old, name));
    if (!was.length || k >= places.length) return;
    const ids = idsOf(was);
    // what was put into a group since belongs to it
    const now = there.filter((i) => ids.has(i.id) || (name !== undefined && i.group === name && !madeIds.has(i.id)));
    const items = next.made.items.filter(isIn(next, places[k]));
    if (!now.length) return void drop(idsOf(items));
    const pose = old.pose ?? asMade(ZERO);
    const kept = withByHand(byHand(was, now, true), { items: was, pose }, { items, pose }, find);
    lost += kept.lost;
    const own = idsOf(items);
    model = { ...model, items: [...model.items.filter((i) => !own.has(i.id)), ...kept.items] };
  });

  // houses, roofs and piles, by their choices and then by their pieces
  const turns = new Map<string, number>();
  for (const { id, made: was } of old.made.groups) {
    if (!was) continue;
    const turn = turns.get(was.by) ?? 0;
    turns.set(was.by, turn + 1);
    const to = next.made.groups.filter((g) => g.made?.by === was.by)[turn];
    const group = to && model.groups.find((g): g is WithMade => g.id === to.id && !!g.made);
    if (!group) continue;
    const now = before.groups.find((g): g is WithMade => g.id === id && !!g.made);
    if (!now) {
      drop(idsOf(model.items.filter((i) => i.group === group.id)));
      continue;
    }
    const { on } = group.made.with;
    const isBaseMoved = !sameJson(model.items.find((i) => i.id === on), next.made.items.find((i) => i.id === on)); // prettier-ignore
    const choices = choicesKept(was, now.made, group.made) ?? (isBaseMoved ? group.made.with : null);
    if (choices) model = redoneWith(model, group, choices);
    const kept = editsKept(before, now, model, group.id);
    model = kept.model;
    lost += kept.lost;
  }
  return { model: prune(model), lost };
}

/** How many things in it somebody changed by hand, or chose otherwise, since the script made it. */
export function changedInRecipe(m: FramingModel, r: Recipe): number {
  const chosen = new Map(r.made.groups.flatMap((g) => (g.made ? [[g.id, g.made] as const] : [])));
  const plain = piecesOf(m, r).filter((i) => !(i.group && chosen.has(i.group)));
  const inGroups = [...chosen].map(([id, was]) => {
    const now = m.groups.find((g) => g.id === id)?.made;
    return now ? changedByHand(m, id) + Number(!!choicesKept(was, now, was)) : 1;
  });
  return inGroups.reduce((a, b) => a + b, countOf(byHand(r.made.items, plain, true)));
}

const NEED = 'only a script can do this: it runs the generator';

/** The verbs, for a language and what keeps the rest of a project in step with its model. */
export function recipeVerbs<P extends Project>(
  language: () => Language<P>,
  remake: Verb<P>,
  follow: (p: P, id: () => string) => P = (p) => p,
) {
  const done = (state: P, id: string, things: readonly Item[], lost = 0) =>
    new DoneWith(state, { id, things: things.map((i) => i.id), notes: lost ? [{ code: 'byHand', value: lost }] : [] });
  return {
    make: {
      says: 'makes what a generator makes, one of presets() by its name, with these answers to its questions; the others as usual. It is one thing then, which remake() makes again with other answers. Gives { id, things }',
      takes: 'name, { "the question": answer, … }?',
      example: 'make("Workbench", { Length: 2000 })',
      run: (p, [name, answers, how]) => {
        if (!isPlayed(how)) throw new ScriptError(NEED);
        const { script = '', id, at, does, alone, grips } = playedIn(how);
        const head = {
          id,
          name: textOf(name, 'the name of a generator'),
          script,
          answers: answersIn(answers),
          at,
          ...(grips && { grips }),
        };
        const { state, recipe } = madeBy(language(), p, head, does);
        const old = idsOf(p.model.items);
        const things = recipe ? piecesOf(state.model, recipe) : state.model.items.filter((i) => !old.has(i.id));
        return done(alone && recipe ? { ...state, model: withRecipes(state.model, p.model.recipes) } : state, id, things);
      },
    },
    remake: {
      ...remake,
      says: `${remake.says}. What a generator made is made again with other answers to its questions`,
      takes: `${remake.takes}; or { "the question": answer }, { edits? } for what a generator made`,
      run: (p, [what, said, how], id) => {
        const old = recipeNamed(p.model, what);
        if (!old || (!isPlayed(how) && p.model.groups.some((g) => g.made && g.name === what)))
          return remake.run(p, said === undefined ? [what!] : [what!, said], id);
        if (!isPlayed(how)) throw new ScriptError(NEED);
        const { at, does, drop, grips } = playedIn(how);
        const { pose, made: _, grips: __, ...head } = old;
        const bare = follow(withoutRecipe(p, old), id);
        const { state, recipe } = madeBy(language(), bare, { ...head, at, answers: answersIn(said), ...(grips && { grips }) }, does);
        if (!recipe) throw new ScriptError(`"${old.name}" makes nothing with these answers`);
        const placed = pose ? { ...state, model: posed(state.model, recipe, pose) } : state;
        const now = placed.model.recipes!.find((r) => r.id === old.id)!;
        const { model, lost } = drop ? { model: placed.model, lost: 0 } : withHand(p.model, old, placed.model, now);
        return done(follow({ ...placed, model: followed(p.model, model, now) }, id), old.id, piecesOf(model, now), lost);
      },
    },
  } as const satisfies Readonly<Record<string, Verb<P>>>;
}
