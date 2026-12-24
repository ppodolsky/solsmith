import { describe, expect, it } from 'vitest';
import { DENSITY, outlineOf, sectionArea } from '@buildkit/physics';
import type { Flat } from '@buildkit/geometry';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { fromFile, toFile } from '../file/world';
import { cornerClamps } from '../generate/fixings';
import { containerBox, footprintOf } from '../generate/container';
import { generatePiles } from '../generate/piles';
import { generateRoof, MOUNT_CLEARANCE, type RoofSpec } from '../generate/roof';
import { boundsOf, itemSolid } from '../model/geometry';
import { containerKind, fittingPoints, ROOF_DROP } from './iso-container';
import { isPileMaterial, massPerMetre, materialName, substanceOf, type StickMaterial } from './materials';
import { DEFAULT_SETTINGS, emptyModel, type FramingModel, type Item, type Member, type Part } from '../model/model';
import { orderLines, quantity, type OrderWords } from '../order/order';
import { BRACKET, PART_IDS, partSolid, screwLength } from './parts';
import { applySheet, hull, modelSheet, planItemId, sheetChanges, type PlanPile, type PlanSheet } from '../model/plan';
import { BUILT_IN, findMaterial, PRESETS } from './presets';
import { openEdges, solidVolume, type Solid } from '../model/solid';
import { nearestMaterial } from '../model/swap';
import { takeoff } from '../order/takeoff';

const find = (id: string) => findMaterial(id);
const words: OrderWords = {
  fastener: {
    roofScrews: 'a',
    sheetScrews: 'b',
    screw: 'Screw',
    nail: 'Nail',
    bolt: 'Bolt',
    strap: 'Strap',
    block: 'Block',
    clip: 'Clip',
    ringNail: 'Ring nail',
    plateScrew: 'Plate screw',
    staples: 'd',
  },
};
const sticks = [
  ...new Map(
    BUILT_IN.flatMap((id) => PRESETS[id].materials.filter((m): m is StickMaterial => m.kind === 'stick')).map((m) => [m.id, m]),
  ).values(),
];
const metal = sticks.filter((m) => substanceOf(m) !== 'wood');
const stick = (id: string, material: string, length: number, extra: Partial<Member> = {}): Member => ({
  id,
  kind: 'member',
  role: 'stick',
  material,
  start: vec(0, 0, 0),
  end: vec(length, 0, 0),
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
  ...extra,
});

/** Pieces of a solid that share no corner, each closed and right side out. */
function bodies(s: Solid): number[] {
  const root = s.positions.map((_, i) => i);
  const top = (i: number): number => (root[i] === i ? i : (root[i] = top(root[i]!)));
  for (let i = 0; i < s.triangles.length; i += 3) for (const k of [1, 2]) root[top(s.triangles[i + k]!)] = top(s.triangles[i]!);
  const by = new Map<number, number[]>();
  for (let i = 0; i < s.triangles.length; i += 3) {
    const key = top(s.triangles[i]!);
    by.set(key, [...(by.get(key) ?? []), ...s.triangles.slice(i, i + 3)]);
  }
  return [...by.values()].map((triangles) => solidVolume({ positions: s.positions, triangles }));
}
const sound = (s: Solid, name: string) => {
  expect(openEdges(s), name).toBe(0);
  expect(Math.min(...bodies(s)), name).toBeGreaterThan(0);
};

