import { describe, expect, it } from 'vitest';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { Contacts, follow, type Bar, type BarRole, type Block, type Bodies, type Post, type PostRole } from './index';

/** Sticks of wood 100 wide and 200 high, by where their middle runs. */
const bar = (id: string, a: Vec3, b: Vec3, role: BarRole = 'bearer', height = 200): Bar => {
  const run = Math.hypot(b.x - a.x, b.y - a.y);
  const length = Math.hypot(run, b.z - a.z);
  const dir = { x: (b.x - a.x) / run, y: (b.y - a.y) / run };
  return {
    id,
    role,
    substance: 'wood',
    length,
    at: a,
    dir,
    run,
    slope: (b.z - a.z) / run,
    cos: run / length,
    width: 100,
    height,
    turned: false,
  };
};
const post = (id: string, x: number, y: number, top: number, bottom = 0, role: PostRole = 'post'): Post => ({
  id,
  role,
  substance: 'wood',
  length: top - bottom,
  head: vec(x, y, top),
  foot: vec(x, y, bottom),
  width: 100,
  depth: 100,
  seat: role === 'pile' ? 300 : 100,
  kg: 10,
});
const world = (parts: Partial<Bodies>): Contacts => new Contacts({ bars: [], posts: [], blocks: [], ground: () => 0, ...parts });
const on = (flow: ReturnType<typeof follow>, id: string) => flow.ends.find((e) => e.id === id)?.force;
const under = (...ids: string[]) => ({ id: 'roof', q: 1, spacing: null, bearers: ids.map((id) => ({ id, width: 1000 })) });

/** A beam 4 m long on a post at each end, and a rafter over its middle that reaches to another one. */
const table = (more: Partial<Bodies> = {}) => {
  const beams = [0, 3000].map((y) => bar(`beam${y}`, vec(0, y, 2100), vec(4000, y, 2100)));
  const posts = [0, 3000].flatMap((y) => [post(`a${y}`, 50, y, 2000), post(`b${y}`, 3950, y, 2000)]);
  return world({ bars: [...beams, bar('rafter', vec(2000, 0, 2300), vec(2000, 3000, 2300), 'other')], posts, ...more });
};

describe('a load on its way down', () => {
  it('halves at every beam, and all of it comes to the ground', () => {
    const flow = follow(table(), [under('rafter')]);
    for (const id of ['a0', 'b0', 'a3000', 'b3000']) expect(on(flow, id)).toBeCloseTo(750); // 3 m × 1 m × 1 kPa, N
    expect(flow.unclear).toEqual([]);
    const beam = flow.sticks.find((s) => s.id === 'beam0')!;
    expect(beam.beam!.moment).toBeCloseTo((1500 * 3900) / 4, -2);
    // the rafter presses on the beam where they cross
    expect(flow.sticks.find((s) => s.id === 'rafter')!.pressed).toBeCloseTo(1500 / 100 ** 2);
    expect([...beam.from]).toEqual(['roof']);
  });

  it('is in proportion to the load, and turns round with it', () => {
    const [one, up] = [1, -2].map((q) => follow(table(), [{ ...under('rafter'), q }]));
    expect(on(up!, 'a0')).toBeCloseTo(-2 * on(one!, 'a0')!);
  });

  it('goes from posts into piles, with the weight of the posts', () => {
    const piles = [50, 3950].flatMap((x) => [0, 3000].map((y) => post(`p${x}-${y}`, x, y, 0, -2000, 'pile')));
    const { bodies } = table();
    const flow = follow(world({ ...bodies, posts: [...bodies.posts, ...piles] }), [under('rafter')]);
    expect(flow.ends.map((e) => e.on)).toEqual(['pile', 'pile', 'pile', 'pile']);
    expect(flow.standing.get('p50-0')).toBe(10);
  });

  it('stops where nothing is under it, and says so', () => {
    const { bodies } = table();
    const code = (parts: Partial<Bodies>, ...ids: string[]) =>
      follow(world({ ...bodies, ...parts }), [under(...ids)]).unclear.map((u) => u.code);
    expect(code({}, 'nothing')).toEqual(['bearers']);
    expect(code({ bars: bodies.bars.slice(1) }, 'rafter')).toEqual(['loose']);
    expect(new Set(code({ ground: () => -5000 }, 'rafter'))).toEqual(new Set(['floats']));
    const lower = [0, 3000].map((y) => bar(`lower${y}`, vec(0, y, 1900), vec(4000, y, 1900)));
    expect(new Set(code({ bars: [...bodies.bars, ...lower], posts: [] }, 'rafter'))).toEqual(new Set(['stacked']));
  });
});

