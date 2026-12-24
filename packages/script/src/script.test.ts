import { describe, expect, it } from 'vitest';
import {
  command,
  DoneWith,
  manual,
  plain,
  ScriptError,
  Timeline,
  writeCommand,
  writeScript,
  type Json,
  type Language,
  type ReadCommand,
} from './index';
import { runScript } from './run';

/** A document that is a list of numbers under ids. */
interface Doc {
  readonly items: readonly { readonly id: string; readonly n: number }[];
}
const EMPTY: Doc = { items: [] };
const language: Language<Doc> = {
  verbs: {
    add: {
      says: 'adds a number',
      takes: 'n',
      example: 'add(3)',
      run: (d, [n], id) => {
        if (typeof n !== 'number') throw new ScriptError('add wants a number');
        const item = { id: id(), n };
        return new DoneWith({ items: [...d.items, item] }, item.id);
      },
    },
    set: {
      says: 'changes a number',
      takes: 'id, n',
      example: 'set("n1-1", 4)',
      run: (d, [id, n]) => ({ items: d.items.map((i) => (i.id === id ? { ...i, n: n as number } : i)) }),
    },
    load: { says: 'another list', takes: 'list', example: 'load([])', replaces: true, run: (_, [d]) => d as unknown as Doc },
    nothing: { says: 'does nothing', takes: '', example: 'nothing()', run: (d) => d },
  },
  queries: { all: { says: 'all numbers', takes: '', example: 'all()', answer: (d) => d.items.map((i) => i.n) } },
};
const run = (source: string, doc = EMPTY) => runScript(source, doc, language, { step: 1 });
const numbers = (d: Doc) => d.items.map((i) => i.n);

