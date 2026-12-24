import { describe, expect, it } from 'vitest';
import { vec } from '@buildkit/geometry/vec3';
import { BUILT_IN, findMaterial, PRESETS } from '../materials/presets';
import { boundsOf, cutLength, itemSolid, memberCorners, panelArea } from '../model/geometry';
import { solidVolume } from '../model/solid';
import { evenly, onModule, splitRun } from './layout';
import type { StickMaterial } from '../materials/materials';
import { emptyModel, type FramingModel, type Item, type Member, type Panel, type Role } from '../model/model';
import { SpecError } from './builder';
import { containerBox, footprintOf } from './container';
import { generatePiles } from './piles';
import { generateRoof, type RoofSpec } from './roof';
import { baseAmong, nextBase, roofBases } from './bases';
import { roofOn, usualPiles, usualRoof } from './start';
import { generateHouse, type HouseSpec } from './walls';

const find = (id: string) => findMaterial(id);
const box = containerBox('c', '20', 'standard', vec(0, 0, 0));
const roof = (patch: Partial<RoofSpec> = {}): RoofSpec => ({
  shape: 'canopy',
  base: footprintOf(box),
  ground: 0,
  pitch: 10,
  fall: 'back',
  canopySpan: 2438,
  inset: 0,
  eaves: 300,
  sides: 300,
  rafter: 'ru-50x200',
  rafterSpacing: 600,
  rafterRun: 'continuous',
  beam: 'ru-150x150',
  post: 'ru-150x150',
  postSpacing: 2100,
  ridge: 'ru-50x200',
  tie: null,
  counterBatten: 'ru-50x50',
  batten: 'ru-25x100',
  battenSpacing: 350,
  sheathing: null,
  membrane: 'ru-membrane',
  insulation: null,
  fascia: null,
  covering: 'ru-c21',
  ...patch,
});
const of = <T extends Item['kind']>(items: readonly Item[], kind: T, role: Role) =>
  items.filter((i): i is Extract<Item, { kind: T }> => i.kind === kind && (i as Member).role === role);
const mat = (m: Member) => find(m.material) as StickMaterial;

describe('layout', () => {
  it('puts studs on the module with both ends flush', () => {
    expect(onModule(2000, 600, 50)).toEqual([25, 600, 1200, 1800, 1975]);
    expect(onModule(2450, 600, 50)).toEqual([25, 600, 1200, 1800, 2425]); // 2400 would touch the last one
  });
  it('spreads evenly without exceeding the spacing', () => {
    expect(evenly(2050, 600, 50)).toEqual([25, 525, 1025, 1525, 2025]);
  });
  it('joins over the last support in reach', () => {
    expect(splitRun(0, 10_000, [2000, 4000, 5900, 8000], 6000)).toEqual({
      runs: [
        { from: 0, to: 5900 },
        { from: 5900, to: 10_000 },
      ],
      floating: 0,
    });
    expect(splitRun(0, 7000, [], 3000).floating).toBe(2);
  });
});

