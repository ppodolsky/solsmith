import { parse } from 'acorn';
import type * as E from 'acorn';
import { plain, ScriptError, type Command, type Json } from './command';
import { Ids, perform, type Language, type NewIds } from './language';
import { isPause, timeWorked } from './patience';

export interface Ran<S> {
  readonly state: S;
  /** What the script did, call by call, with every value worked out. */
  readonly commands: readonly Command[];
  /** Of the last line. */
  readonly value: Json;
}

export interface Around<S> {
  /** More to ask, which the document does not know: what is selected on the screen. */
  readonly queries?: Readonly<Record<string, (state: S, args: readonly Json[]) => Json>>;
  /** Number of the step this will be, for the ids of what it makes; see `Timeline`. */
  readonly step: number;
  /** Names for what it makes, when not by that number. */
  readonly ids?: NewIds;
  /** The last word on a command before it is done: what only a script can work out goes into it here. */
  readonly prepare?: (c: Command, state: S, ids: NewIds) => Command;
}

type Value = unknown;
type Fn = (...args: Value[]) => Value;
/** A script ends after so many steps and so many ms; its texts and lists stay below so many places. */
const [STEPS, TIME, SIZE] = [200_000, 10_000, 100_000];
/** What takes long by itself, a design for some loads, may take this much more, ms. */
const WORK = 120_000;
const ENDLESS = 'this takes too long: is there a loop that never ends?';

/** What a question about the document counts for: it is answered from all of it. */
const ASKED = 20;

const LISTS: readonly string[] = ['map', 'filter', 'find', 'some', 'every', 'reduce', 'slice', 'sort', 'includes', 'concat', 'push', 'join', 'forEach', 'indexOf', 'flat', 'flatMap']; // prettier-ignore
const TEXTS: readonly string[] = ['includes', 'startsWith', 'endsWith', 'toLowerCase', 'toUpperCase', 'trim', 'slice', 'split', 'replace'];
const MATHS: readonly string[] = ['abs', 'ceil', 'floor', 'round', 'min', 'max', 'sqrt', 'hypot', 'sin', 'cos', 'tan', 'atan', 'atan2', 'sign', 'trunc']; // prettier-ignore

class Scope {
  private readonly names = new Map<string, { value: Value; fixed: boolean }>();
  constructor(private readonly outer: Scope | null) {}
  declare(name: string, value: Value, fixed: boolean) {
    if (this.names.has(name)) throw new ScriptError(`"${name}" is already there`);
    this.names.set(name, { value, fixed });
  }
  find(name: string): { value: Value; fixed: boolean } | undefined {
    return this.names.get(name) ?? this.outer?.find(name);
  }
}

class Return {
  constructor(readonly value: Value) {}
}

/** Runs a script on a document. All or nothing: it throws, and the document it was given is as it was. */
export function runScript<S>(source: string, state: S, language: Language<S>, around: Around<S>): Ran<S> {
  let tree: E.Program;
  try {
    tree = parse(source, { ecmaVersion: 2022, locations: true, allowReturnOutsideFunction: false });
  } catch (e) {
    const { message, loc } = e as SyntaxError & { loc?: { line: number } };
    throw new ScriptError(message.replace(/ \(\d+:\d+\)$/, ''), loc?.line);
  }
  return new Run(state, language, around).program(tree);
}

class Run<S> {
  private left = STEPS;
  private readonly from = Date.now();
  private readonly before = timeWorked();
  private readonly commands: Command[] = [];
  private readonly calls = new Map<string, Fn>();
  private readonly math = new Map<string, Fn>(MATHS.map((k) => [k, (Math as unknown as Record<string, Fn>)[k]!]));