describe('two rafters that lean on each other', () => {
  const pair = (...more: Bar[]) => {
    const plates = [0, 4000].map((y) => bar(`plate${y}`, vec(-1000, y, 1900), vec(1000, y, 1900)));
    const rafters = [
      bar('left', vec(0, 0, 2100), vec(0, 2000, 4100), 'other'),
      bar('right', vec(0, 4000, 2100), vec(0, 2000, 4100), 'other'),
    ];
    const posts = [0, 4000].flatMap((y) => [post(`a${y}`, -900, y, 1800), post(`b${y}`, 900, y, 1800)]);
    return follow(world({ bars: [...plates, ...rafters, ...more], posts }), [under('left', 'right')]);
  };
  it('push apart what they stand on unless something ties them', () => {
    const [free, tied] = [pair(), pair(bar('tie', vec(0, 0, 2200), vec(0, 4000, 2200), 'other'))];
    expect(free.unclear.map((u) => u.code)).toEqual(['spread', 'spread']);
    expect(tied.unclear).toEqual([]);
    // moments about the ridge: q l² / 2 over its height, 2 m of plan each side
    expect(tied.thrusts[0]!.force).toBeGreaterThan(900);
    expect(tied.thrusts[0]!.force).toBeLessThan(1200);
    // all of the weight goes down at the eaves
    expect(tied.meetings.find((m) => m.upper === 'left')!.force).toBeCloseTo(2000);
  });
});

describe('a block', () => {
  const block: Block = { id: 'box', min: vec(0, 0, 0), max: vec(6000, 2400, 2600), rail: { width: 60, reach: 200 } };
  it('bears at its edges only', () => {
    const across = world({ bars: [bar('b', vec(1000, -500, 2700), vec(1000, 2900, 2700))], blocks: [block] });
    expect(across.below(across.bar('b')!).map((c) => [Math.round(c.t), c.rest.on])).toEqual([[500, 'box'], [2900, 'box']]); // prettier-ignore
    const stands = (x: number, y: number) => world({ blocks: [block] }).foot(post('p', x, y, 5000, 2600))?.on;
    expect([stands(50, 1200), stands(3000, 1200), stands(-900, 1200)]).toEqual(['box', 'sheet', undefined]);
  });
  it('is a bed for what lies along its rail, not for what lies between them', () => {
    const lying = (y: number) => {
      const w = world({ bars: [bar('b', vec(0, y, 2700), vec(6000, y, 2700))], blocks: [block] });
      return w.bed(w.bar('b')!);
    };
    expect(lying(50)).toEqual({ on: 'box', id: 'box' });
    expect(lying(1200)).toBeNull();
  });
});

