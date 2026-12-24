import { ScriptError, type Json } from '@buildkit/script';
import { baseAmong } from '../generate/bases';
import { isPileMaterial, type MaterialKind } from '../materials/materials';
import { MAKERS, type FramingModel, type Item } from '../model/model';
import { finder, materialIn, optionsOf, textOf, things, type Given } from '../script/read';
import { thingOf } from '../file/world';
import type { Project } from '../script/state';

/**
 * What a generator asks before it makes something: `const width = ask("Width", 4000, { unit: "mm" })`.
 * The questions stand in the script itself, so one text is all there is to a generator. Whoever runs it
 * gives answers by the words of the questions; what is not answered is as usual. The questions of a run
 * are its form: a question that only comes up after an answer is there as soon as the answer is.
 */

/** A thing there is to choose: a piece of the model, or a whole house or roof. */
export interface Candidate {
  readonly id: string;
  readonly name: string;
  /** Of a piece; what was made as a whole goes by its name. */
  readonly role?: string;
}
/** Kinds of materials to choose among; piles are sticks of their own. */
export type MaterialSort = MaterialKind | 'pile';
export const MATERIAL_SORTS = ['stick', 'pile', 'sheet', 'cover', 'roll', 'slab', 'block', 'bulk', 'unit'] as const satisfies readonly MaterialSort[]; // prettier-ignore

/** Which way of its own something gets longer with an answer: to the right, to the back, up. */
export const ALONG = ['x', 'y', 'z'] as const;
export type Along = (typeof ALONG)[number];

export type Question = {
  /** The words of the question; it is known by them. */
  readonly label: string;
  /** The answer that counts now: the one given, or the usual one. */
  readonly value: Json;
} & (
  | { readonly kind: 'length'; readonly min?: number; readonly max?: number; readonly along?: Along }
  | { readonly kind: 'number'; readonly min?: number; readonly max?: number; readonly whole?: true }
  | { readonly kind: 'yesNo' }
  | { readonly kind: 'choice'; readonly of: readonly { readonly value: string | number; readonly label: string }[] }
  | { readonly kind: 'material'; readonly of: MaterialSort }
  | { readonly kind: 'thing'; readonly of: readonly Candidate[] }
);
export type Answers = Readonly<Record<string, Json>>;

/** How `ask` is explained to those who write scripts, people and assistants. */
export const ABOUT_ASKING = `ask(words, usual, options?): asks whoever runs the script, and gives the answer; the usual one when nobody says otherwise. A script with questions is a generator: saved as a preset, it shows them as a form
  options for a length { unit: "mm", min?, max?, along?: "x" | "y" | "z" }, where along says which way all of it gets longer with that, so that it can be pulled at in the drawing; for a number { min?, max?, whole?: true }; one of several { of: ["a", "b"] } or { of: { a: "What is shown for a" } };
  something of the project { thing: "container" }, by role, or "house", "roof", "piles", "terrace", "loop" for one made as a whole, or a list of these: gives its id, null when there is none;
  a material { material: "${MATERIAL_SORTS.join('" | "')}" }: gives its id. With true or false as usual, no options: yes or no
  const n = ask("Posts", 4, { whole: true, min: 2, max: 20 }); if (ask("With a roof", true)) { const pitch = ask("Pitch, °", 10, { min: 1, max: 45 }) }`;

/** A form of more fields than this is a mistake, or meant to harm. */
const MOST = 50;
const LISTED = 200;
const OPTIONS = ['unit', 'along', 'min', 'max', 'whole', 'of', 'thing', 'material'];

/** The questions of one run of a script, in order, with the answers given to them. */
export class Questions {
  private readonly list: Question[] = [];
  /** `round`: makes a usual length round in the units of a form, see `roundLength`; a script by itself keeps its own. */
  constructor(
    private readonly answers: Answers = {},
    private readonly round: (mm: number) => number = (mm) => mm,
  ) {}

  /** Those asked so far; after a run that failed, also the one whose answer did not fit. */
  get asked(): readonly Question[] {
    return this.list;
  }

  /** For `Around.queries` of a run. */
  readonly ask = ({ model }: Project, [words, usual, given]: readonly Json[]): Json => {
    const label = textOf(words, 'the question').trim().slice(0, 100);
    if (!label) throw new ScriptError('the question has no words');
    const before = this.list.find((q) => q.label === label);
    if (before) return before.value;
    if (this.list.length >= MOST) throw new ScriptError(`a script can ask ${MOST} questions at most`);
    const answer = Object.hasOwn(this.answers, label) ? this.answers[label]! : undefined;
    const options = optionsOf(given ?? undefined, OPTIONS);
    const { question, wrong } = questionOf(model, label, this.offered(usual ?? null, options), options, answer);
    this.list.push(question);
    if (wrong) throw new ScriptError(`"${label}" ${wrong}`);
    return question.value;
  };

  /** The usual answer as it is offered: a round length, if that is still within the limits. */
  private offered(usual: Json, { unit, min, max }: Given): Json {
    if (unit !== 'mm' || typeof usual !== 'number') return usual;
    const round = this.round(usual);
    return (typeof min === 'number' && round < min) || (typeof max === 'number' && round > max) ? usual : round;
  }
}

interface Asked {
  readonly question: Question;
  /** Why its answer cannot be used. */
  readonly wrong?: string;
}