  constructor(
    private state: S,
    language: Language<S>,
    around: Around<S>,
  ) {
    const ids = around.ids ?? new Ids(around.step);
    for (const name of Object.keys(language.verbs))
      this.calls.set(name, (...args) => {
        const said: Command = { do: name, args: args.map(plain) };
        const c = around.prepare?.(said, this.state, ids) ?? said;
        const { state: next, value, command } = perform(language, this.state, c, ids);
        this.state = next;
        this.commands.push(command);
        return value;
      });
    for (const [name, q] of Object.entries(language.queries)) this.asks(name, (now, args) => q.answer(now, args));
    for (const [name, q] of Object.entries(around.queries ?? {})) this.asks(name, q);
  }
  /** Answers are copies: sorting a list in a script must not sort the document. */
  private asks(name: string, answer: (state: S, args: readonly Json[]) => Json): void {
    this.calls.set(name, (...args) => {
      // what is not there can be asked about as well: `ask("On", selected()[0], …)`
      const said = plain(
        answer(
          this.state,
          args.map((a) => (a === undefined ? null : plain(a))),
        ),
      );
      this.spend(ASKED);
      return said;
    });
  }

  program(tree: E.Program): Ran<S> {
    const scope = new Scope(null);
    let last: Value = null;
    for (const s of tree.body) last = this.statement(s, scope);
    let value: Json = null;
    try {
      value = last === undefined || typeof last === 'function' ? null : plain(last);
    } catch {
      /* not something to show */
    }
    return { state: this.state, commands: this.commands, value };
  }

  /** Counts work; what goes through a whole list or text in one go counts by its length. */
  private spend(steps: number, node?: E.Node): void {
    this.left -= steps;
    if (this.left < 0 || this.isLate()) throw new ScriptError(ENDLESS, node?.loc?.start.line);
  }

  private isLate(): boolean {
    const worked = Math.min(WORK, timeWorked() - this.before);
    return Date.now() - this.from - worked > TIME;
  }

  /** Runs a piece of the tree, and puts the line on what goes wrong in it. */
  private guarded<T>(node: E.Node, work: () => T): T {
    this.spend(1, node);
    try {
      return work();
    } catch (e) {
      if (isPause(e) || (e instanceof ScriptError && e.line !== undefined)) throw e;
      const message = e instanceof RangeError ? 'this calls itself too many times' : (e as Error).message;
      throw new ScriptError(message, node.loc?.start.line);
    }
  }

  private statement(s: E.Statement | E.ModuleDeclaration, scope: Scope): Value {
    return this.guarded(s, () => {
      switch (s.type) {
        case 'ExpressionStatement':
          return this.value(s.expression, scope);
        case 'VariableDeclaration':
          for (const d of s.declarations) this.bind(d.id, d.init ? this.value(d.init, scope) : undefined, scope, s.kind === 'const');
          return undefined;
        case 'BlockStatement':
          return this.block(s.body, new Scope(scope));
        case 'IfStatement':
          return this.value(s.test, scope)
            ? this.statement(s.consequent, scope)
            : s.alternate
              ? this.statement(s.alternate, scope)
              : undefined;
        case 'ForOfStatement': {
          const all = this.value(s.right, scope);
          if (!Array.isArray(all)) throw new ScriptError('"for … of" goes over a list');
          if (s.left.type !== 'VariableDeclaration') return no('this kind of loop');
          for (const x of [...(all as Value[])]) {
            const inner = new Scope(scope);
            this.bind(s.left.declarations[0]!.id, x, inner, s.left.kind === 'const');
            const r = this.statement(s.body, inner);
            if (r instanceof Return) return r;
          }
          return undefined;
        }
        case 'ForStatement': {
          const inner = new Scope(scope);
          if (s.init?.type === 'VariableDeclaration') this.statement(s.init, inner);
          else if (s.init) this.value(s.init, inner);
          while (!s.test || this.value(s.test, inner)) {
            const r = this.statement(s.body, inner);
            if (r instanceof Return) return r;
            if (s.update) this.value(s.update, inner);
          }
          return undefined;
        }
        case 'ReturnStatement':
          return new Return(s.argument ? this.value(s.argument, scope) : undefined);
        case 'FunctionDeclaration':
          scope.declare(s.id.name, this.fn(s.params, s.body, scope), true);
          return undefined;
        case 'EmptyStatement':
          return undefined;
        default:
          return no(s.type);
      }
    });
  }

  private block(body: readonly E.Statement[], scope: Scope): Value {
    let last: Value;
    for (const s of body) {
      last = this.statement(s, scope);
      if (last instanceof Return) return last;
    }
    return last;
  }

