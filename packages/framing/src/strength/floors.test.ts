import { describe, expect, it } from 'vitest';
import { SP20, SP64, TIMBER } from '@buildkit/norms';
import { emptyModel, vec, type Item, type Panel } from '../index';
import { generateHouse, type HouseSpec } from '../generate/walls';
import { generateRoof } from '../generate/roof';
import { roofOn, usualRoof } from '../generate/start';
import { itemMass } from '../materials/weight';
import { warmHouse } from '../generate/pies';
import { ask, check, codes, deck, finder, judgeAll, need, part, siteOf, stick } from './fixture';
import type { Judged } from './judge';

const find = finder('ru');
const boards = (z: number, x: readonly [number, number], y: readonly [number, number], patch: Partial<Panel> = {}): Panel => ({
  id: `boards-${z}`,
  kind: 'panel',
  role: 'sheathing',
  material: 'ru-osb-22',
  points: [vec(x[0], y[0], z), vec(x[1], y[0], z), vec(x[1], y[1], z), vec(x[0], y[1], z)],
  holes: [],
  ...patch,
});
/** Joists are 2.9 m long under 3 m of floor. */
const MORE = 3 / 2.9;
/** From the end of the rims. */
const AT = [25, 600, 1200, 1800, 2400, 3000, 3600, 4200, 4775];
/** Joists 50 × 200 every 600 mm between two rims, 4.8 by 3 m, on a pile near every corner; its top is 800 mm over the ground. */
const platform = (pile = 'ru-pile-screw-108x4', patch: Partial<Panel> = {}): Item[] => [
  ...[25, 2975].map((y) => stick('joist', 'ru-50x200', vec(0, y, 700), vec(4800, y, 700))),
  ...AT.map((x) => stick('joist', 'ru-50x200', vec(x, 50, 700), vec(x, 2950, 700))),
  boards(800, [0, 4800], [0, 3000], patch),
  ...[75, 4725].flatMap((x) => [75, 2925].map((y) => ({ ...stick('pile', pile, vec(x, y, 600), vec(x, y, -1900)), cap: 250 }))),
];
const floorOf = (all: readonly Judged[], use = 'home') => all.find((x) => x.r.subject === 'floor' && x.r.surface.use === use)!;
const kg = (items: readonly Item[]) => items.reduce((s, i) => s + Object.values(itemMass(i, find)).reduce((a, b) => a + b, 0), 0);
const strong = (shared: boolean, deadShare: number) =>
  // it stands outside: 0.9 of dry wood, SP 64, T 9
  TIMBER.ru.resist({ width: 50, height: 200, shared }, siteOf('ru').timber ?? TIMBER.ru.grades[0]!.id, deadShare, 'live', 'sheltered')!;

