import { circle } from '@buildkit/geometry';
import { describe, expect, it } from 'vitest';
import type { Member } from '../model/model';
import { memberLength } from '../model/geometry';
import type { Generated } from './builder';
import type { Obstacle } from './obstacles';
import { fieldsOf, rectOf, fieldsAround, SIDES } from './region';
import { block, deck, find, inTheWay, loose, overlaps, rect, thing } from './terrace.fixture';
import { boardsIn, turned, type TerraceSpec } from './terrace';
import type { StickMaterial } from '../materials/materials';

/*
 * One generator for any outline with anything in it: whatever stands there is an outline over some
 * heights. Nothing it makes may share room, end in the air, or be where something else stands.
 */

const rail = { height: 900, opening: 100, from: 500, post: 'ru-100x100', bar: 'ru-50x50', cap: 'ru-40x150' };
const steps = { rise: 180, going: 280, width: 900, stringer: 'ru-50x250', tread: 'ru-50x150' };
const sticks = (g: Generated, role: Member['role']) => g.items.filter((i): i is Member => i.kind === 'member' && i.role === role);
const wrong = (g: Generated, obstacles: readonly Obstacle[] = []) => ({
  overlap: overlaps(g.items),
  loose: loose(g.items),
  through: inTheWay(g, obstacles),
});
const NOTHING = { overlap: [], loose: [], through: [] };
const roundPost = thing('round', circle(90, [2500, 1400], 16));
const oblique = thing('oblique', [[2000, 1500], [2150, 1400], [2250, 1550], [2100, 1650]]); // prettier-ignore

const THERE: Readonly<Record<string, readonly Obstacle[]>> = {
  nothing: [],
  'a post between two joists': [block('p', 1000, 1000, 100)],
  'a round post': [roundPost],
  'an oblique post': [oblique],
  'something at the edge': [block('e', 3000, -50, 200)],
  'something wider than the space between joists': [block('b', 2000, 900, 1000, 800)],
  'several at once': [block('p', 1000, 1000, 100), roundPost, block('e', 4000, 2900, 200), block('q', 4900, 1200, 600)],
  'a wall that splits it': [block('s', 2800, -100, 300, 3300)],
  'something low, under the joists': [block('l', 2000, 250, 300, 300, -600, -200)],
  'something in the ground where a pile would go': [block('k', 1500, 200, 400, 400, -3000, -590)],
};

