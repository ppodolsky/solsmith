import { describe, expect, it } from 'vitest';
import { DoneWith, outcome, patiently, type Language, type Work } from './index';
import { runScript } from './run';

const known = new Map<number, number>();
let turns = 0;
/** Adds up in steps, and remembers what it came to. */
function* sum(n: number): Work<number> {
  const before = known.get(n);
  if (before !== undefined) return before;
  let all = 0;
  for (let i = 1; i <= n; i++) {
    all += i;
    yield;
  }
  known.set(n, all);
  return all;
}
const SLOW: Language<number> = {
  verbs: { more: { says: '', takes: '', example: '', run: (s, [n]) => new DoneWith(s + outcome(sum(n as number)), s) } },
  queries: {},
};
const finish = async (work: Work<unknown>) => {
  while (!work.next().done) {
    turns++;
    await Promise.resolve();
  }
};

describe('patience', () => {
  it('does the long work of a script in turns, and ends up with the same', async () => {
    const run = () => runScript('more(3); more(4); more(3)', 0, SLOW, { step: 1 }).state;
    expect(await patiently(run, finish)).toBe(22);
    expect(turns).toBe(5); // the first step of each was done in the script
    known.clear();
    turns = 0;
    expect(run()).toBe(22);
    expect(turns).toBe(0);
  });

  it('gives up waiting for what never remembers, and passes on what goes wrong', async () => {
    let asked = 0;
    const forgetful = () => outcome(once(++asked));
    expect(await patiently(forgetful, finish)).toBe(101);
    await expect(
      patiently(() => {
        throw new Error('no');
      }, finish),
    ).rejects.toThrow('no');
  });
});
function* once(n: number): Work<number> {
  yield;
  return n;
}
