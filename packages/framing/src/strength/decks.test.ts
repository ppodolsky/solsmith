import { describe, expect, it } from 'vitest';
import { deck } from '../generate/terrace.fixture';
import type { TerraceSpec } from '../generate/terrace';
import type { Item } from '../model/model';
import { check, codes, judgeAll, need, part } from './fixture';

const rail = { height: 900, opening: 100, from: 500, post: 'ru-100x100', bar: 'ru-50x50', cap: 'ru-40x150' };
const steps = { rise: 180, going: 280, width: 900, stringer: 'ru-50x250', tread: 'ru-50x150' };
const at = { soil: 'gravel', snow: 1.8 } as const;
/** 6 × 3 m on two lines of beams, joists of 50 × 150 on them. */
const judged = (patch: Partial<TerraceSpec> = {}, edit = (i: Item): Item[] => [i]) => {
  const { items } = deck({ rail, steps, ...patch });
  const all = judgeAll('ru', items.flatMap(edit), at);
  const { r, v } = all.find((x) => x.r.surface.use === 'terrace')!;
  return { all, r, v, items };
};
/** SP 64: bending of pine of grade 2, that lies in the rain: 19.5 × 0.66 × 0.9 MPa. */
const STRONG = 11.583;

describe('a terrace is judged from its boards to the soil', () => {
  const { all, r, v, items } = judged();
  const beamsApart = (() => {
    const y = [...new Set(items.flatMap((i) => (i.kind === 'member' && i.role === 'pile' ? [i.start.y] : [])))].sort((a, b) => a - b);
    return y.at(-1)! - y[0]!;
  })();

  it('is one floor, with all of its parts and no doubts', () => {
    expect(all).toHaveLength(1);
    expect(v!.parts.map((p) => p.kind).sort()).toEqual(['beam', 'board', 'joist', 'pile', 'rail', 'step']);
    expect(codes(v)).toEqual([]);
    expect(v!.state).toBe('go');
  });

  it('a joist bears a strip of the deck: by hand', () => {
    const w = r.surface.weight.wood;
    // snow of 1.8 kPa weighs more than people: 1.1 of the wood and 1.4 of the snow
    const line = ((1.1 * w + 1.4 * 1.8) * r.bearers[1]!.width) / 1000; // N/mm
    const span = beamsApart;
    const out = (2990 - 100 - beamsApart) / 2; // its ends beyond the beams ease it
    const M = (line * span ** 2) / 8 - (line * out ** 2) / 2;
    expect(check(v, 'joist', 'bending').value).toBeCloseTo(M / ((50 * 150 ** 2) / 6), 1);
    expect(check(v, 'joist', 'bending').allowed).toBeCloseTo(STRONG, 3);
  });

  it('a foot on one board: 1 kN of SP 20, 8.3.4, on boards over more than one span', () => {
    // 1.3 × 1000 N × 0.2 × 368.75 mm / (140 × 30² / 6)
    const c = check(v, 'board', 'bending');
    expect(c.value).toBeCloseTo((1.3 * 1000 * 0.2 * 368.75) / ((140 * 30 ** 2) / 6), 2);
    expect(check(v, 'board', 'reach')).toMatchObject({ value: 368.75, allowed: 400 });
    // and on a tread that has nothing beside it: a quarter instead of a fifth
    const tread = part(v, 'step');
    expect(tread.checks[0]!.value).toBeCloseTo((1.3 * 1000 * tread.span) / 4 / ((150 * 50 ** 2) / 6), 2);
  });

  it('a push along the railing bends its posts over their upper bolts', () => {
    const p = part(v, 'rail');
    // 0.5 kN/m of SP 20, 8.2.6, over the 1.48 m between posts; 860 of railing, 30 of board and 40 mm to the bolt
    const force = 1.3 * 0.5 * 1.477;
    expect(p.span).toBe(930);
    expect(p.checks[0]!.value).toBeCloseTo((force * 1000 * 930) / (100 ** 3 / 6), 1);
    // two bolts 95 mm apart hold it there: the upper one pulls (930 + 95) / 95 of the push
    expect(need(v, 'railing')!.down).toBeCloseTo((force * (930 + 95)) / 95, 1);
  });
});

describe('a terrace that is too weak', () => {
  it('has joists too far apart for its boards, when somebody takes some out', () => {
    const { v } = judged({}, (i) => (i.kind === 'member' && i.role === 'joist' && Math.round(i.start.x) % 2 === 1 ? [] : [i]));
    expect(check(v, 'board', 'reach').use).toBeGreaterThan(1);
    expect(part(v, 'board').closer).toBeLessThanOrEqual(400);
  });

  it('stands on piles that the frost pulls out where they end in frozen soil', () => {
    const { items } = deck({ piles: { material: 'ru-pile-screw-108x4', length: 1500, cap: 250 } });
    const { v } = judgeAll('ru', items, { ...at, soil: 'firm', frost: 1.4 }).find((x) => x.r.surface.use === 'terrace')!;
    expect(part(v, 'pile').use).toBeGreaterThan(1);
  });
});