describe('steel and piles', () => {
  it('every section is closed, and as big as its formula', () => {
    for (const m of metal) {
      const s = itemSolid(stick('a', m.id, 1000), find)!;
      sound(s, m.id);
      if (m.pile) continue;
      const round = m.profile?.shape === 'pipe' || m.profile?.shape === 'round';
      expect(solidVolume(s) / (sectionArea(m) * 1000), m.id).toBeCloseTo(1, round ? 1 : 6);
      expect(outlineOf(m).outline.length).toBeGreaterThan(3);
    }
  });

  it('the masses in the tables are those of the sections, less rounded corners', () => {
    const off = metal
      // composite boards are hollow
      .filter((m) => m.mass && !m.deck)
      .map((m) => [m.id, m.mass! / ((sectionArea(m) / 1e6) * DENSITY[substanceOf(m) as 'steel'])] as const)
      .filter(([, k]) => k < 0.9 || k > 1.09);
    expect(off).toEqual([]);
  });

  it('knows some of them by heart', () => {
    const kg = (id: string) => massPerMetre(find(id) as StickMaterial)!;
    expect(kg('ru-tube-60x40x3')).toBe(4.25);
    expect(kg('ru-pipe-108x4')).toBeCloseTo(10.26, 2); // GOST 10704-91
    expect(kg('na-W8×31')).toBeCloseTo(46.1, 1);
    expect(kg('ru-pile-c30') * 3).toBeCloseTo(675, 0); // С30.30 is given as 0.7 t
    expect(materialName(find('ru-tube-60x40x3')!, 'ru')).toBe('Труба профильная 60×40×3');
    expect(materialName(find('eu-IPE 200')!, 'en')).toBe('Beam IPE 200');
    expect(materialName(find('ru-pile-screw-108x4')!, 'ru')).toBe('Свая винтовая СВС, лопасть 300, ствол Ø108×4');
  });

  it('every preset sells steel and piles; Russian ones in Russia, US ones in the USA', () => {
    for (const id of BUILT_IN) {
      const list = PRESETS[id].materials;
      expect(list.filter((m) => substanceOf(m) === 'steel' && !isPileMaterial(m)).length, id).toBeGreaterThan(20);
      expect(isPileMaterial(list.find((m) => m.id === PRESETS[id].defaults.pile)), id).toBe(true);
    }
    const piles = (id: 'ru' | 'us') => PRESETS[id].materials.filter(isPileMaterial).map((m) => m.id.slice(0, 2));
    expect([new Set(piles('ru')), new Set(piles('us'))]).toEqual([new Set(['ru']), new Set(['us'])]);
  });

  it('swaps like for like', () => {
    const to = (id: string, preset: 'us' | 'ru') => nearestMaterial(find(id)!, PRESETS[preset].materials)?.id;
    expect(to('ru-tube-100x100x5', 'us')).toBe('na-hss-4x4x0.1875');
    expect(to('ru-pile-c30', 'us')).toBe('us-pile-precast-12');
    expect(to('ru-pile-screw-76x3.5', 'us')).toMatch(/^us-pile-helix-2\.875/);
    expect(to('us-pile-hp8x36', 'ru')).toBeUndefined();
    expect(to('ru-150x150', 'us')).toBe('na-6x6');
  });

  it('a pile has its head up, a plate on it and its blade near the foot, whichever way it was drawn', () => {
    const at = (start: Vec3, end: Vec3) =>
      boundsOf(itemSolid(stick('p', 'ru-pile-screw-108x4', 0, { role: 'pile', start, end, cap: 250 }), find)!.positions)!;
    const down = at(vec(0, 0, 300), vec(0, 0, -2200));
    expect([down.min.z, down.max.z]).toEqual([-2200, 300]);
    expect(down.max.x).toBeCloseTo(150, 0); // the blade
    expect(at(vec(0, 0, -2200), vec(0, 0, 300)).max.z).toBe(300);
    // a cast pile's point comes below its length
    const cast = boundsOf(itemSolid(stick('p', 'ru-pile-c30', 0, { start: vec(0, 0, 0), end: vec(0, 0, -3000) }), find)!.positions)!;
    expect([cast.min.z, cast.max.x]).toEqual([-3240, 150]);
  });
});