describe('floors', () => {
  const floors = { strips: new Set<string>() };
  /** Two rims 4 m long on posts at their ends, and a joist that ends at their sides. */
  const rims = [0, 3000].map((y) => bar(`rim${y}`, vec(0, y, 2100), vec(4000, y, 2100)));
  const joist = bar('joist', vec(2000, 50, 2100), vec(2000, 2950, 2100));
  const posts = [0, 3000].flatMap((y) => [post(`a${y}`, 50, y, 2000), post(`b${y}`, 3950, y, 2000)]);
  const floor = { ...under('joist'), walkedOn: true };

  it('hang joists between rims, where a roof would find nothing under them', () => {
    const parts = { bars: [...rims, joist], posts };
    expect(world(parts).below(joist)).toEqual([]);
    const flow = follow(world({ ...parts, floors }), [floor]);
    expect(flow.unclear).toEqual([]);
    for (const id of ['a0', 'b0', 'a3000', 'b3000']) expect(on(flow, id)).toBeCloseTo(725); // 2.9 m × 1 m × 1 kPa / 4
    expect(flow.meetings.filter((m) => m.hung).map((m) => [m.upper, m.lower])).toEqual([
      ['joist', 'rim0'],
      ['joist', 'rim3000'],
    ]);
    // it does not lie on them, so nothing is crushed there
    expect(flow.sticks.find((s) => s.id === 'joist')!.pressed).toBe(0);
  });

  it('share what comes to boards side by side', () => {
    const plies = [bar('inner', vec(0, 0, 2100), vec(4000, 0, 2100)), bar('outer', vec(0, -100, 2100), vec(4000, -100, 2100)), rims[1]!];
    const heads = [post('p', 50, -50, 2000, 0, 'pile'), post('q', 3950, -50, 2000, 0, 'pile'), ...posts.slice(2)];
    const flow = follow(world({ bars: [...plies, joist], posts: heads, floors }), [floor]);
    const moment = (id: string) => flow.sticks.find((s) => s.id === id)!.beam!.moment;
    expect(moment('inner')).toBeCloseTo((1450 / 2) * (3900 / 4), 0);
    expect(moment('outer')).toBeCloseTo(moment('inner'), 6);
    expect(on(flow, 'p')).toBeCloseTo(725);
  });

  it('take what stands on them, and pass it on where they lie on a foundation', () => {
    const wall = [{ id: 'rim0', at: 2000, force: 1000, from: new Set(['roof']) }];
    const flow = follow(world({ bars: [...rims, joist], posts, floors }), [floor], 0, wall);
    expect(on(flow, 'a0')).toBeCloseTo(725 + 500);
    expect([...flow.sticks.find((s) => s.id === 'rim0')!.from]).toEqual(['roof']);
    const strips = follow(world({ bars: [...rims, joist], floors: { strips: new Set(['rim0', 'rim3000']) } }), [floor], 0, wall);
    expect(strips.ends.map((e) => [e.id, e.on, Math.round(e.force)])).toEqual([
      ['rim0', 'strip', 2450],
      ['rim3000', 'strip', 1450],
    ]);
  });
});

describe('a beam at the side of a post that goes on over it', () => {
  const floors = { strips: new Set<string>() };
  /** 4 m of beam against two posts, or between them; pressed by 1 kN per m all along. */
  const flowOf = (y: number, x: readonly [number, number], top = 3000, more: Partial<Bodies> = { floors }) =>
    follow(world({ bars: [bar('beam', vec(x[0], y, 500), vec(x[1], y, 500))], posts: [post('a', 0, 0, top), post('b', 4000, 0, top)], ...more }), [
      { id: 'deck', q: 1, spacing: null, bearers: [{ id: 'beam', width: 1000 }], walkedOn: true },
    ]); // prettier-ignore

  it('hangs on both, and bends them over by how far off their middle it is', () => {
    const flow = flowOf(100, [-50, 4050]);
    expect(on(flow, 'a')).toBeCloseTo(2050);
    expect(flow.unclear).toEqual([]);
    expect(flow.meetings.filter((m) => m.hung).map((m) => m.on)).toEqual(['post', 'post']);
    expect(flow.sticks.find((s) => s.id === 'a')!.aside).toBeCloseTo(2050 * 100);
  });
  it('hangs where it ends at them as well, half a post off their middle', () => {
    const flow = flowOf(0, [50, 3950]);
    expect(on(flow, 'b')).toBeCloseTo(1950);
    expect(flow.sticks.find((s) => s.id === 'b')!.aside).toBeCloseTo(1950 * 50);
  });
  it.each([
    ['clear of them', flowOf(120, [-50, 4050])],
    ['at posts that end just over it', flowOf(100, [-50, 4050], 700)],
    ['of a roof, where nothing is fastened so', flowOf(100, [-50, 4050], 3000, {})],
  ])('does not hang %s', (_, flow) => {
    expect(flow.unclear.map((u) => u.code)).toEqual(['loose']);
  });
  it('gives half to each of two boards side by side, and the outer one hangs on the same post', () => {
    const bars = [100, 200].map((y) => bar(`beam${y}`, vec(-50, y, 500), vec(4050, y, 500)));
    const flow = follow(world({ bars, posts: [post('a', 0, 0, 3000), post('b', 4000, 0, 3000)], floors }), [
      { id: 'deck', q: 1, spacing: null, bearers: bars.map((b) => ({ id: b.id, width: 500 })), walkedOn: true },
    ]);
    expect(on(flow, 'a')).toBeCloseTo(2050);
    expect(flow.sticks.find((s) => s.id === 'a')!.aside).toBeCloseTo(2050 * 150);
  });
});