function questionOf(model: FramingModel, label: string, usual: Json, o: Given, answer: Json | undefined): Asked {
  const value = answer ?? usual;
  if (o.thing !== undefined) {
    const of = candidates(model, o.thing);
    const id = among(model, of, value) ?? (answer == null ? (among(model, of, usual) ?? of[0]?.id ?? null) : undefined);
    const names = of.map((c) => JSON.stringify(c.id)).join(', ');
    return { question: { kind: 'thing', label, value: id ?? value, of }, ...(id === undefined && { wrong: `is one of ${names || 'nothing: there is none yet'}` }) }; // prettier-ignore
  }
  if (o.material !== undefined) {
    const sort = MATERIAL_SORTS.find((s) => s === o.material);
    if (!sort) throw new ScriptError(`material is one of ${MATERIAL_SORTS.map((s) => `"${s}"`).join(', ')}`);
    const id = materialIn(model, value);
    return { question: { kind: 'material', label, value: id, of: sort }, ...(!isOfSort(model, id, sort) && { wrong: `is not a ${sort}` }) };
  }
  if (o.of !== undefined) {
    const of = choices(o.of);
    const found = of.find((c) => c.value === value);
    const names = of.map((c) => JSON.stringify(c.value)).join(', ');
    return { question: { kind: 'choice', label, value, of }, ...(!found && { wrong: `is one of ${names}` }) };
  }
  if (typeof usual === 'boolean')
    return { question: { kind: 'yesNo', label, value }, ...(typeof value !== 'boolean' && { wrong: 'is true or false' }) };
  if (typeof usual !== 'number')
    throw new ScriptError(`"${label}" needs a usual answer: a number, true or false, or one of { of: […] }, { thing }, { material }`);
  return numbered(label, value, o);
}

function numbered(label: string, value: Json, o: Given): Asked {
  if (o.unit !== undefined && o.unit !== 'mm') throw new ScriptError('unit is "mm", or left out');
  const limit = (k: 'min' | 'max') => {
    const v = o[k];
    if (v !== undefined && typeof v !== 'number') throw new ScriptError(`${k} has to be a number`);
    return v === undefined ? {} : { [k]: v };
  };
  const range: { readonly min?: number; readonly max?: number } = { ...limit('min'), ...limit('max') };
  const { min = -Infinity, max = Infinity } = range;
  const isLength = o.unit === 'mm';
  const whole = !isLength && o.whole === true;
  const along = ALONG.find((a) => a === o.along);
  if (o.along !== undefined && (!along || !isLength)) throw new ScriptError('along is "x", "y" or "z", for a length');
  const question: Question = isLength
    ? { kind: 'length', label, value, ...range, ...(along && { along }) }
    : { kind: 'number', label, value, ...range, ...(whole && { whole }) };
  const unit = isLength ? ' mm' : '';
  const wrong =
    typeof value !== 'number'
      ? 'has to be a number'
      : value < min
        ? `is at least ${min}${unit}`
        : value > max
          ? `is at most ${max}${unit}`
          : whole && !Number.isInteger(value)
            ? 'is a whole number'
            : undefined;
  return { question, ...(wrong !== undefined && { wrong }) };
}

/** `["a", "b"]`, or `{ a: "What is shown for a" }`. */
function choices(v: Json): { readonly value: string | number; readonly label: string }[] {
  const pairs: (readonly [Json, Json | undefined])[] = Array.isArray(v)
    ? (v as readonly Json[]).map((x) => [x, typeof x === 'string' ? x : JSON.stringify(x)] as const)
    : v !== null && typeof v === 'object'
      ? Object.entries(v)
      : [];
  if (!pairs.length || pairs.length > LISTED) throw new ScriptError('of is a list of what can be chosen, or { value: "what is shown" }');
  return pairs.map(([value, label]) => {
    if (typeof value !== 'string' && typeof value !== 'number') throw new ScriptError('what can be chosen are texts or numbers');
    return { value, label: textOf(label, 'what is shown') };
  });
}

const isOfSort = (model: FramingModel, id: string, sort: MaterialSort): boolean => {
  const m = finder(model)(id);
  return sort === 'pile' ? isPileMaterial(m) : m?.kind === sort && !isPileMaterial(m);
};

function candidates(model: FramingModel, wanted: Json): Candidate[] {
  const words = (Array.isArray(wanted) ? wanted : [wanted]) as readonly Json[];
  const found = words.flatMap((w): Candidate[] => {
    const maker = MAKERS.find((m) => m === w);
    return maker ? model.groups.filter((g) => g.made?.by === maker).map(({ id, name }) => ({ id, name })) : things(model, w).map(piece);
  });
  const unique = [...new Map(found.map((c) => [c.id, c])).values()].slice(0, LISTED);
  // things of one name are numbered
  const count = new Map<string, number>();
  return unique.map((c) => {
    const key = `${c.role} ${c.name}`;
    const n = (count.get(key) ?? 0) + 1;
    count.set(key, n);
    return n > 1 ? { ...c, name: `${c.name} (${n})`.trim() } : c;
  });
}
const piece = (i: Item): Candidate => ({ id: i.id, name: i.kind === 'box' ? i.name : '', role: thingOf(i).role });

/** The candidate meant by an id: the thing itself, the whole it belongs to, or what it is a roof of. */
function among(model: FramingModel, of: readonly Candidate[], id: Json | undefined): string | undefined {
  if (typeof id !== 'string') return undefined;
  const meant = [id, model.items.find((i) => i.id === id)?.group, baseAmong(model, [id])?.key];
  return of.find((c) => meant.includes(c.id))?.id;
}