describe('order of steel and piles', () => {
  const model = {
    preset: 'ru',
    items: [
      stick('a', 'ru-tube-60x40x3', 2900),
      stick('b', 'ru-tube-60x40x3', 2900),
      stick('p1', 'ru-pile-screw-108x4', 2300, { role: 'pile', cap: 250 }),
      stick('p2', 'ru-pile-screw-108x4', 2300, { role: 'pile', cap: 250 }),
      stick('w', 'ru-50x150', 3000),
    ],
    settings: DEFAULT_SETTINGS,
  } as const;
  const t = takeoff(model, find);
  const lines = orderLines(t, 'ru', words, { 'ru-tube-60x40x3': { value: 100, per: 'kg' } });
  const line = (id: string) => lines.find((l) => l.id === id)!;

  it('cuts tubes from stock and weighs them; piles are bought whole', () => {
    expect(line('ru-tube-60x40x3@6000')).toMatchObject({ kind: 'metal', count: 1, mass: 25.5, total: 2550 });
    expect(line('ru-tube-60x40x3@6000').volume).toBeUndefined();
    expect(line('ru-pile-screw-108x4@2500')).toMatchObject({ kind: 'pile', count: 2 });
    expect(line('pile-cap@250')).toMatchObject({ kind: 'part', count: 2, name: 'Оголовок сваи, пластина 250×250' });
    expect(quantity(line('ru-tube-60x40x3@6000'), 't')).toBeCloseTo(0.0255);
    expect(quantity(line('ru-tube-60x40x3@6000'), 'lb')).toBeCloseTo(56.2, 1);
  });

  it('keeps wood and steel apart', () => {
    expect(t.timberNet).toBeCloseTo(0.0225);
    expect(t.steelNet).toBeCloseTo(4.25 * 5.8 + 2 * 2.3 * 10.26, 0);
    expect(t.piles).toBe(2);
  });

  it('a pile longer than any made is reported, not cut', () => {
    const long = takeoff({ ...model, items: [stick('p', 'ru-pile-screw-108x4', 13_000)] }, find);
    expect([long.oversize, long.sticks[0]!.buy]).toEqual([['p'], []]);
  });

  it('counts steel sheets by weight', () => {
    const square = [vec(0, 0, 0), vec(1000, 0, 0), vec(1000, 1000, 0), vec(0, 1000, 0)];
    const p = takeoff(
      {
        preset: 'ru',
        settings: DEFAULT_SETTINGS,
        items: [{ id: 's', kind: 'panel', role: 'surface', material: 'ru-steel-4', points: square, holes: [] }],
      },
      find,
    );
    expect(orderLines(p, 'en', words)[0]).toMatchObject({ kind: 'plate', count: 1, mass: 98.125 });
    expect(p.steelNet).toBeCloseTo(31.4);
    expect(p.fasteners).toEqual([]);
  });
});

describe('container', () => {
  const box = containerBox('c', '20', 'high', vec(100, 200, 300));
  it('is drawn with its fittings, inside its size', () => {
    for (const type of ['10', '20', '40'] as const)
      for (const height of ['standard', 'high'] as const)
        sound(itemSolid(containerBox('c', type, height, vec(0, 0, 0)), find)!, type + height);
    const s = itemSolid(box, find)!;
    expect(s.triangles.length / 3).toBeGreaterThan(2000);
    expect(boundsOf(s.positions)).toEqual({ min: vec(100, 200, 300), max: vec(6158, 2638, 3196) });
  });
  it('is known either way round, and any other box stays plain', () => {
    const turned = { ...box, size: vec(box.size.y, box.size.x, box.size.z) };
    expect(containerKind(turned)).toEqual({ type: '20', turned: true });
    sound(itemSolid(turned, find)!, 'turned');
    expect(boundsOf(itemSolid(turned, find)!.positions)).toEqual({ min: vec(100, 200, 300), max: vec(2538, 6258, 3196) });
    const other = { ...box, size: vec(6000, 2438, 2896) };
    expect([containerKind(other), fittingPoints(other), itemSolid(other, find)!.triangles.length]).toEqual([null, [], 36]);
  });
  it('takes clamps in its corner fittings, flat on the sides', () => {
    for (const b of [box, { ...box, size: vec(box.size.y, box.size.x, box.size.z) }]) {
      const g = cornerClamps(b, 'all', 'k', 'Clamps');
      const at = (g.items as Part[]).map((p) => p.at);
      const key = (p: Vec3) => [p.x, p.y, p.z].map((v) => Math.round(v * 10)).join();
      expect(new Set(at.map(key))).toEqual(new Set(fittingPoints(b).map(key)));
      const around = boundsOf(g.items.flatMap((i) => [...itemSolid(i, find)!.positions]))!;
      const [side, end] = b === box ? (['y', 'x'] as const) : (['x', 'y'] as const);
      expect([around.min[side] - b.origin[side], around.max[side] - b.origin[side] - b.size[side]]).toEqual([-20, 20]);
      expect(around.min[end]).toBeGreaterThan(b.origin[end]);
    }
    expect(cornerClamps(box, 'top', 'k', '').items).toHaveLength(4);
  });
  it('hardware is closed whichever way it is turned', () => {
    for (const part of PART_IDS)
      for (const turn of [0, 1, 2, 3] as const) sound(partSolid({ part, at: vec(1, 2, 3), turn, length: 170 }), `${part} ${turn}`);
  });
});