describe('a floor on piles', () => {
  const items = platform();
  const got = floorOf(judgeAll('ru', items, { soil: 'gravel' }));
  const { r, v } = got;
  const dead = r.surface.weight.wood;

  it('is judged from its joists down to the soil', () => {
    expect(v!.parts.map((p) => p.kind)).toEqual(['joist', 'rim', 'pile']);
    expect(codes(v)).toEqual([]);
    expect(part(v, 'joist').count).toBe(9);
  });

  it('bends joists and rims as by hand', () => {
    // SP 20: own weight of wood × 1.1, people 1.5 kPa × 1.3; a strip of 0.6 m over 2.9 m, W = 50 × 200² / 6
    const q = 1.1 * dead + 1.3 * 1.5;
    const joist = (q * MORE * 0.6 * 2900 ** 2) / 8 / ((50 * 200 ** 2) / 6);
    expect(check(v, 'joist', 'bending').value).toBeCloseTo(joist, 2);
    expect(check(v, 'joist', 'bending').allowed).toBeCloseTo(strong(true, (1.1 * dead) / q).bending.value, 6);
    // an inner joist brings its strip × 1.5 m to the rim; the outer ones lie on the caps of the piles, 4650 apart
    const ends = [[600, 0.5875], ...[1200, 1800, 2400, 3000, 3600].map((x) => [x, 0.6]), [4200, 0.5875]] as const; // prettier-ignore
    const forces = ends.map(([x, strip]) => ({ at: x! - 75, force: q * strip! * 1.5 * 1000 }));
    const left = forces.reduce((s, e) => s + (e.force * (4650 - e.at)) / 4650, 0);
    const moment = left * 2325 - forces.filter((e) => e.at < 2325).reduce((s, e) => s + e.force * (2325 - e.at), 0);
    expect(check(v, 'rim', 'bending').value).toBeCloseTo(moment / ((50 * 200 ** 2) / 6), 1);
  });

  it('sags and springs as SP 20 says', () => {
    // table Д.1: own weight and 0.35 of the people; 5 q l⁴ / 384 E I, E × 0.9, and × 0.9 for being outside
    const EI = SP64.e.value.mean * SP64.e.value.left * SP64.damp.value.outside * ((50 * 200 ** 3) / 12);
    const sag = (q: number) => (5 * q * MORE * 0.6 * 2900 ** 4) / 384 / EI;
    expect(check(v, 'joist', 'sag').value).toBeCloseTo(2900 / sag(dead + 0.35 * 1.5), 0);
    // a walker weighs on the joist alone
    const shake = check(v, 'joist', 'shake');
    expect(shake.unit).toBe('mm');
    expect(shake.value).toBeCloseTo(sag(dead + 0.35 * 1.5 + SP20.shake.value.people) / MORE, 2);
  });

  it('gives each pile a quarter of it all', () => {
    const own = items.find((i) => i.kind === 'member' && i.role === 'pile')!;
    const all = (1.1 * dead + 1.3 * 1.5) * r.area;
    expect(check(v, 'pile', 'soil').value).toBeCloseTo(all / 4 + (1.1 * kg([own]) * 9.81) / 1000, 1);
  });

  it('says how strong the ends of the joists have to be fastened', () => {
    expect(need(v, 'hangers')!.down).toBeCloseTo((1.1 * dead + 1.3 * 1.5) * 0.6 * 1.5, 2);
    expect(need(v, 'sheet')).toBeUndefined();
  });

  it('asks for the soil, and for what it stands on when nobody drew it', () => {
    const open = floorOf(judgeAll('ru', items)).v;
    expect(open!.wants).toEqual(['soil']);
    expect(ask(open, 'pile')!.count).toBe(4);
    const bare = floorOf(judgeAll('ru', items.filter((i) => i.kind !== 'member' || i.role !== 'pile'), { soil: 'gravel', frost: 1 })).v; // prettier-ignore
    expect(bare!.parts.map((p) => p.kind)).toEqual(['joist']);
    expect(need(bare, 'strip')!.down).toBeCloseTo((1.1 * dead + 1.3 * 1.5) * 1.5 * 1.5, 1); // half the floor per m, the worst place half more
  });

  it('is not sure where a rim has one support only', () => {
    const lame = items.filter((i) => !(i.kind === 'member' && i.role === 'pile' && i.start.x > 4000 && i.start.y < 1000));
    expect(codes(floorOf(judgeAll('ru', lame)).v)).toEqual(['loose']);
  });

  it('has joists that run either way', () => {
    const turn = (p: { x: number; y: number; z: number }) => vec(-p.y, p.x, p.z);
    const turned = items.map((i): Item =>
      i.kind === 'member' ? { ...i, start: turn(i.start), end: turn(i.end) } : { ...(i as Panel), points: (i as Panel).points.map(turn) },
    );
    const other = floorOf(judgeAll('ru', turned, { soil: 'gravel' })).v;
    expect(part(other, 'joist').use).toBeCloseTo(part(v, 'joist').use, 6);
    expect(part(other, 'pile').use).toBeCloseTo(part(v, 'pile').use, 6);
  });
});

