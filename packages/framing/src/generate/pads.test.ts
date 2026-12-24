import { describe, expect, it } from 'vitest';
import type { Item, Member, Panel } from '../model/model';
import { memberLength } from '../model/geometry';
import type { Generated } from './builder';
import type { Obstacle } from './obstacles';
import { fieldsAround, overlap, rectOf, type Rect } from './region';
import { block, deck, inTheWay, loose, overlaps, rect } from './terrace.fixture';
import type { TerraceSpec } from './terrace';

/* A deck on slabs: they lie on gravel, reach its beams, and share no room with each other or with what stands there. */

const PAD = 'ru-pad-400x50';
const LOW = 330;
/** Over the ground by so much, mm. */
const onPads = (up: number, patch: Partial<TerraceSpec> = {}): Generated =>
  deck({
    piles: { material: PAD, length: 50, cap: null },
    beam: 'ru-50x150',
    ground: () => -up,
    frame: up < 340 ? 'level' : 'stacked',
    ...patch,
  });
const stacks = (g: Generated) => g.items.filter((i): i is Member => i.kind === 'member' && i.role === 'pile');
const beds = (g: Generated) => g.items.filter((i): i is Panel => i.kind === 'panel' && i.role === 'cushion');
const planOf = (i: Item): Rect => {
  if (i.kind === 'panel') return rectOf(i.points.map((p) => [p.x, p.y]));
  const { x, y } = (i as Member).start;
  return { x0: x - 200, x1: x + 200, y0: y - 200, y1: y + 200 };
};
const shared = (list: readonly Item[]) => list.flatMap((a, n) => list.slice(n + 1).filter((b) => overlap(planOf(a), planOf(b))));
const hit = (g: Generated, there: readonly Obstacle[], up: number) =>
  there.flatMap((o) => (o.to > -up - 200 && o.from < -200 ? stacks(g).filter((m) => overlap(planOf(m), rectOf(o.ring))) : []));
const fine = (g: Generated, up: number, there: readonly Obstacle[] = []) => {
  expect({ overlap: overlaps(g.items), loose: loose(g.items), through: inTheWay(g, there), hit: hit(g, there, up) }).toEqual({ overlap: [], loose: [], through: [], hit: [] }); // prettier-ignore
  expect(beds(g)).toHaveLength(stacks(g).length);
  expect([shared(stacks(g)), shared(beds(g))]).toEqual([[], []]);
};

const THERE: Readonly<Record<string, readonly Obstacle[]>> = {
  nothing: [],
  'a post': [block('p', 1000, 1000, 100)],
  'a wall along it': [block('w', -100, 3010, 6200, 300, -1000)],
  'a foundation under its edge': [block('f', -100, 2900, 6200, 300, -1000, -190)],
  'something in the ground where a slab would go': [block('k', 1500, 0, 400, 400, -3000, -200)],
};

describe('a deck on slabs', () => {
  for (const up of [LOW, 450])
    it.each(Object.entries(THERE))(`${up} mm over the ground: %s`, (what, obstacles) => {
      // joists that end at a beam leave it no other place than along the edge
      if (up === LOW && what.startsWith('a foundation')) expect(() => onPads(up, { obstacles })).toThrow('terraceBlocked');
      else fine(onPads(up, { obstacles }), up, obstacles);
    });

  it('has as many slabs in a place as bring it up to the beams, the lowest a little in the ground', () => {
    const under = (up: number) => [...new Set(stacks(onPads(up)).map((m) => Math.round(memberLength(m) / 50)))];
    expect(under(250)).toEqual([2]);
    expect(under(330)).toEqual([3]);
    expect(under(370)).toEqual([1]);
    for (const up of [250, 330, 420, 500])
      for (const m of stacks(onPads(up))) {
        const sunk = 600 - up - m.end.z;
        expect(sunk).toBeGreaterThanOrEqual(-0.01);
        expect(sunk).toBeLessThan(50);
      }
  });

  it('follows ground that slopes, each place by itself', () => {
    const g = onPads(0, { frame: 'level', ground: (x) => -300 + (80 * x) / 6000 });
    fine(g, 300);
    expect(new Set(stacks(g).map((m) => Math.round(memberLength(m)))).size).toBeGreaterThan(1);
  });

  it('goes round something, with every part on slabs of its own', () => {
    const of = (wide: number) =>
      onPads(LOW, {
        obstacles: [block('house', 0, 0, 6000, 2400, -1000)],
        fields: fieldsAround({ x0: 0, y0: 0, x1: 6000, y1: 2400 }, ['front', 'left', 'right', 'back'], {
          ...{ wide, gap: 25, joint: 5, least: 600, short: [0, 0] },
        }),
      });
    for (const wide of [1200, 1600, 2000]) fine(of(wide), LOW, [block('house', 0, 0, 6000, 2400, -1000)]);
  });

  it('says how high slabs go, and how low the frame', () => {
    expect(() => onPads(700)).toThrow('terraceHigh: 530');
    expect(() => onPads(500, { frame: 'level' })).toThrow('terraceHigh: 380');
    expect(() => onPads(200)).toThrow('terraceLow');
  });

  it('leaves room for the sides of the stairs', () => {
    const steps = { rise: 180, going: 280, width: 900, stringer: 'ru-50x250', tread: 'ru-50x150' };
    for (const up of [LOW, 450]) for (const along of [2500, 3000, 4100, 6000]) fine(onPads(up, { steps, fields: rect(along, 2500) }), up);
  });

  it('is small too', () => {
    for (const [l, w] of [[1500, 1000], [1200, 1200], [3000, 800]] as const) fine(onPads(LOW, { fields: rect(l, w) }), LOW); // prettier-ignore
  });
});
