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
  run: (state: S, args: readonly Json[], id: () => string) => S | Done<S>;
  /** Puts another document in the place of this one. */
  readonly replaces?: true;
  /** There is a better way to say it now: it is only here for the histories that have it, and not in the manual. */
  readonly old?: true;
}
export interface Done<S> {
  readonly state: S;
  /** What the call gives back to a script. */
  readonly value: Json;
  /**
   * What goes into the history in place of what was said, where something had to be worked out: run
   * again it gives the same, even if by then it would be worked out in another way.
   */
  readonly args?: readonly Json[];
}
/** Tells something about a document and leaves it alone. */
export interface Query<S> extends Word {
  answer: (state: S, args: readonly Json[]) => Json;
}

export interface Language<S> {
  readonly verbs: Readonly<Record<string, Verb<S>>>;
  readonly queries: Readonly<Record<string, Query<S>>>;
  /** What comes of every change by itself, such as something that gives way to what was put in its place. */
  readonly after?: (before: S, now: S, id: () => string) => S;
}

export class DoneWith<S> implements Done<S> {
  constructor(
    readonly state: S,
    readonly value: Json,
    readonly args?: readonly Json[],
  ) {}
}

/** Gives names to what commands make, the same ones every time they are run at their place. */
export interface NewIds {
  next: (document: unknown) => string;
  /** Another document came: it may have some of these. */
  startOver: () => void;
}

/** Names under one of their own, `n5-1-1`, `n5-1-2`: what was made by all the commands under it gets the same ones wherever they run. */
export class IdsUnder implements NewIds {
  private last = 0;
  constructor(private readonly id: string) {}
  next(): string {
    return `${this.id}-${++this.last}`;
  }
  startOver(): void {
    this.last = 0;
  }
}

/** Ids for what one step of a history makes: `n<step>-1`, `n<step>-2`, past those that are in the document already. */
export class Ids implements NewIds {
  private last: number | null = null;
  constructor(private readonly step: number) {}
  next(document: unknown): string {
    if (this.last === null) {
      const used = JSON.stringify(document).matchAll(new RegExp(`"n${this.step}-(\\d+)`, 'g'));
      this.last = [...used].reduce((most, m) => Math.max(most, Number(m[1])), 0);
    }
    return `n${this.step}-${++this.last}`;
  }
  startOver(): void {
    this.last = null;
  }
}

/** Runs one command on a document; `command` is how it goes into the history. */
export function perform<S>(language: Language<S>, state: S, c: Command, ids: NewIds): Done<S> & { readonly command: Command } {
  if (!Object.hasOwn(language.verbs, c.do)) throw new ScriptError(`there is no command "${c.do}"`);
  const verb = language.verbs[c.do]!;
  const id = () => ids.next(state);
  const r = verb.run(state, c.args, id);
  if (verb.replaces) ids.startOver();
  const { state: now, value, args } = r instanceof DoneWith ? (r as DoneWith<S>) : new DoneWith(r as S, null);
  // another document is as it was left
  const next = language.after && !verb.replaces && now !== state ? language.after(state, now, id) : now;
  return { state: next, value, command: args ? { do: c.do, args } : c };
}

const SYNTAX = `A script is a small part of JavaScript: calls, const and let, + - * / %, comparisons, && || !, if, for (const x of list),
arrow functions, and map, filter, find, some, every, reduce, slice, sort, includes, concat, push, join, length on lists,
Math.*. There is nothing else: no page, no network, no import. Each call below that does something is one entry of the history;
a script that fails changes nothing.`;

/** Everything there is to know to write scripts, as one text: for a person to read, or an assistant to be told. */
export function manual<S>(language: Language<S>, about: string): string {
  const list = (words: Readonly<Record<string, Word>>) =>
    Object.entries(words).map(([name, w]) => `${name}(${w.takes}): ${w.says}\n  ${w.example}`).join('\n'); // prettier-ignore
  const verbs = Object.fromEntries(Object.entries(language.verbs).filter(([, v]) => !v.old));
  return [about, SYNTAX, 'THIS CHANGES THE PROJECT', list(verbs), 'THIS TELLS ABOUT IT', list(language.queries)].join('\n\n');
}

/** Commands as a script, one to a line. */
export const writeScript = (commands: readonly Command[]): string => commands.map(writeCommand).join('\n');