describe('floors under other things', () => {
  it('carry what a canopy brings to the same piles, and the canopy knows of the floor', () => {
    const floor = platform();
    const posts = [75, 4725].flatMap((x) => [25, 2975].map((y) => stick('post', 'ru-100x100', vec(x, y, 822), vec(x, y, 3000))));
    const beams = [25, 2975].map((y) => stick('beam', 'ru-100x200', vec(0, y, 3100), vec(4800, y, 3100)));
    const top = [...posts, ...beams, ...deck(3200, [0, 4800], [0, 3000])];
    const site = { soil: 'gravel' } as const;
    const alone = floorOf(judgeAll('ru', floor, site)).v;
    const all = judgeAll('ru', [...floor, ...top], site);
    const [roof, under] = [all.find((x) => x.r.subject === 'canopy')!, floorOf(all)];
    const pressed = (v: Judged['v']) => check(v, 'pile', 'soil').value;
    // the snow leads: 1.4 × 1.8 kPa, and people with 0.9 × 1.3 × 1.5
    const more = roof.report.designs.find((d) => d.kind === 'down')!.value * (roof.r.plan / 4);
    expect(pressed(under.v)).toBeGreaterThan(pressed(alone) + 0.8 * more);
    expect(pressed(under.v)).toBeLessThan(pressed(alone) + 1.2 * more);
    // both look at the same piles
    expect(pressed(roof.v)).toBeCloseTo(pressed(under.v), 6);
  });

  const house = (patch: Partial<HouseSpec> = {}) =>
    generateHouse(
      {
        ...{ origin: vec(0, 0, 500), length: 2400, width: 2400, height: 2500, stud: 'ru-50x150', studSpacing: 600, plate: 'ru-50x150' },
        ...{ topPlates: 2, header: 'ru-50x150', openings: [], sheathing: 'ru-osb-12', insulation: null, joist: 'ru-50x200' },
        ...{ joistSpacing: 600, subfloor: 'ru-osb-22' },
        ...patch,
      },
      find,
      'h',
      'House',
    );

  it('carry the walls and the roof: a pile at each corner of a square house gets a quarter of all of it', () => {
    const { items, group } = house();
    const choice = { ...usualRoof(emptyModel('ru'), find), shape: 'gable' as const, pitch: 25 };
    const roof = generateRoof(roofOn({ key: 'h', name: 'h', footprint: group.footprint! }, choice), find, 'r', 'Roof').items;
    const piles = [75, 2325].flatMap((x) => [75, 2325].map((y) => ({ ...stick('pile', 'ru-pile-screw-108x4', vec(x, y, 500), vec(x, y, -2000)), cap: 250 }))); // prettier-ignore
    const all = judgeAll('ru', [...items, ...roof, ...piles], { soil: 'gravel' });
    const { v } = floorOf(all);
    expect(codes(v)).toEqual([]);
    const on = all.find((x) => x.r.subject === 'roof')!;
    const load = (kind: string) => Math.abs(on.report.loads.find((l) => l.kind === kind)?.value ?? 0);
    const weight = (1.1 * kg([...items, ...roof]) * 9.81) / 1000;
    const people = 1.3 * 1.5 * 2.4 * 2.4;
    const snow = 1.4 * Math.max(load('snow'), load('drift')) * on.r.plan;
    const wind = 1.4 * load('windDown') * on.report.uneven * on.r.plan;
    const by = [
      snow + 0.9 * people + 0.7 * wind,
      people + 0.9 * snow + 0.7 * wind,
      snow + 0.9 * wind + 0.7 * people,
      people + 0.9 * wind + 0.7 * snow,
    ];
    const own = (1.1 * kg(piles.slice(0, 1)) * 9.81) / 1000;
    const quarter = (weight + Math.max(...by)) / 4 + own;
    const { value } = check(v, 'pile', 'soil');
    // a little more: the sole plates are counted with the floor and with the walls
    expect(value / quarter).toBeGreaterThan(0.999);
    expect(value / quarter).toBeLessThan(1.05);
    // and the roof does not ask for a strip under walls that stand on piles
    expect(need(on.v, 'strip')).toBeUndefined();
  });

  it('get a verdict only when the snow on the roof over them is known', () => {
    const { items, group } = house();
    const choice = { ...usualRoof(emptyModel('ru'), find), shape: 'gable' as const, pitch: 25 };
    const roof = generateRoof(roofOn({ key: 'h', name: 'h', footprint: group.footprint! }, choice), find, 'r', 'Roof').items;
    expect(floorOf(judgeAll('ru', [...items, ...roof], { snow: null })).v).toBeNull();
    expect(floorOf(judgeAll('ru', items, { snow: null })).v).not.toBeNull();
  });

  it('lie on a slab with nothing to check', () => {
    const slab = boards(0, [0, 4000], [0, 4000], { role: 'slab', material: 'ru-concrete', thickness: 100 } as Partial<Panel>);
    const all = judgeAll('ru', [slab, boards(100, [0, 4000], [0, 4000], { id: 'floor', role: 'surface' })]);
    expect(floorOf(all)).toMatchObject({ v: null, onSlab: true });
  });
});

describe('ceilings', () => {
  const model = { ...emptyModel('ru'), site: siteOf('ru') };
  const warm = warmHouse(model, find, 'frame', 'none');
  const { items } = generateHouse({ ...warm, origin: vec(0, 0, 0) }, find, 'h', 'House');

  it('carry what is on them and the little that an empty attic gets', () => {
    const { r, v } = floorOf(judgeAll('ru', items), 'loft');
    const dead = r.surface.weight;
    const q = 1.1 * dead.wood + 1.3 * dead.other + 1.3 * 0.7;
    const joist = items.find((i) => i.id === part(v, 'joist').id)!;
    const span = joist.kind === 'member' ? joist.end.y - joist.start.y : 0;
    const strip = Math.max(...r.bearers.map((b) => b.width)) / 1000;
    const more = Math.max(1, (r.plan * 1e6) / r.bearers.reduce((s, b) => s + b.width * span, 0));
    expect(check(v, 'joist', 'bending').value).toBeCloseTo((q * strip * more * span ** 2) / 8 / ((50 * 200 ** 2) / 6), 1);
    expect(v!.parts.some((p) => p.checks.some((c) => c.kind === 'shake'))).toBe(false);
    expect(part(v, 'stud').count).toBeGreaterThan(10);
    expect(v!.state).toBe('go');
  });

  it('get more when things are kept there', () => {
    const lining = new Set(floorOf(judgeAll('ru', items), 'loft').r.ids);
    const used = items.map((i): Item => (i.kind === 'panel' && lining.has(i.id) ? { ...i, use: 'home' } : i));
    const [light, full] = [floorOf(judgeAll('ru', items), 'loft'), floorOf(judgeAll('ru', used))];
    expect(check(full.v, 'joist', 'bending').value).toBeGreaterThan(1.6 * check(light.v, 'joist', 'bending').value);
  });

  it('are the same surface to every code', () => {
    for (const id of ['ru', 'eu', 'us', 'ca'] as const) {
      const site = siteOf(id);
      const own = warmHouse({ ...emptyModel(id), site }, finder(id), 'frame', 'none');
      const all = judgeAll(id, generateHouse({ ...own, origin: vec(0, 0, 0) }, finder(id), 'h', 'House').items);
      expect(floorOf(all, 'loft').v!.state, id).toBe('go');
    }
  });
});