describe('roof over a container and a canopy on posts', () => {
  const g = generateRoof(roof(), find, 'r', 'Roof');
  const tan = Math.tan((10 * Math.PI) / 180);

  it('has three support lines, two equal spans, A on the container and C on posts to the ground', () => {
    const bearing = [...of(g.items, 'member', 'plate'), ...of(g.items, 'member', 'beam')];
    expect([...new Set(bearing.map((m) => m.start.y))].sort((a, b) => a - b)).toEqual([0, 2438, 4876]);
    const posts = of(g.items, 'member', 'post');
    const front = posts.filter((p) => p.start.y === 4876);
    expect(front).toHaveLength(4); // (6058 − 150) / 2100 → 3 bays
    expect(front[0]!.start.z).toBe(0);
    // underside climbs 4876·tan 10° = 859.77 from the plate top at 2591 + 150; less the beam
    expect(front[0]!.end.z).toBeCloseTo(2591 + 4876 * tan, 6);
    const back = posts.filter((p) => p.start.y === 2438);
    expect(back[0]!.end.z - back[0]!.start.z).toBeCloseTo(2438 * tan, 6);
  });

  it('cuts rafters to (4876 + 75 + 600) / cos 10° plus the plumb cut', () => {
    const r = of(g.items, 'member', 'rafter');
    expect(r).toHaveLength(13); // (6658 − 50) / 600 = 11.01, so 12 bays
    expect(cutLength(r[0]!, mat(r[0]!))).toBeCloseTo(5551 / Math.cos((10 * Math.PI) / 180) + 200 * tan, 3);
  });

  it('covers the whole slope, overhangs included', () => {
    const c = of(g.items, 'panel', 'covering')[0]!;
    expect(panelArea(c) / 1e6).toBeCloseTo((6.658 * 5.551) / Math.cos((10 * Math.PI) / 180), 6);
  });

  it('stacks layers without gaps: covering lies on battens, battens on counter-battens', () => {
    // at one y, heights above the rafter underside, square to the slope: 200 + 1 + 50 + 25
    const c = of(g.items, 'panel', 'covering')[0]!;
    const p = c.points[0]!;
    const under = 2591 + 150 + p.y * tan;
    expect((p.z - under) * Math.cos((10 * Math.PI) / 180)).toBeCloseTo(276, 6);
    const top = Math.max(
      ...of(g.items, 'member', 'batten')
        .flatMap((b) => memberCorners(b, mat(b)))
        .map((q) => (q.z - (2741 + q.y * tan)) * Math.cos((10 * Math.PI) / 180)),
    );
    expect(top).toBeCloseTo(276, 6);
  });

  it('splits rafters over B on request, and when stock is too short', () => {
    const split = of(generateRoof(roof({ rafterRun: 'split' }), find, 'r', '').items, 'member', 'rafter');
    expect(split.filter((m) => Math.abs(m.end.y - 2438) < 40)).toHaveLength(split.length / 2);
    const long = generateRoof(roof({ eaves: 800 }), find, 'r', '');
    expect(long.notes.map((n) => n.code)).toContain('splicedRafter');
    for (const m of long.items) if (m.kind === 'member') expect(cutLength(m, mat(m))).toBeLessThanOrEqual(6000.01);
  });

  it('can fall to the front, resting on B', () => {
    const f = generateRoof(roof({ fall: 'front' }), find, 'r', '');
    expect(of(f.items, 'member', 'post').some((p) => p.start.y === 0)).toBe(true);
    expect(of(f.items, 'member', 'post').some((p) => p.start.y === 2438)).toBe(false);
    expect(of(f.items, 'member', 'post').find((p) => p.start.y === 4876)!.end.z).toBeCloseTo(2591 - 2438 * tan, 6);
  });

  it('refuses what cannot stand', () => {
    expect(() => generateRoof(roof({ fall: 'front', pitch: 50 }), find, 'r', '')).toThrow(SpecError);
    expect(() => generateRoof(roof({ pitch: 0 }), find, 'r', '')).toThrow('pitch');
    expect(() => generateRoof(roof({ beam: null }), find, 'r', '')).toThrow('beamNeeded');
  });
});

describe('mono-pitch and gable', () => {
  it('raises the high side of a mono-pitch on short posts', () => {
    const g = generateRoof(roof({ shape: 'mono', pitch: 15 }), find, 'r', '');
    const posts = of(g.items, 'member', 'post');
    expect(posts.every((p) => p.start.y === 2438 && p.start.z === 2591)).toBe(true);
    expect(posts[0]!.end.z - 2591).toBeCloseTo(2438 * Math.tan((15 * Math.PI) / 180), 6);
  });

  it('makes a symmetrical gable meeting at the ridge board', () => {
    const g = generateRoof(roof({ shape: 'gable', pitch: 30, tie: 'ru-50x150' }), find, 'r', '');
    const r = of(g.items, 'member', 'rafter');
    const [left, right] = [r.filter((m) => m.end.y < 1219.001), r.filter((m) => m.end.y >= 1219.001)];
    expect(left).toHaveLength(right.length);
    expect(left[0]!.end.y).toBeCloseTo(1219 - 25, 6);
    expect(right[0]!.start.y).toBeCloseTo(1219 + 25, 6);
    expect(left[0]!.end.z).toBeCloseTo(right[0]!.start.z, 6);
    const [a, b] = of(g.items, 'panel', 'covering');
    expect(panelArea(a!)).toBeCloseTo(panelArea(b!), 3);
    // plan 2 × (1219 − 25 + 300) over cos 30°
    expect((panelArea(a!) + panelArea(b!)) / 1e6).toBeCloseTo((6.658 * 2.988) / Math.cos(Math.PI / 6), 6);
    expect(of(g.items, 'member', 'post')).toHaveLength(0);
    expect(of(g.items, 'member', 'tie')).toHaveLength(left.length);
  });

  it('works with the defaults of every preset, and every solid is sound', () => {
    for (const id of BUILT_IN)
      for (const shape of ['mono', 'gable', 'canopy'] as const) {
        const d = PRESETS[id].defaults;
        const g = generateRoof({ ...roof({ shape, tie: d.rafter }), ...d, ridge: d.rafter, postSpacing: 2100, eaves: 200 }, find, 'r', '');
        for (const i of g.items) {
          const s = itemSolid(i, find);
          expect(s && solidVolume(s), `${id} ${shape} ${i.id}`).toBeGreaterThan(0);
        }
      }
  });
});

