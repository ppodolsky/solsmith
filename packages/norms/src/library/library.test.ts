import { describe, expect, it } from 'vitest';
import { FREEZING, LOADING, SOIL, SUBSTANCES } from '@buildkit/physics';
import { DOCS, LIBRARY, PRACTICE, type Entry } from './index';

const isData = (v: unknown): boolean =>
  typeof v === 'string' ||
  (typeof v === 'number' && !Number.isNaN(v)) ||
  typeof v === 'boolean' ||
  (typeof v === 'object' && v !== null && Object.values(v).every(isData));

describe('the dictionaries', () => {
  const all = [...Object.entries(LIBRARY), ...Object.entries({ PRACTICE, FREEZING, LOADING, SOIL, SUBSTANCES })].flatMap(([doc, of]) =>
    Object.entries(of as Record<string, Entry<unknown>>).map(([key, e]) => ({ at: `${doc}.${key}`, e })),
  );

  it('hold plain numbers, each with its clause and what it is', () => {
    const bad = all.filter(({ e }) => !e.clause || !e.what || !isData(e.value));
    expect(bad.map((b) => b.at)).toEqual([]);
    expect(all.length).toBeGreaterThan(100);
  });

  it('belong to documents of the list, and none of those is said to be unread', () => {
    // EN 1997 is there for what it leaves to the user of it
    const unread = Object.keys(LIBRARY).filter((id) => DOCS[id as keyof typeof DOCS].use === 'none');
    expect(unread).toEqual(['en1997']);
  });

  it('have tables that go up, or `interpolate` would read them wrong', () => {
    const isTable = (v: unknown): v is number[][] =>
      Array.isArray(v) && v.length > 1 && v.every((r) => Array.isArray(r) && typeof r[0] === 'number' && r.length > 1);
    const tables = (v: unknown): number[][][] => (isTable(v) ? [v] : typeof v === 'object' && v ? Object.values(v).flatMap(tables) : []);
    const isUp = (t: number[][]) => t.every((r, i) => !i || r[0]! > t[i - 1]![0]!);
    // pairs of a load case are not tables, factors by the number of piles go down on purpose
    const skip = ['asce7-22.monoOpen', 'asce7-22.monoBlocked', 'asce7-22.duoOpen', 'asce7-22.duoBlocked', 'sp24.pulledFactor'];
    const bad = all.filter(({ at, e }) => !skip.includes(at) && !Object.values(tables(e.value)).every(isUp));
    expect(bad.map((b) => b.at)).toEqual([]);
  });
});
