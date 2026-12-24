import type { Command, Json } from './command';
import { Ids, perform, type Language } from './language';

/** What was done at once: undone at once too. */
export interface Step {
  readonly commands: readonly Command[];
}
/** A document as what has been done to it. */
export interface Log<S> {
  /** Before the first step kept. */
  readonly base: S;
  /** Number of the first step kept: ids of what the steps make are built from it. */
  readonly first: number;
  readonly steps: readonly Step[];
  /** How many of them are in force; the rest can be redone. */
  readonly at: number;
}

export interface Doing {
  /**
   * Takes the place of the last step if that said the same with other values, so that dragging or
   * typing is one step.
   */
  readonly join?: boolean;
}

/** What a command is about, whatever the values: its verb, the things it names, and which fields it fills. */
function topic({ do: verb, args }: Command): string {
  const shape = (v: Json | undefined): Json => {
    if (v === null || typeof v !== 'object') return 0;
    if (Array.isArray(v)) return v.length;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)]));
  };
  const [what, ...rest] = args;
  const names = typeof what === 'string' || Array.isArray(what);
  return JSON.stringify([verb, names && rest.length ? what : shape(what), ...rest.map(shape)]);
}
const sameTopic = (a: readonly Command[], b: readonly Command[]) => a.length === b.length && a.every((c, i) => topic(c) === topic(b[i]!));

/** Numbers of two documents may be so far apart: half a millimetre in a building. */
const HAIR = 0.5;
/** Same as JSON, but for the order of fields and a hair in the numbers. */
function alike(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= HAIR;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a, b] as readonly Readonly<Record<string, unknown>>[];
  return [...new Set([...Object.keys(x!), ...Object.keys(y!)])].every((k) => alike(x![k], y![k]));
}

/** A command as it was stored, in the words of today; `before` is the document it was given to. */
export type ReadCommand<S> = (stored: Command, before: S) => Command;

/** Keeps and replays logs of one kind of document. */
export class Timeline<S extends object> {
  /** Documents after a step: a step stands for everything before it as well. */
  private readonly known = new WeakMap<Step, S>();
  constructor(
    readonly language: Language<S>,
    /** Steps kept; what is older becomes part of the base. */
    private readonly limit = 200,
  ) {}

  /** A log that begins with a document. */
  begin(base: S): Log<S> {
    // ids of the steps to come must not meet ids that earlier steps gave to what is in the document
    const used = [...JSON.stringify(base).matchAll(/\bn(\d+)-\d/g)].map((m) => Number(m[1]));
    return { base, first: used.reduce((a, b) => Math.max(a, b), 0) + 1, steps: [], at: 0 };
  }

  private after(state: S, step: Step, number: number): { state: S; values: Json[]; step: Step } {
    const ids = new Ids(number);
    const values: Json[] = [];
    const commands: Command[] = [];
    let now = state;
    for (const c of step.commands) {
      const r = perform(this.language, now, c, ids);
      now = r.state;
      values.push(r.value);
      commands.push(r.command);
    }
    return { state: now, values, step: commands.every((c, i) => c === step.commands[i]) ? step : { commands } };
  }

  /** The document at a place of the log. */
  at(log: Log<S>, place = log.at): S {
    let from = place;
    while (from > 0 && !this.known.has(log.steps[from - 1]!)) from--;
    let state = from ? this.known.get(log.steps[from - 1]!)! : log.base;
    for (let i = from; i < place; i++) {
      state = this.after(state, log.steps[i]!, log.first + i).state;
      this.known.set(log.steps[i]!, state);
    }
    return state;
  }

  /** Does something: the document after it, what the commands gave back, and the log with a step more. */
  do(log: Log<S>, commands: readonly Command[], { join = false }: Doing = {}): { log: Log<S>; state: S; values: readonly Json[] } {
    const last = log.at ? log.steps[log.at - 1] : undefined;
    const again = join && log.at === log.steps.length && last && sameTopic(last.commands, commands);
    const place = again ? log.at - 1 : log.at;
    const before = this.at(log, place);
    const { state, values, step } = this.after(before, { commands }, log.first + place);
    // what changed nothing is not worth a step
    if (state === before && !again) return { log, state, values };
    this.known.set(step, state);
    return { log: this.trimmed({ ...log, steps: [...log.steps.slice(0, place), step], at: place + 1 }), state, values };
  }

  private trimmed(log: Log<S>): Log<S> {
    const old = log.steps.length - this.limit;
    if (old <= 0) return log;
    return { base: this.at(log, old), first: log.first + old, steps: log.steps.slice(old), at: log.at - old };
  }

  /** Another place of the log: one back is undo, one on is redo. */
  go(log: Log<S>, place: number): Log<S> {
    return { ...log, at: Math.min(log.steps.length, Math.max(0, place)) };
  }

  /**
   * A stored log, if it still leads to the document stored with it. An older version of the app may
   * have done something in another way; then the document counts, and its history begins anew. Numbers
   * a hair off are no other document: sizes of goods get more exact from version to version.
   */
  restore(raw: unknown, state: S, readBase: (raw: unknown) => S, readCommand: ReadCommand<S> = (c) => c): Log<S> {
    try {
      const { base, first, steps, at } = raw as Log<S>;
      if (!Number.isInteger(first) || !Number.isInteger(at) || at < 0 || at > steps.length) return this.begin(state);
      let now = readBase(base);
      const log: Log<S> = {
        base: now,
        first,
        steps: steps.map((s, i) => {
          const ids = new Ids(first + i);
          const commands = s.commands.map((stored) => {
            const c = readCommand({ do: stored.do, args: [...stored.args] }, now);
            now = perform(this.language, now, c, ids).state;
            return c;
          });
          const step = { commands };
          this.known.set(step, now);
          return step;
        }),
        at,
      };
      if (!alike(this.at(log), state)) return this.begin(state);
      // the document is what was stored, to the last digit
      if (!at) return { ...log, base: state };
      this.known.set(log.steps[at - 1]!, state);
      return log;
    } catch {
      return this.begin(state);
    }
  }
}