describe('a deck round whatever stands there', () => {
  for (const frame of ['stacked', 'level'] as const)
    it.each(Object.entries(THERE))(`joists ${frame === 'level' ? 'between' : 'on'} the beams: %s`, (_, obstacles) => {
      for (const trimmers of [1, 2])
        expect(wrong(deck({ obstacles, frame, trimmers, rail, steps }), obstacles), `trimmers ${trimmers}`).toEqual(NOTHING);
    });

  it('only notches the boards at a post between two joists, and frames an opening for what is wider', () => {
    const post = deck({ obstacles: THERE['a post between two joists']! });
    expect(new Set(sticks(post, 'joist').map((m) => Math.round(memberLength(m)))).size).toBe(1);
    expect(sticks(post, 'decking').some((b) => b.notches?.length)).toBe(true);

    const large = deck({ obstacles: THERE['something wider than the space between joists']! });
    const headers = sticks(large, 'joist').filter((m) => Math.abs(m.start.y - m.end.y) < 1 && memberLength(m) < 2500);
    expect(headers).toHaveLength(2);
    // the headers are held by whole joists, and those that are cut end at them
    const cut = sticks(large, 'joist').filter((m) => Math.abs(m.start.x - m.end.x) < 1 && memberLength(m) < 2500);
    expect(cut.length).toBeGreaterThanOrEqual(4);
    const twice = deck({ obstacles: THERE['something wider than the space between joists']!, trimmers: 2 });
    expect(sticks(twice, 'joist').length).toBeGreaterThan(sticks(large, 'joist').length);
  });

  it('is two decks where a wall goes right through', () => {
    const { items } = deck({ obstacles: THERE['a wall that splits it']! });
    for (const m of items.filter((i): i is Member => i.kind === 'member' && i.role !== 'pile'))
      expect(Math.max(m.start.x, m.end.x) <= 2800 || Math.min(m.start.x, m.end.x) >= 3100, m.role).toBe(true);
  });

  it('is what it would be with nothing there when that is over or beside it', () => {
    const own = (g: Generated) => JSON.stringify(g.items);
    expect(own(deck({ obstacles: [block('x', 7000, 1000, 500), block('y', 1000, 1000, 500, 500, 2200, 4000)] }))).toBe(own(deck()));
  });

  it('says what is in the way when it cannot be held up', () => {
    const all = () => deck({ fields: rect(1500, 1200), obstacles: [block('rock', 20, 20, 1460, 1160)] });
    expect(all).toThrow(/terraceBlocked|terraceLoose/);
    try {
      all();
    } catch (e) {
      expect((e as { about?: string }).about).toBe('rock');
    }
  });

  it('keeps room that has to be free, with nothing standing there', () => {
    const door: Obstacle = { ...block('door', 5000, 500, 1500, 1000, -100, 2000), isRoom: true };
    const g = deck({ obstacles: [door] });
    expect(wrong(g, [door])).toEqual(NOTHING);
    // a deck that is mostly such room is none
    expect(() => deck({ obstacles: [{ ...block('door', 0, 0, 5000, 3000, -100, 2000), isRoom: true }] })).toThrow(/terraceRoom/);
  });

  it('chance: whatever stands wherever, a deck is right or says that it cannot be', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let made = 0;
    for (let n = 0; n < 120; n++) {
      const [l, w] = [2000 + rnd() * 8000, 1200 + rnd() * 4000];
      const obstacles = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, k) => {
        const [x, y, r] = [rnd() * l, rnd() * w, 40 + rnd() ** 3 * 900];
        return rnd() < 0.5 ? block(`o${k}`, x, y, r * 2, 80 + rnd() * 900) : thing(`o${k}`, circle(r, [x, y], 3 + Math.floor(rnd() * 8)));
      });
      const frame: TerraceSpec['frame'] = rnd() < 0.5 ? 'level' : 'stacked';
      let g: Generated;
      try {
        g = deck({ fields: rect(l, w), obstacles, frame, trimmers: 1 + (n % 2), rail, steps });
      } catch (e) {
        expect(String(e)).toMatch(/terraceBlocked|terraceLoose/);
        continue;
      }
      made++;
      expect(wrong(g, obstacles), `${n}`).toEqual(NOTHING);
    }
    expect(made).toBeGreaterThan(80);
  }, 60_000);
});

