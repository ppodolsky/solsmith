import { ScriptError, writeCommand, type Command, type Json } from './command';

/** What a word of the language is, for people and for assistants. */
interface Word {
  /** In one line. */
  readonly says: string;
  /** What goes between the brackets: `what, [x, y, z], times?`. */
  readonly takes: string;
  readonly example: string;
}

/** Changes a document. Has to do the same every time it is given the same: undo runs the log again. */
export interface Verb<S> extends Word {
  /** `id` makes new ids, the same ones every time the command is run at its place. */
  run(state: S, args: readonly Json[], id: () => string): S | Done<S>;
}
export interface Done<S> {
  readonly state: S;
  /** What the call gives back to a script. */
  readonly value: Json;
}
/** Tells something about a document and leaves it alone. */
export interface Query<S> extends Word {
  answer(state: S, args: readonly Json[]): Json;
}

export interface Language<S> {
  readonly verbs: Readonly<Record<string, Verb<S>>>;
  readonly queries: Readonly<Record<string, Query<S>>>;
}

export class DoneWith<S> implements Done<S> {
  constructor(
    readonly state: S,
    readonly value: Json,
  ) {}
}

/** Runs one command on a document. */
export function perform<S>(language: Language<S>, state: S, c: Command, id: () => string): Done<S> {
  if (!Object.hasOwn(language.verbs, c.do)) throw new ScriptError(`there is no command "${c.do}"`);
  const r = language.verbs[c.do]!.run(state, c.args, id);
  return r instanceof DoneWith ? r : { state: r as S, value: null };
}

const SYNTAX = `A script is a small part of JavaScript: calls, const and let, + - * / %, comparisons, && || !, if, for (const x of list),
arrow functions, and map, filter, find, some, every, reduce, slice, sort, includes, concat, push, join, length on lists,
Math.*. There is nothing else: no page, no network, no import. Each call below that does something is one entry of the history;
a script that fails changes nothing.`;

/** Everything there is to know to write scripts, as one text: for a person to read, or an assistant to be told. */
export function manual<S>(language: Language<S>, about: string): string {
  const list = (words: Readonly<Record<string, Word>>) =>
    Object.entries(words).map(([name, w]) => `${name}(${w.takes}): ${w.says}\n  ${w.example}`).join('\n'); // prettier-ignore
  return [about, SYNTAX, 'THIS CHANGES THE PROJECT', list(language.verbs), 'THIS TELLS ABOUT IT', list(language.queries)].join('\n\n');
}

/** Commands as a script, one to a line. */
export const writeScript = (commands: readonly Command[]): string => commands.map(writeCommand).join('\n');