describe('house frame', () => {
  const house = (patch: Partial<HouseSpec> = {}): HouseSpec => ({
    origin: vec(0, 0, 0),
    length: 6000,
    width: 4000,
    height: 2700,
    stud: 'ru-50x150',
    studSpacing: 600,
    plate: 'ru-50x150',
    topPlates: 2,
    header: 'ru-50x200',
    openings: [],
    sheathing: 'ru-osb-12',
    insulation: null,
    joist: null,
    joistSpacing: 600,
    subfloor: null,
    ...patch,
  });
  const door = { id: 'd', wall: 'front', kind: 'door', offset: 1000, width: 900, height: 2050, sill: 0 } as const;
  const window = { id: 'w', wall: 'right', kind: 'window', offset: 1000, width: 1200, height: 1200, sill: 900 } as const;

  it('frames plain walls: studs 2700 − 3 × 50 = 2550', () => {
    const g = generateHouse(house(), find, 'h', 'House');
    const studs = of(g.items, 'member', 'stud');
    // long walls: 25, 600 … 5400, 5975
    expect(new Set(studs.map((s) => s.end.z - s.start.z))).toEqual(new Set([2550]));
    const front = studs.filter((s) => s.start.y === 75);
    expect(front).toHaveLength(11);
    expect(g.group.footprint).toMatchObject({ length: 6000, width: 4000, top: 2700 });
  });

  it('sheathes the outside less openings: 2 × (6 + 4) × 2.7 − door − window', () => {
    const g = generateHouse(house({ openings: [door, window] }), find, 'h', '');
    const area = of(g.items, 'panel', 'sheathing').reduce((s: number, p: Panel) => s + panelArea(p), 0) / 1e6;
    expect(area).toBeCloseTo(54 - 0.9 * 2.05 - 1.2 * 1.2, 6);
  });

  it('frames openings with kings, jacks, headers and a sill, and leaves them clear', () => {
    const g = generateHouse(house({ openings: [door, window] }), find, 'h', '');
    expect(of(g.items, 'member', 'header')).toHaveLength(4); // two boards over each
    // nothing crosses the middle of either opening
    const inDoor = vec(1450, 75, 1000);
    const inWindow = vec(6000 - 75, 1600, 1500);
    for (const i of g.items) {
      if (i.kind !== 'member') continue;
      const b = boundsOf(memberCorners(i, mat(i)))!;
      for (const p of [inDoor, inWindow])
        expect(
          (['x', 'y', 'z'] as const).every((k) => b.min[k] < p[k] && b.max[k] > p[k]),
          i.role,
        ).toBe(false);
    }
  });

  it('refuses openings that do not fit', () => {
    const bad = (o: object) => () => generateHouse(house({ openings: [{ ...door, ...o }] }), find, 'h', '');
    expect(bad({ offset: 0 })).toThrow('openingOutside');
    expect(bad({ height: 2500 })).toThrow('openingTooHigh');
    expect(() => generateHouse(house({ openings: [door, { ...door, id: 'e', offset: 1950 }] }), find, 'h', '')).toThrow('openingsOverlap');
  });

  it.each([150, 50])('no two sticks of a wall share space, with nails every %i mm', (nailing) => {
    const g = generateHouse(house({ openings: [door, window], joist: 'ru-50x200', subfloor: 'ru-osb-18', nailing }), find, 'h', '');
    const boxes = g.items.filter((i): i is Member => i.kind === 'member').map((m) => ({ m, b: boundsOf(memberCorners(m, mat(m)))! }));
    boxes.forEach(({ m, b }, i) => {
      for (const o of boxes.slice(i + 1)) {
        const overlap = (['x', 'y', 'z'] as const).every((k) => Math.min(b.max[k], o.b.max[k]) - Math.max(b.min[k], o.b.min[k]) > 0.01);
        expect(overlap, `${m.role} ${m.id} × ${o.m.role} ${o.m.id}`).toBe(false);
      }
    });
  });
});