  /** Gives names to a value, also to the parts of a list or of an object. */
  private bind(to: E.Pattern, value: Value, scope: Scope, fixed: boolean): void {
    if (to.type === 'Identifier') scope.declare(to.name, value, fixed);
    else if (to.type === 'AssignmentPattern') this.bind(to.left, value === undefined ? this.value(to.right, scope) : value, scope, fixed);
    else if (to.type === 'ArrayPattern') to.elements.forEach((e, i) => e && this.bind(e, this.part(value, i), scope, fixed));
    else if (to.type === 'ObjectPattern')
      for (const p of to.properties) {
        if (p.type !== 'Property' || p.key.type !== 'Identifier') return no('this way to name things');
        this.bind(p.value, this.part(value, p.key.name), scope, fixed);
      }
    else no('this way to name things');
  }

  private fn(params: readonly E.Pattern[], body: E.Expression | E.BlockStatement, scope: Scope): Fn {
    return (...args) => {
      const inner = new Scope(scope);
      params.forEach((p, i) => this.bind(p, args[i], inner, false));
      if (body.type !== 'BlockStatement') return this.value(body, inner);
      const r = this.block(body.body, inner);
      return r instanceof Return ? r.value : undefined;
    };
  }

  /** A part of a value by its name or number; only what is in the value itself. */
  private part(of: Value, key: Value): Value {
    if (Array.isArray(of) || typeof of === 'string') {
      if (key === 'length') return of.length;
      if (typeof key === 'number') return of[key < 0 ? of.length + key : key];
      const known = typeof of === 'string' ? TEXTS : LISTS;
      if (typeof key === 'string' && known.includes(key)) {
        const own = (of as unknown as Record<string, Fn>)[key]!;
        return (...args: Value[]) => {
          this.spend(of.length / 100);
          // `push` makes the list itself longer
          const result = own.apply(of, args);
          sized(of);
          return sized(result);
        };
      }
    } else if (of !== null && typeof of === 'object') {
      return Object.hasOwn(of, String(key)) ? (of as Record<string, Value>)[String(key)] : undefined;
    }
    throw new ScriptError(of == null ? `there is nothing to take "${String(key)}" from` : `"${String(key)}" is not known here`);
  }

  private value(e: E.Expression | E.SpreadElement | E.PrivateIdentifier | E.Super | E.Pattern, scope: Scope): Value {
    return this.guarded(e, () => this.worth(e, scope));
  }

  private list(items: readonly (E.Expression | E.SpreadElement | null)[], scope: Scope): Value[] {
    return items.flatMap((x) => {
      if (!x) return [undefined];
      if (x.type !== 'SpreadElement') return [this.value(x, scope)];
      const all = this.value(x.argument, scope);
      if (!Array.isArray(all)) throw new ScriptError('"..." opens a list');
      return all as Value[];
    });
  }

