export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json | undefined };

/** One action: a verb, and plain values. */
export interface Command {
  readonly do: string;
  readonly args: readonly Json[];
}
export const command = (verb: string, ...args: readonly unknown[]): Command => ({ do: verb, args: args.map(plain) });

/** What can be written as JSON: `undefined` in objects is left out, everything else that is not plain is an error. */
export function plain(v: unknown): Json {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') {
    if (Number.isFinite(v)) return Object.is(v, -0) ? 0 : v;
    throw new ScriptError('a number came out as nothing: check the sum');
  }
  if (Array.isArray(v)) return v.map(plain);
  if (v !== undefined && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v) as object | null))
    return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (x === undefined ? [] : [[k, plain(x)] as const])));
  throw new ScriptError('only numbers, texts, lists and { name: value } can be given to a command');
}

/** Something a script asked for that cannot be done, in words for whoever wrote it. */
export class ScriptError extends Error {
  /** In the script, from 1. */
  readonly line?: number;
  constructor(message: string, line?: number, cause?: unknown) {
    super(message, { cause });
    this.name = 'ScriptError';
    if (line !== undefined) this.line = line;
  }
}

const NAME = /^[A-Za-z_$][\w$]*$/;
const number = (n: number) => String(Math.round(n * 1e6) / 1e6);
/** A value the way it is written in a script. */
export function write(v: Json): string {
  if (typeof v === 'number') return number(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return `[${v.map(write).join(', ')}]`;
  const pairs = Object.entries(v as Record<string, Json | undefined>).flatMap(([k, x]) =>
    x === undefined ? [] : [`${NAME.test(k) ? k : JSON.stringify(k)}: ${write(x)}`],
  );
  return pairs.length ? `{ ${pairs.join(', ')} }` : '{}';
}
/** The command as a line of a script; running it does the same again. */
export const writeCommand = (c: Command): string => `${c.do}(${c.args.map(write).join(', ')})`;