describe('a script', () => {
  it('does what plain JavaScript would', () => {
    expect(numbers(run('add(1); add(2 * 3)').state)).toEqual([1, 6]);
    expect(numbers(run('for (const x of [1, 2, 3]) { if (x % 2 === 1) add(x) }').state)).toEqual([1, 3]);
    expect(numbers(run('let s = 0\nfor (let i = 0; i < 4; i++) s += i\nadd(s)').state)).toEqual([6]);
    expect(run('[1, 2, 3].map((x) => x * 2).filter((x) => x > 2)').value).toEqual([4, 6]);
    expect(run('const { a, b: [c] } = { a: 1, b: [2] }; `${a} and ${c}`').value).toBe('1 and 2');
    expect(run('function twice(x) { return 2 * x }\ntwice(twice(2))').value).toBe(8);
    expect(run('Math.max(...[1, 5, 2]) + Math.PI > 8 ? "big" : "small"').value).toBe('big');
    expect(run('const o = { x: 1, ...{ y: 2 } }; o.z ?? o.x + o["y"]').value).toBe(3);
  });

  it('sees what it has just done, and says what that was', () => {
    const r = run('add(1)\nconst id = add(2)\nset(id, all().length * 10)');
    expect(numbers(r.state)).toEqual([1, 20]);
    expect(writeScript(r.commands)).toBe('add(1)\nadd(2)\nset("n1-2", 20)');
    // sorting an answer leaves the document alone
    expect(numbers(run('add(2); add(1); all().sort()').state)).toEqual([2, 1]);
  });

  it('fails with the line, and changes nothing', () => {
    const at = (source: string) => {
      try {
        run(source);
      } catch (e) {
        return [(e as ScriptError).line, (e as ScriptError).message];
      }
      return null;
    };
    expect(at('add(1)\nadd("x")')).toEqual([2, 'add wants a number']);
    expect(at('add(1)\n\nwhat(1)')).toEqual([3, '"what" is not known']);
    expect(at('add(1')?.[0]).toBe(1);
    expect(at('add(1 / 0)')?.[1]).toMatch(/number/);
    expect(at('const a = 1\na = 2')?.[1]).toMatch(/const/);
    expect(at('"a" * 2')?.[1]).toMatch(/not a number/);
    expect(EMPTY.items).toEqual([]);
  });

  it('has no way out of its box, and an end', () => {
    for (const bad of [
      'window',
      'globalThis',
      'fetch("x")',
      'eval("1")',
      'add.constructor("return 1")()',
      '[].constructor',
      '"a".constructor',
      '({}).__proto__.x',
      '[].map.call',
      'all.toString()',
      'this',
      'new Date()',
      'import("x")',
      'import x from "x"',
      '/a/',
      'class A {}',
      'while (true) {}',
      'try { add(1) } catch {}',
    ])
      expect(() => run(bad), bad).toThrow(ScriptError);
    expect(() => run('for (;;) 1')).toThrow(/too long/);
    expect(() => run('const f = () => f(); f()')).toThrow(ScriptError);
    expect(() => run('let s = "aaaaaaaa"; for (;;) s = s + s')).toThrow(/too long/);
    expect(() => run('const a = []; for (;;) a.push(1, 2, 3)')).toThrow(/too long/);
    expect(() => run('const a = [1]; const b = a.map(() => 1); for (;;) b.push(...b)')).toThrow(ScriptError);
    // only what is in an object itself can be seen
    expect(run('({}).constructor').value).toBeNull();
    expect(run('({ "__proto__": 1 }).constructor').value).toBeNull();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe('a log', () => {
  const t = new Timeline(language, 5);
  const add = (n: number) => command('add', n);

  it('undoes and redoes by going to places of itself', () => {
    let log = t.begin(EMPTY);
    for (const n of [1, 2, 3]) ({ log } = t.do(log, [add(n)]));
    expect(numbers(t.at(log))).toEqual([1, 2, 3]);
    const back = t.go(log, 1);
    expect(numbers(t.at(back))).toEqual([1]);
    expect(numbers(t.at(t.go(back, 3)))).toEqual([1, 2, 3]);
    // doing something else drops what was undone
    const other = t.do(back, [add(9)]).log;
    expect(numbers(t.at(other))).toEqual([1, 9]);
    expect(other.steps).toHaveLength(2);
    expect(t.go(other, 99).at).toBe(2);
    expect(t.do(other, [command('nothing')]).log).toBe(other);
  });

  it('comes out the same when it is run again from the start, and after it was stored', () => {
    let log = t.begin(EMPTY);
    for (const n of [1, 2, 3]) ({ log } = t.do(log, [add(n), add(n * 10)]));
    log = t.go(log, 2);
    const stored = JSON.parse(JSON.stringify(log)) as unknown;
    const fresh = new Timeline(language, 5);
    const restored = fresh.restore(stored, t.at(log), (b) => b as Doc);
    expect(restored.steps).toHaveLength(3);
    expect(fresh.at(fresh.go(restored, 3))).toEqual(t.at(t.go(log, 3)));
    // another document than the log leads to counts, and begins anew
    expect(fresh.restore(stored, EMPTY, (b) => b as Doc).steps).toEqual([]);
    expect(fresh.restore({ steps: 'x' }, EMPTY, (b) => b as Doc)).toMatchObject({ base: EMPTY, steps: [], at: 0 });
  });

  it('keeps what was worked out, not that it had to be', () => {
    let best = 7;
    const says = { says: '', takes: '', example: '' };
    const guess = {
      ...language,
      verbs: {
        ...language.verbs,
        best: {
          ...says,
          run: (d: Doc, [n]: readonly Json[], id: () => string) => {
            const found = (n as number | undefined) ?? best;
            return new DoneWith({ items: [...d.items, { id: id(), n: found }] }, found, [found]);
          },
        },
      },
    };
    const clever = new Timeline(guess);
    const { log } = clever.do(clever.begin(EMPTY), [command('best')]);
    expect(log.steps[0]!.commands).toEqual([command('best', 7)]);
    expect(runScript('best()', EMPTY, guess, { step: 1 }).commands).toEqual([command('best', 7)]);
    best = 8;
    expect(numbers(new Timeline(guess).at(JSON.parse(JSON.stringify(log)) as typeof log))).toEqual([7]);
  });

  it('forgets the oldest steps, and never gives an id twice', () => {
    let log = t.begin(EMPTY);
    for (let n = 0; n < 12; n++) ({ log } = t.do(log, [add(n)]));
    expect(log.steps).toHaveLength(5);
    expect(numbers(t.at(log))).toHaveLength(12);
    expect(numbers(t.at(t.go(log, 0)))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const again = t.do(t.begin(t.at(log)), [add(1)]);
    expect(new Set(again.state.items.map((i) => i.id)).size).toBe(13);
  });

  it('gives no id that came with another document', () => {
    let { log } = t.do(t.begin(EMPTY), [add(1)]);
    const came = { items: ['n1-1', 'n2-1', 'n3-1', 'n3-2'].map((id, n) => ({ id, n })) };
    ({ log } = t.do(log, [command('load', came), add(1)]));
    ({ log } = t.do(log, [add(2), add(3)]));
    const ids = (d: Doc) => d.items.map((i) => i.id);
    expect(ids(t.at(log))).toEqual(['n1-1', 'n2-1', 'n3-1', 'n3-2', 'n2-2', 'n3-3', 'n3-4']);
    const stored = JSON.parse(JSON.stringify(log)) as unknown;
    expect(new Timeline(language, 5).restore(stored, t.at(log), (b) => b as Doc).steps).toHaveLength(3);
    // a script gives the same ones
    const ran = runScript(`load(${JSON.stringify(came)}); add(1)`, EMPTY, language, { step: 3 });
    expect(ids(ran.state).at(-1)).toBe('n3-3');
  });

  it('goes on from what an older version stored, in its words and with its rounding', () => {
    // that version told numbers in dozens, and kept 11.9 where today it is 12
    const old = { base: EMPTY, first: 1, steps: [1, 2, 3].map((n) => ({ commands: [command('add', n)] })), at: 2 };
    const inOnes: ReadCommand<Doc> = (c, before) => ({ ...c, args: c.args.map((n) => (n as number) * 12 + before.items.length) });
    const state: Doc = { items: [{ id: 'n1-1', n: 11.9 }, { id: 'n2-1', n: 25 }] }; // prettier-ignore
    const read = (raw: unknown) => raw as Doc;
    const log = t.restore(old, state, read, inOnes);
    // where it is, it is what was stored, to the last digit; redone, it is what the commands say
    expect(t.at(log)).toEqual(state);
    expect([0, 1, 3].map((i) => numbers(t.at(t.go(log, i))))).toEqual([[], [12], [12, 25, 38]]);
    // stored again, its commands are told in ones
    const next = new Timeline(language).restore(JSON.parse(JSON.stringify(log)), state, read);
    expect(next.steps.map((s) => s.commands[0]!.args)).toEqual([[12], [25], [38]]);
    // more than a hair is another document: its history begins anew
    expect(t.restore(old, { items: [{ id: 'n1-1', n: 11 }, state.items[1]!] }, read, inOnes).steps).toEqual([]);
  });

  it('lets the language set things right after every command, also when it runs again', () => {
    // no number above 10, whoever put it there; a list that is loaded stays as it is
    const after = (_: Doc, now: Doc): Doc => ({ items: now.items.map((i) => ({ ...i, n: Math.min(i.n, 10) })) });
    const strict = new Timeline<Doc>({ ...language, after }, 5);
    const { log } = strict.do(strict.begin(EMPTY), [add(12), add(3)]);
    expect(numbers(strict.at(log))).toEqual([10, 3]);
    const stored = JSON.parse(JSON.stringify(log)) as unknown;
    expect(numbers(strict.at(strict.restore(stored, strict.at(log), (b) => b as Doc)))).toEqual([10, 3]);
    const loaded = strict.do(log, [command('load', { items: [{ id: 'a', n: 99 }] })]);
    expect(numbers(strict.at(loaded.log))).toEqual([99]);
  });

  it('takes dragging and typing as one step', () => {
    let log = t.do(t.begin(EMPTY), [add(1)]).log;
    for (const n of [2, 3, 4]) ({ log } = t.do(log, [command('set', 'n1-1', n)], { join: true }));
    expect(log.steps).toHaveLength(2);
    expect(log.steps[1]!.commands).toHaveLength(1);
    expect(numbers(t.at(log))).toEqual([4]);
    expect(numbers(t.at(t.go(log, 1)))).toEqual([1]);
    // about another thing: a step of its own
    expect(t.do(log, [command('set', 'n1-2', 5), command('add', 1)], { join: true }).log.steps).toHaveLength(3);
  });
});

describe('writing', () => {
  it('gives lines that run again', () => {
    const c = command('add', { a: [1, -0, 0.1 + 0.2], 'b c': 'x"y', d: undefined, e: null, f: {} });
    expect(writeCommand(c)).toBe('add({ a: [1, 0, 0.3], "b c": "x\\"y", e: null, f: {} })');
    expect(() => plain(new Map())).toThrow(ScriptError);
    expect(() => plain([Infinity])).toThrow(ScriptError);
  });
  it('has a manual with every word', () => {
    const text = manual(language, 'Numbers.');
    for (const w of ['add(n): adds a number', 'set("n1-1", 4)', 'all(): all numbers']) expect(text).toContain(w);
  });
});