describe('a deck of any outline', () => {
  const board = find('ru-deck-larch-30x140') as StickMaterial;
  const WIDE = boardsIn(2000, board).width;
  const SIZES = [[6058, 2438], [9000, 7000]] as const; // prettier-ignore
  const EVERY = Array.from({ length: 15 }, (_, k) => SIDES.filter((_s, i) => (k + 1) & (1 << i)));
  it.each(EVERY.map((sides) => [sides.join(', '), sides] as const))(
    'round something, on its %s',
    (_, sides) => {
      for (const [l, w] of SIZES) {
        const inner = [block('thing', 0, 0, l, w)];
        const fields = fieldsAround(rectOf(inner[0]!.ring), sides, { wide: WIDE, gap: 25, joint: 5 });
        expect(wrong(deck({ fields, obstacles: inner, rail, steps }), inner)).toEqual(NOTHING);
        // joists between the beams, with the boards the other way: piles have no room right at a wall
        const other = turned(fields, board);
        if (other)
          expect(wrong(deck({ fields: other, wide: WIDE, frame: 'level', obstacles: inner, rail, steps }), inner)).toEqual(NOTHING);
      }
    },
    60_000,
  );

  it('an L and a U', () => {
    const L = [[0, 0], [6000, 0], [6000, 2500], [2500, 2500], [2500, 6000], [0, 6000]] as const; // prettier-ignore
    const U = [[0, 0], [8000, 0], [8000, 5000], [6000, 5000], [6000, 2000], [2000, 2000], [2000, 5000], [0, 5000]] as const; // prettier-ignore
    for (const ring of [L, U]) expect(wrong(deck({ fields: fieldsOf(ring, 5), rail, steps }))).toEqual(NOTHING);
  });

  it('with its boards the other way', () => {
    const fields = turned(
      fieldsAround({ x0: 0, y0: 0, x1: 6058, y1: 2438 }, ['front', 'right'], { wide: WIDE, gap: 25, joint: 5 }),
      board,
    )!;
    expect(fields.map((f) => f.along)).toEqual(['y', 'x']);
  });

  it('has whole boards with gaps that their material allows', () => {
    // 3000 = 20 boards of 140 and 19 gaps of 10.5: one more board leaves 3 mm, under the least
    const { count, gap, width } = boardsIn(3000, board);
    expect([count, gap]).toEqual([20, 10]);
    expect(width).toBe(20 * 140 + 19 * 10);
    expect(sticks(deck(), 'decking')).toHaveLength(2 * count); // two boards, end to end, along 6 m
  });
});

describe('its railing and its stairs', () => {
  it('are there where somebody could fall far enough', () => {
    expect(sticks(deck({ rail }), 'rail').length).toBeGreaterThan(20);
    expect(sticks(deck({ rail: { ...rail, from: 700 } }), 'rail')).toHaveLength(0);
    // the ground falls to one side: only there
    const slope = (x: number) => -450 - x / 60;
    const posts = sticks(deck({ rail, ground: slope }), 'rail');
    expect(posts.length).toBeGreaterThan(0);
    expect(Math.min(...posts.map((p) => Math.min(p.start.x, p.end.x)))).toBeGreaterThan(-200);
  });

  it('nothing wider than the code says goes through the railing', () => {
    const bars = sticks(deck({ rail }), 'rail').filter((m) => Math.abs(m.start.z - m.end.z) > 100 && Math.abs(m.start.y + m.end.y) < 200);
    const wide = (m: Member) => (find(m.material) as StickMaterial).width;
    const at = bars.map((m) => ({ x: m.start.x, w: wide(m) })).sort((a, b) => a.x - b.x);
    for (const [i, b] of at.slice(1).entries()) expect(b.x - b.w / 2 - (at[i]!.x + at[i]!.w / 2)).toBeLessThanOrEqual(101);
  });

  it('steps are all of one height and end on the ground', () => {
    const g = deck({ steps });
    const treads = sticks(g, 'step').filter((m) => m.material === steps.tread);
    const tops = [...new Set(treads.map((m) => Math.round(m.start.z + 25)))].sort((a, b) => a - b);
    const rises = [0, ...tops, 600].map((z, i, all) => (i ? z - all[i - 1]! : 0)).slice(1);
    for (const r of rises) expect(Math.abs(r - rises[0]!)).toBeLessThanOrEqual(1);
    expect(rises[0]).toBeLessThanOrEqual(steps.rise);
  });
});

describe('what cannot be', () => {
  it.each([
    ['too low for its frame', { ground: () => -150 }, 'terraceLow'],
    ['too small', { fields: rect(400, 3000) }, 'terraceSmall'],
    ['joists too far apart for its boards', { decking: 'ru-deck-wpc-27x139', joistSpacing: 600 }, 'deckReach'],
    ['a pile that is none', { piles: { material: 'ru-50x150', length: 2000, cap: null } }, 'needsPile'],
  ] as const)('%s', (_, patch, code) => {
    expect(() => deck(patch as Partial<TerraceSpec>)).toThrow(code);
  });
});
