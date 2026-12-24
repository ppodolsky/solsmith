import { emptyModel, player, Questions, writeObjects, type Answers, type Kit, type Question } from '@buildkit/framing';
import { isPile } from '@buildkit/pile-field';
import { patiently, ScriptError, type Command, type Json } from '@buildkit/script';
import { inTurns } from '@/lib/turns';
import { act, joined, LANGUAGE, newHistory, without, type Whole } from '../language';
import { findPreset, presetList } from './collection';

/** How many things there are of what people count, stored language-neutral. */
export interface Counts {
  /** Sticks, surfaces and hardware; piles and containers are counted on their own. */
  readonly pieces: number;
  readonly piles: number;
  readonly containers: number;
  /** Lines, circles, texts and backgrounds that are only drawn. */
  readonly shapes: number;
}

/** What a script would do to a project. */
export interface Trial {
  /** What it asked, in order, with the answers that count: its form. */
  readonly questions: readonly Question[];
  readonly commands: readonly Command[];
  /** Of its last line. */
  readonly answer: Json;
  readonly made: Counts;
  /** Ids of the things it made. */
  readonly ids: readonly string[];
  /** Why it cannot be done; then nothing is made. */
  readonly error?: ScriptError;
}

export interface Trying {
  /** Number of the step it would be. */
  readonly step: number;
  readonly answers?: Answers;
  readonly selected?: () => readonly string[];
  /** For the lengths a form offers, see `Questions`. */
  readonly round?: (mm: number) => number;
  /** Done first, in the same step. */
  readonly before?: readonly Command[];
}

/** Runs a script on a project without changing it. What it did are plain commands: they do the same again without the script. */
export async function tryScript(
  source: string,
  on: Whole,
  { step, answers, round, selected = () => [], before = [] }: Trying,
): Promise<Trial> {
  // the parser is only loaded once there is a script
  const { runScript } = await import('@buildkit/script/run');
  let questions = new Questions(answers, round);
  const prepare = player<Whole>({ run: runScript, language: LANGUAGE, find: findPreset, without, selected });
  try {
    // one line, so that the numbers of the lines stay right
    const first = before.map(({ do: verb, args }) => `${verb}(${args.map((a) => JSON.stringify(a)).join(', ')}); `).join('');
    const run = () => {
      questions = new Questions(answers, round);
      return runScript(first + source, on, LANGUAGE, {
        step,
        prepare,
        queries: { selected: () => selected(), ask: questions.ask, presets: presetList },
      });
    };
    const { state, commands, value } = await patiently(run, inTurns);
    return { questions: questions.asked, commands, answer: value, ...madeBetween(on, state) };
  } catch (error) {
    if (!(error instanceof ScriptError)) throw error;
    return { questions: questions.asked, commands: [], answer: null, made: NOTHING, ids: [], error };
  }
}

const NOTHING: Counts = { pieces: 0, piles: 0, containers: 0, shapes: 0 };
/** What is in a project that was not there before. */
export function madeBetween(before: Whole, after: Whole): Pick<Trial, 'made' | 'ids'> {
  const known = new Set<string>([
    ...before.model.items.map((i) => i.id),
    ...[...before.design.doc.lines, ...before.design.doc.elements, ...before.design.backgrounds].map((x) => x.id),
  ]);
  const isNew = (x: { readonly id: string }) => !known.has(x.id);
  const items = after.model.items.filter(isNew);
  const piles = items.filter((i) => i.kind === 'member' && i.role === 'pile').length;
  const containers = items.filter((i) => i.kind === 'box').length;
  const { doc, backgrounds } = after.design;
  const outlines = backgrounds.filter((b) => isNew(b) && !b.shapes.some((s) => 'title' in s && s.title === 'Container'));
  const shapes = [...doc.lines.filter((l) => !l.construction), ...doc.elements.filter((e) => !isPile(e)), ...outlines].filter(isNew);
  return {
    ids: items.map((i) => i.id),
    made: { piles, containers, pieces: items.length - piles - containers, shapes: shapes.length },
  };
}

/** What a kit brings into an empty project. */
export function countsOf(kit: Kit): Counts {
  const t = newHistory();
  const empty = joined({ name: '', model: emptyModel('eu') }, null);
  return madeBetween(empty, t.do(t.begin(empty), [act('put', writeObjects(kit))]).state).made;
}

/** The drawing with nothing in it, its usual pile kept. */
export const clearing = ({ design }: Pick<Whole, 'design'>): Command =>
  act('setDrawing', { backgrounds: [], doc: { points: [], lines: [], constraints: [], elements: [] }, defaults: design.defaults });