/** Points along the outline of a solid cut level at `z`, a few millimetres apart. */
const cutLevel = ({ positions, triangles }: Solid, z: number): Flat[] => {
  const out: Flat[] = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => positions[triangles[t + k]!]!) as [Vec3, Vec3, Vec3];
    const ends = [[a, b], [b, c], [c, a]].flatMap(([q, r]) => {
      if (q!.z < z === r!.z < z) return [];
      const f = (z - q!.z) / (r!.z - q!.z);
      return [[q!.x + f * (r!.x - q!.x), q!.y + f * (r!.y - q!.y)] as const];
    }); // prettier-ignore
    if (ends.length < 2) continue;
    const [[x0, y0], [x1, y1]] = ends as [Flat, Flat];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 5);
    for (let i = 0; i <= n; i++) out.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  }
  return out;
};

describe('roof on long posts clamped to a container', () => {
  const box = containerBox('c', '20', 'standard', vec(0, 0, 300));
  const spec: RoofSpec = {
    shape: 'canopy',
    base: footprintOf(box),
    ground: 0,
    pitch: 10,
    fall: 'back',
    canopySpan: 2438,
    inset: null,
    eaves: 300,
    sides: 300,
    rafter: 'ru-50x200',
    rafterSpacing: 600,
    rafterRun: 'continuous',
    beam: 'ru-150x150',
    post: 'ru-150x150',
    postSpacing: 2100,
    ridge: null,
    tie: null,
    counterBatten: null,
    batten: null,
    battenSpacing: 350,
    sheathing: null,
    membrane: null,
    insulation: null,
    fascia: null,
    covering: null,
    mount: { by: 'posts', bottom: 300 },
  };
  const g = generateRoof(spec, find, 'r', 'Roof');
  const members = (role: string, items: readonly Item[] = g.items) =>
    items.filter((i): i is Member => i.kind === 'member' && i.role === role);
  const parts = (id: string) => g.items.filter((i): i is Part => i.kind === 'part' && i.part === id);
  const b = (i: Item) => boundsOf(itemSolid(i, find)!.positions)!;

  it('has posts from the ground, corner ones at the fittings', () => {
    const posts = members('post');
    expect(posts).toHaveLength(12);
    expect(posts.every((p) => p.start.z === 0)).toBe(true);
    const back = posts.filter((p) => p.start.y < 0);
    expect(back.map((p) => p.start.x)[0]).toBeCloseTo(101.5);
    expect(back.map((p) => p.start.x)[3]).toBeCloseTo(6058 - 101.5);
    expect(b(back[0]!).max.y).toBeCloseTo(-20); // the clamp fills the gap
    expect(b(posts.find((p) => p.start.y > 2438 && p.start.y < 3000)!).min.y).toBeCloseTo(2458);
  });

  it('is held by eight clamps and four brackets, each with its bolts', () => {
    expect([parts('corner-clamp'), parts('rail-bracket'), parts('bolt-m12')].map((l) => l.length)).toEqual([8, 4, 40]);
    expect(new Set(parts('bolt-m12').map((p) => p.length))).toEqual(new Set([170]));
    const lines = orderLines(takeoff({ preset: 'ru', items: [box, ...g.items], settings: DEFAULT_SETTINGS }, find), 'en', words);
    expect(lines.filter((l) => l.kind === 'part').map((l) => [l.name, l.count])).toEqual([
      ['Bolt M12×170, full thread, with washer', 40],
      ['Corner-fitting clamp, 4 × M12 threads', 8],
      ['Top rail bracket with clamping screws', 4],
    ]);
  });

  it('bolts go through the post and end inside the plate', () => {
    for (const depth of [100, 139.7, 150, 200]) {
      const into = screwLength(depth) - 2.5 - depth;
      expect(into, String(depth)).toBeGreaterThanOrEqual(10);
      expect(into).toBeLessThanOrEqual(20);
    }
    const p = parts('bolt-m12').find((x) => x.turn === 2)!;
    expect([b(p).min.y, b(p).max.y].map(Math.round)).toEqual([-180, -2]);
  });

  it('beams clear the container and the brackets on it', () => {
    const top = 300 + 2591;
    const over = [...members('beam'), ...members('rafter')].map((m) => b(m).min.z);
    expect(
      Math.min(
        ...members('beam')
          .filter((m) => m.start.y < 3000)
          .map((m) => b(m).min.z),
      ),
    ).toBeGreaterThanOrEqual(top + MOUNT_CLEARANCE - 1e-6);
    expect(over.length).toBeGreaterThan(5);
    expect(Math.max(...parts('rail-bracket').map((p) => b(p).max.z))).toBeLessThan(top + MOUNT_CLEARANCE);
    // the short leg passes under the 60 mm rail
    expect(Math.min(...parts('rail-bracket').map((p) => b(p).min.z))).toBeLessThan(top - 6 - 60);
  });

  it('brackets reach under the rail where the wall leaves room, whatever the container and the spacing', () => {
    for (const type of ['10', '20', '40'] as const)
      for (const by of ['posts', 'top'] as const)
        for (const postSpacing of [900, 1400, 2000, 2500]) {
          const own = containerBox('box', type, 'standard', vec(0, 0, 300));
          const base = { ...spec.base, length: own.size.x };
          const { items } = generateRoof({ ...spec, base, postSpacing, mount: { by, bottom: 300 }, piles: null }, find, 'r', 'Roof');
          const brackets = items.filter((i) => i.kind === 'part' && i.part === 'rail-bracket').map(b);
          const what = `${type} ${by} ${postSpacing}`;
          expect(brackets.length, what).toBeGreaterThan(0);
          // the container, cut level where the short legs are
          const walls = cutLevel(
            itemSolid(own, find)!,
            own.origin.z + own.size.z - ROOF_DROP + BRACKET.bar / 2 - BRACKET.web + BRACKET.bar,
          );
          const reach = BRACKET.short - BRACKET.out;
          const hits = brackets.filter(({ min, max }) =>
            walls.some(([x, y]) => x > min.x && x < max.x && (y < base.width / 2 ? y < reach : y > base.width - reach)),
          );
          expect(hits, what).toEqual([]);
        }
  });

  describe('on beams on top of it', () => {
    const top = 300 + 2591;
    const build = (patch: Partial<RoofSpec> = {}) =>
      generateRoof({ ...spec, mount: { by: 'top', bottom: 300 }, piles: null, ...patch }, find, 'r', 'Roof').items;
    const count = (items: readonly Item[], id: string) => items.filter((i) => i.kind === 'part' && i.part === id).length;

    it('ties each beam down to two clamps and two brackets', () => {
      const items = build();
      expect(['corner-clamp', 'rail-bracket', 'bolt-m12'].map((id) => count(items, id))).toEqual([4, 4, 24]);
      // two beams along the container, and one on short posts where the roof is higher
      const beams = members('plate', items);
      expect(beams).toHaveLength(4); // each in two pieces: longer than 6 m
      expect(new Set(beams.map((m) => Math.round(b(m).min.z)))).toEqual(new Set([top + 50]));
      expect(
        Math.min(
          ...members('post', items)
            .filter((m) => m.start.y < 2438)
            .map((m) => m.start.z),
        ),
      ).toBeCloseTo(top + 50 + 150);
    });

    it.each([
      ['canopy', 10],
      ['canopy', 3],
      ['mono', 5],
      ['mono', 15],
      ['gable', 30],
    ] as const)('%s at %i°: clear of the container, and nothing runs through the rafters', (shape, pitch) => {
      const items = build({ shape, pitch });
      const sticks = items.filter((i): i is Member => i.kind === 'member');
      const ties = sticks.filter((m) => m.role === 'stick').map(b);
      expect(ties).toHaveLength(16);
      for (const m of sticks) {
        if (m.role === 'rafter') continue; // they slope: see below
        const a = b(m);
        const inside = a.max.x > 0 && a.min.x < 6058 && a.max.y > 0.01 && a.min.y < 2437.99 && a.max.z > 300 && a.min.z < top - 6.01;
        expect(inside, m.role).toBe(false);
      }
      const tan = Math.tan((pitch * Math.PI) / 180);
      for (const r of members('rafter', items)) {
        const [lo, hi] = [r.start, r.end];
        const k = (hi.z - lo.z) / (hi.y - lo.y);
        const under = (y: number) => lo.z + (y - lo.y) * k - 100 / Math.cos((pitch * Math.PI) / 180);
        expect(Math.abs(k)).toBeCloseTo(tan);
        for (const y of [0, 2438]) if (y > Math.min(lo.y, hi.y) && y < Math.max(lo.y, hi.y)) expect(under(y)).toBeGreaterThan(top);
        for (const t of ties)
          if (t.max.y > Math.min(lo.y, hi.y) && t.min.y < Math.max(lo.y, hi.y))
            expect(t.max.z).toBeLessThanOrEqual(Math.min(under(t.min.y), under(t.max.y)) + 0.01);
      }
    });

    it('says when it is too steep, and keeps piles for the canopy posts only', () => {
      expect(() => build({ shape: 'gable', pitch: 50 })).toThrow('steepOnTop');
      expect(members('pile', build({ piles: { material: 'ru-pile-screw-108x4', length: 2500, cap: 250 } }))).toHaveLength(4);
    });
  });

  it('nothing of it stands inside the container', () => {
    for (const m of g.items) {
      if (m.kind !== 'member') continue;
      const a = b(m);
      const inside = a.max.x > 0 && a.min.x < 6058 && a.max.y > 0 && a.min.y < 2438 && a.max.z > 300 && a.min.z < 2891;
      expect(inside, m.role).toBe(false);
    }
  });

  it('says what it does not know, and refuses posts too narrow for the plate', () => {
    expect(g.notes.map((n) => n.code)).toEqual(expect.arrayContaining(['clampsNotRated', 'edgeDistance']));
    expect(g.notes.find((n) => n.code === 'edgeDistance')!.value).toBe(25);
    expect(() => generateRoof({ ...spec, post: 'ru-100x100' }, find, 'r', '')).toThrow('postTooNarrow');
    expect(() => generateRoof({ ...spec, beam: null }, find, 'r', '')).toThrow('beamNeeded');
  });

  it('can stand on piles, level with the container', () => {
    const p = generateRoof({ ...spec, piles: { material: 'ru-pile-screw-108x4', length: 2500, cap: 250 } }, find, 'r', '');
    const piles = members('pile', p.items);
    expect(piles).toHaveLength(12);
    expect(new Set(piles.map((m) => m.start.z))).toEqual(new Set([300]));
    expect(new Set(members('post', p.items).map((m) => m.start.z))).toEqual(new Set([300]));
    expect(() => generateRoof({ ...spec, piles: { material: 'ru-150x150', length: 2500, cap: null } }, find, 'r', '')).toThrow('needsPile');
  });

  it.each(['mono', 'gable'] as const)('%s roofs mount the same way', (shape) => {
    const r = generateRoof({ ...spec, shape, pitch: 20, ridge: 'ru-50x200', tie: 'ru-50x150' }, find, 'r', '');
    expect(r.items.filter((i) => i.kind === 'part' && i.part === 'corner-clamp')).toHaveLength(8);
    for (const m of r.items) expect(openEdges(itemSolid(m, find)!), m.id).toBe(0);
    const low = Math.min(...members('rafter', r.items).map((m) => b(m).min.y));
    expect(low).toBeLessThan(-170 - 290);
  });
});