describe('what a preset goes on', () => {
  const [a, b] = [containerBox('a', '20', 'standard', vec(0, 0, 300)), containerBox('b', '40', 'high', vec(0, 5000, 0))];
  const model = (...items: Item[]): FramingModel => ({ ...emptyModel('ru'), items });
  const roofed = (m: FramingModel, on: string): FramingModel => {
    const spec = usualRoof(m, findMaterial);
    const group = {
      id: `roof-${on}`,
      name: 'Roof',
      made: { by: 'roof', with: { ...spec, on } },
    } as unknown as FramingModel['groups'][number];
    const rafter = { id: `r-${on}`, kind: 'member', role: 'rafter', material: 'ru-50x200', start: vec(0, 0, 0), end: vec(0, 1000, 0), roll: 0, cutStart: 0, cutEnd: 0, group: group.id } as Item; // prettier-ignore
    return { ...m, items: [...m.items, rafter], groups: [...m.groups, group] };
  };
  const next = (m: FramingModel, ...picked: string[]) => nextBase(m, picked)?.key ?? null;

  it('is what is picked, or carries the picked roof', () => {
    expect(next(model(a, b), 'b')).toBe('b');
    expect(next(roofed(model(a, b), 'a'), 'r-a')).toBe('a');
  });
  it('without that, the only thing there is or the only one without a roof; else it has to be asked', () => {
    expect(next(model())).toBeNull();
    expect(next(model(a))).toBe('a');
    expect(next(model(a, b))).toBeNull();
    expect(next(model(a, b), 'a', 'b')).toBeNull();
    expect(next(roofed(model(a, b), 'a'))).toBe('b');
  });
  it('piles go under its corners', () => {
    for (const box of [a, b]) {
      const m = model(box);
      const piles = generatePiles(usualPiles(m, findMaterial, baseAmong(m, [box.id])), findMaterial, 'p', '').items as Member[];
      const xs = [...new Set(piles.map((p) => p.start.x))];
      expect([xs[0], xs.at(-1)!]).toEqual([101.5, expect.closeTo(box.size.x - 101.5, -0.5)]);
      expect([...new Set(piles.map((p) => p.start.y - box.origin.y))]).toEqual([89, box.size.y - 89]);
      expect(piles.every((p) => p.start.z === box.origin.z)).toBe(true);
      expect(Math.max(...xs.slice(1).map((x, i) => x - xs[i]!))).toBeLessThanOrEqual(3000);
    }
  });
  it('a roof can be raised: everything over the posts goes up by so much', () => {
    const m = model(a);
    for (const shape of ['mono', 'gable', 'canopy'] as const)
      for (const mountBy of ['top', 'posts'] as const) {
        const made = (raise: number) => {
          const spec = roofOn(roofBases(m)[0]!, { ...usualRoof(m, findMaterial), shape, mountBy, raise });
          return generateRoof(spec, findMaterial, 'r', '').items as Member[];
        };
        const lowest = (items: Member[]) => Math.min(...items.filter((i) => i.role === 'rafter').flatMap((r) => [r.start.z, r.end.z]));
        const what = `${shape} ${mountBy}`;
        for (const raise of [60, 400, 1000]) expect(lowest(made(raise)) - lowest(made(0)), what).toBeCloseTo(raise);
      }
  });
  it('a roof can reach further on one side', () => {
    const m = model(a);
    const spec = (right: number | null) => roofOn(roofBases(m)[0]!, { ...usualRoof(m, findMaterial), sides: 300, right });
    const reach = (right: number | null) => {
      const { items } = generateRoof(spec(right), findMaterial, 'r', '');
      const xs = items.flatMap((i) => (i.kind === 'panel' ? i.points.map((p) => p.x) : []));
      return [Math.min(...xs), Math.max(...xs)];
    };
    expect(reach(null)).toEqual([-300, 6358]);
    expect(reach(900)).toEqual([-300, 6958]);
    expect(reach(0)).toEqual([-300, 6058]);
    expect(() => reach(-1)).toThrow();
  });
});