  private worth(e: E.Expression | E.SpreadElement | E.PrivateIdentifier | E.Super | E.Pattern, scope: Scope): Value {
    switch (e.type) {
      case 'Literal':
        return e.value !== null && typeof e.value === 'object' ? no('this kind of text') : e.value;
      case 'TemplateLiteral':
        return sized(e.quasis.map((q, i) => (q.value.cooked ?? '') + (e.expressions[i] ? shown(this.value(e.expressions[i], scope)) : '')).join('')); // prettier-ignore
      case 'Identifier': {
        const own = scope.find(e.name);
        if (own) return own.value;
        if (e.name === 'undefined') return undefined;
        const call = this.calls.get(e.name);
        if (call) return call;
        throw new ScriptError(`"${e.name}" is not known`);
      }
      case 'ArrayExpression':
        return sized(this.list(e.elements, scope));
      case 'ObjectExpression': {
        const o: Record<string, Value> = Object.create(null) as Record<string, Value>;
        for (const p of e.properties) {
          if (p.type === 'SpreadElement') {
            Object.assign(o, this.value(p.argument, scope));
            continue;
          }
          if (p.kind !== 'init') return no('this kind of object');
          const key = p.computed ? this.value(p.key, scope) : p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? p.key.value : no('this name'); // prettier-ignore
          o[String(key)] = this.value(p.value, scope);
        }
        return o;
      }
      case 'ArrowFunctionExpression':
      case 'FunctionExpression':
        return this.fn(e.params, e.body, scope);
      case 'UnaryExpression': {
        const v = this.value(e.argument, scope);
        if (e.operator === '!') return !v;
        if (e.operator === '-') return -amount(v);
        if (e.operator === '+') return amount(v);
        return no(e.operator);
      }
      case 'BinaryExpression':
        return binary(e.operator, this.value(e.left, scope), this.value(e.right, scope));
      case 'LogicalExpression': {
        const left = this.value(e.left, scope);
        if (e.operator === '&&') return left ? this.value(e.right, scope) : left;
        if (e.operator === '||') return left ? left : this.value(e.right, scope);
        return left ?? this.value(e.right, scope);
      }
      case 'ConditionalExpression':
        return this.value(this.value(e.test, scope) ? e.consequent : e.alternate, scope);
      case 'AssignmentExpression':
      case 'UpdateExpression': {
        const to = e.type === 'UpdateExpression' ? e.argument : e.left;
        if (to.type !== 'Identifier') return no('changing a part of a value');
        const slot = scope.find(to.name);
        if (!slot) throw new ScriptError(`"${to.name}" is not known: begin with let`);
        if (slot.fixed) throw new ScriptError(`"${to.name}" is a const: begin with let`);
        const old = slot.value;
        if (e.type === 'UpdateExpression') {
          slot.value = amount(old) + (e.operator === '++' ? 1 : -1);
          return e.prefix ? slot.value : old;
        }
        const v = this.value(e.right, scope);
        slot.value = e.operator === '=' ? v : binary(e.operator.slice(0, -1), old, v);
        return slot.value;
      }
      case 'ChainExpression':
        return this.value(e.expression, scope);
      case 'MemberExpression': {
        if (e.object.type === 'Identifier' && e.object.name === 'Math' && e.property.type === 'Identifier') {
          if (e.property.name === 'PI') return Math.PI;
          return this.math.get(e.property.name) ?? no(`Math.${e.property.name}`);
        }
        const of = this.value(e.object, scope);
        if (e.optional && of == null) return undefined;
        return this.part(of, e.computed ? this.value(e.property, scope) : (e.property as E.Identifier).name);
      }
      case 'CallExpression': {
        const f = this.value(e.callee, scope);
        if (typeof f !== 'function') throw new ScriptError('this is not something to call');
        return (f as Fn)(...this.list(e.arguments, scope));
      }
      default:
        return no(e.type);
    }
  }
}

function no(what: string): never {
  throw new ScriptError(`${what} is not part of this language`);
}
function amount(v: Value): number {
  if (typeof v !== 'number') throw new ScriptError(`${shown(v)} is not a number`);
  return v;
}
/** Nothing for `undefined`, which the types of the language do not say. */
const written = (v: Value): string | undefined => JSON.stringify(v);
const shown = (v: Value): string => (typeof v === 'string' ? v : typeof v === 'function' ? 'a function' : (written(v) ?? 'nothing'));
function sized<T>(v: T): T {
  if ((typeof v === 'string' || Array.isArray(v)) && v.length > SIZE) throw new ScriptError('this gets too long');
  return v;
}
function binary(op: string, a: Value, b: Value): Value {
  if (op === '+' && (typeof a === 'string' || typeof b === 'string')) return sized(shown(a) + shown(b));
  switch (op) {
    case '===':
    case '==':
      return a === b;
    case '!==':
    case '!=':
      return a !== b;
    case '+':
      return amount(a) + amount(b);
    case '-':
      return amount(a) - amount(b);
    case '*':
      return amount(a) * amount(b);
    case '/':
      return amount(a) / amount(b);
    case '%':
      return amount(a) % amount(b);
    case '**':
      return amount(a) ** amount(b);
    case '<':
      return amount(a) < amount(b);
    case '>':
      return amount(a) > amount(b);
    case '<=':
      return amount(a) <= amount(b);
    case '>=':
      return amount(a) >= amount(b);
    default:
      return no(op);
  }
}