describe('pile field', () => {
  it('sets piles out in rows', () => {
    const at = { origin: vec(0, 0, 300), columns: 3, rows: 2, stepX: 2000, stepY: 2260 };
    const g = generatePiles({ ...at, material: 'us-pile-helix-3.5x0.3', length: 3048, cap: 200 }, find, 'f', 'Piles');
    expect(g.items.map((i) => (i as Member).start)).toContainEqual(vec(4000, 2260, 300));
    expect((g.items[0] as Member).end.z).toBeCloseTo(-2748);
    expect(() => generatePiles({ ...at, columns: 0, material: 'ru-pile-c30', length: 3000, cap: null }, find, 'f', '')).toThrow(
      'pileCount',
    );
  });
});

describe('a 2D drawing and a 3D model of the same piles', () => {
  const pile = (x: number, y: number, patch: Partial<PlanPile> = {}): PlanPile => ({
    x,
    y,
    top: 300,
    material: 'ru-pile-screw-108x4',
    length: 2500,
    cap: 250,
    ...patch,
  });
  const sheet: PlanSheet = { piles: { a: pile(0, 0), b: pile(2000, 0) }, boxes: { k: { x: 0, y: 0, z: 300, length: 6058, width: 2438 } } };
  const box = { name: '20′', height: 2591 };
  const first = applySheet(emptyModel('ru'), 's1', sheet, box);
  const move = (m: FramingModel, id: string, x: number): FramingModel => ({
    ...m,
    items: m.items.map((i) => (i.id === id && i.kind === 'member' ? { ...i, start: { ...i.start, x }, end: { ...i.end, x } } : i)),
  });
  const id = (e: string) => planItemId('s1', e);

  it('come out the same on both sides, and then nothing is left to do', () => {
    expect(first.items.map((i) => i.id)).toEqual([id('a'), id('b'), id('k')]);
    expect(modelSheet(first.items, 's1', find)).toEqual(sheet);
    expect(sheetChanges(first, 's1', find)).toBeNull();
    expect(applySheet(first, 's1', sheet, box)).toEqual(first);
  });

  it('a change on one side does not undo one on the other', () => {
    const in3d = move(first, id('a'), 500);
    const both = applySheet(in3d, 's1', { ...sheet, piles: { ...sheet.piles, b: pile(2100, 0) } }, box);
    expect(sheetChanges(both, 's1', find)).toEqual({ piles: { a: pile(500, 0) }, boxes: {}, removed: [] });
    expect(modelSheet(both.items, 's1', find).piles.b!.x).toBe(2100);
  });

  it('additions and deletions go both ways', () => {
    const { a: _, ...rest } = sheet.piles;
    const less = applySheet(first, 's1', { ...sheet, piles: rest }, box);
    expect(less.items.some((i) => i.id === id('a'))).toBe(false);
    const more = {
      ...first,
      items: [...first.items.slice(1), stick('new', 'ru-pile-c30', 3000, { role: 'pile', start: vec(9, 9, 0), end: vec(9, 9, -3000) })],
    };
    const c = sheetChanges(more, 's1', find)!;
    expect([Object.keys(c.piles), c.removed]).toEqual([['3d-new'], ['a']]);
    expect(planItemId('s1', '3d-new')).toBe('new');
  });

  it('keep the height a container was given in 3D', () => {
    const high = { ...first, items: first.items.map((i) => (i.kind === 'box' ? { ...i, size: { ...i.size, z: 2896 } } : i)) };
    const moved = applySheet(high, 's1', { ...sheet, boxes: { k: { ...sheet.boxes.k!, x: 50 } } }, box);
    expect(moved.items.find((i) => i.kind === 'box')).toMatchObject({ origin: { x: 50 }, size: { z: 2896 } });
  });

  it('come back from a file, with hardware and own steel', () => {
    const model: FramingModel = {
      ...first,
      items: [...first.items, { id: 'c', kind: 'part', part: 'bolt-m12', at: vec(1, 2, 3), turn: 3, length: 170 }, stick('t', 'own', 1000)],
      customMaterials: [
        {
          id: 'own',
          kind: 'stick',
          basis: 'custom',
          label: { en: 'Tube', ru: 'Труба' },
          width: 80,
          height: 80,
          profile: { shape: 'tube', wall: 3 },
          substance: 'steel',
          stock: [6000],
        },
      ],
    };
    expect(fromFile(toFile('x', model)).model).toEqual(model);
    const bad = { ...model, customMaterials: [{ ...model.customMaterials[0]!, profile: { shape: 'tube', wall: 50 } }] } as FramingModel;
    expect(() => fromFile(toFile('x', bad))).toThrow();
  });

  it('outlines a part seen from above', () => {
    expect(hull([vec(0, 0, 0), vec(2, 0, 1), vec(1, 1, 0), vec(2, 2, 0), vec(0, 2, 5)])).toHaveLength(4);
  });
});
