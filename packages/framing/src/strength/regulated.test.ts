import { describe, expect, it } from 'vitest';
import { loadsOn } from '@buildkit/norms';
import {
  arealMass,
  containerBox,
  emptyModel,
  FileError,
  findMaterial,
  footprintOf,
  fromFile,
  generateHouse,
  generateRoof,
  itemMass,
  regulated,
  subjectOf,
  toFile,
  vec,
  type HouseSpec,
  type Item,
  type Panel,
  type PanelMaterial,
  type RoofSpec,
} from '../index';

const find = (id: string) => findMaterial(id);
const box = containerBox('c', '20', 'standard', vec(0, 0, 300));
const roof = (patch: Partial<RoofSpec> = {}) =>
  generateRoof(
    {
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
    },
    find,
    'r',
    'Roof',
  );
const house = generateHouse(
  {
    origin: vec(0, 0, 0),
    length: 6000,
    width: 4000,
    height: 2500,
    stud: 'ru-50x150',
    studSpacing: 600,
    plate: 'ru-50x150',
    topPlates: 2,
    header: 'ru-50x150',
    openings: [],
    sheathing: 'ru-osb-12',
    insulation: 'ru-wool-150',
    joist: 'ru-50x200',
    joistSpacing: 600,
    subfloor: 'ru-osb-22',
  } satisfies HouseSpec,
  find,
  'h',
  'House',
);
const panel = (id: string, points: [number, number, number][], patch: Partial<Panel> = {}): Panel => ({
  id,
  kind: 'panel',
  role: 'surface',
  material: 'ru-osb-12',
  points: points.map(([x, y, z]) => vec(x, y, z)),
  holes: [],
  ...patch,
});
const rect = (x0: number, x1: number, y0: number, y1: number, z: number): [number, number, number][] => [
  [x0, y0, z],
  [x1, y0, z],
  [x1, y1, z],
  [x0, y1, z],
];
const wall = (id: string, x0: number, x1: number, h: number, patch: Partial<Panel> = {}) =>
  panel(
    id,
    [
      [x0, 0, 0],
      [x1, 0, 0],
      [x1, 0, h],
      [x0, 0, h],
    ],
    patch,
  );
const all = (items: readonly Item[]) => regulated({ items }, find);

describe('what a surface is', () => {
  it('takes a roof in the open for a canopy, and one over walls for a roof', () => {
    expect(all([box, ...roof().items]).map((r) => r.subject)).toEqual(['canopy']);
    const top = roof({ shape: 'gable', pitch: 25, inset: null, base: house.group.footprint! });
    expect(all([...house.items, ...top.items]).map((r) => r.subject)).toEqual(['roof', 'wall', 'floor']);
  });
  it('believes the user', () => {
    const lid = panel('p', rect(0, 3000, 0, 3000, 2500));
    expect(all([lid]).map((r) => r.subject)).toEqual(['floor']);
    expect(all([{ ...lid, is: 'canopy' }]).map((r) => r.subject)).toEqual(['canopy']);
    expect(all([{ ...lid, is: 'none' }])).toEqual([]);
    expect(all([{ ...lid, use: 'balcony' }])[0]!.surface.use).toBe('balcony');
    expect(all([wall('w', 0, 4000, 2000, { is: 'fence' })])[0]!.subject).toBe('fence');
  });
  it('counts layers on each other once, with all their weight', () => {
    const lower = panel('a', rect(0, 3000, 0, 3000, 2500));
    const [r, ...rest] = all([
      lower,
      panel('b', rect(0, 3000, 0, 3000, 2512)),
      panel('m', rect(0, 3000, 0, 3000, 2524), { role: 'membrane', material: 'ru-membrane' }),
    ]);
    expect(rest).toEqual([]);
    expect(r!.area).toBeCloseTo(9);
    expect(r!.surface.weight.wood).toBeCloseTo((2 * 0.012 * 650 * 9.81) / 1000, 4);
    expect(r!.surface.weight.other).toBeGreaterThan(0);
  });
  it('joins sheets side by side, in any order, and keeps apart what stands apart', () => {
    const sheet = (id: string, x: number) => panel(id, rect(x, x + 1250, 0, 2500, 0));
    const joined = all([sheet('a', 0), sheet('c', 2500), sheet('b', 1250)]);
    expect(joined).toHaveLength(1);
    expect(joined[0]!.surface).toMatchObject({ length: 3.75, depth: 2.5 });
    expect(all([sheet('a', 0), sheet('b', 5000)])).toHaveLength(2);
  });
  it('leaves layers to their roof', () => {
    const items = [box, ...roof().items];
    const membrane = items.find((i): i is Panel => i.kind === 'panel' && i.role === 'membrane')!;
    expect(subjectOf(membrane, { items }, find)).toBeNull();
  });
});

describe('a canopy beside a container', () => {
  const [r] = all([box, ...roof().items]);
  it('is measured: slope, plan, height, spacing of the rafters', () => {
    expect(r!.surface.slope).toBeCloseTo(10);
    expect(r!.surface.shape).toBe('mono');
    expect(r!.plan).toBeCloseTo(r!.surface.length * r!.surface.depth, 3);
    expect(r!.surface.length).toBeCloseTo(6.658, 2);
    expect(r!.spacing).toBeCloseTo(550.7, 0);
    expect(r!.surface.blocked).toBe(true);
  });
  it('weighs what lies on the rafters and the rafters, not the posts', () => {
    const { steel, wood } = r!.surface.weight;
    expect(steel).toBeCloseTo((5.5 * 9.81) / 1000, 3);
    const sticks = roof().items.filter((i) => i.kind === 'member' && i.role !== 'post');
    const kg = sticks.reduce((s, i) => s + itemMass(i, find).wood, 0);
    expect(wood * r!.area).toBeCloseTo((kg * 9.81) / 1000, 2);
  });
  it('is shared between the front posts and the container', () => {
    const posts = r!.supports.filter((s) => s.kind === 'post');
    expect(posts).toHaveLength(4);
    expect(r!.supports.reduce((s, x) => s + x.area, 0)).toBeCloseTo(r!.plan);
    // half the span and the eaves, by the distance between posts
    const middle = Math.max(...posts.map((s) => s.area));
    expect(middle).toBeGreaterThan(2.98);
    expect(middle).toBeLessThan(3.3);
    expect(r!.supports.find((s) => s.kind === 'box')!.ids).toEqual(['c']);
  });
});

describe('other roofs', () => {
  it('sees two slopes as one gable, and gives a roof on a container to the container', () => {
    const [r, ...rest] = all([box, ...roof({ shape: 'gable', pitch: 25, inset: null, mount: { by: 'top', bottom: 300 } }).items]);
    expect(rest).toEqual([]);
    expect(r!.surface.shape).toBe('gable');
    expect(r!.surface.depth).toBeGreaterThan(3);
    expect(r!.supports).toHaveLength(1);
    expect(r!.supports[0]).toMatchObject({ kind: 'box' });
  });
  it('stands on long posts with the piles under them', () => {
    const items = roof({ shape: 'mono', inset: null, mount: { by: 'posts', bottom: 300 }, piles: { material: 'ru-pile-c30', length: 2500, cap: 250 } }).items; // prettier-ignore
    const [r] = all([box, ...items]);
    expect(r!.supports.every((s) => s.kind === 'post')).toBe(true);
    const pile = items.find((i) => i.kind === 'member' && i.role === 'pile');
    expect(pile).toBeDefined();
    expect(r!.supports.every((s) => s.ids.length === 2)).toBe(true);
  });
  it('sees a valley', () => {
    const slope = (id: string, y0: number, z0: number, y1: number, z1: number) =>
      panel(id, [[0, y0, z0], [4000, y0, z0], [4000, y1, z1], [0, y1, z1]], { material: 'ru-c21' }); // prettier-ignore
    expect(all([slope('a', 0, 3000, 2000, 2500), slope('b', 2000, 2500, 4000, 3000)])[0]!.surface.shape).toBe('valley');
    expect(all([slope('a', 0, 2500, 2000, 3000), slope('b', 2000, 3000, 4000, 2500)])[0]!.surface.shape).toBe('gable');
  });
  it('gets loads under every code', () => {
    const [r] = all([box, ...roof().items]);
    const site = { snow: 1.5, rain: 0, wind: 0.3, terrain: 'A' };
    expect(loadsOn(r!.surface, 'ru', site).designs.map((d) => d.kind)).toEqual(['down', 'up', 'edge']);
  });
});

describe('weights and files', () => {
  it('weighs surfaces per m²', () => {
    expect(arealMass(find('ru-osb-12') as PanelMaterial)).toBeCloseTo(7.8);
    expect(arealMass(find('ru-steel-4') as PanelMaterial)).toBeCloseTo(31.4);
    expect(arealMass(find('ru-wool-150') as PanelMaterial)).toBeCloseTo(6);
  });
  it('keeps what surfaces are and where they stand in a file', () => {
    const model = {
      ...emptyModel('ru'),
      items: [panel('p', rect(0, 1000, 0, 1000, 0), { is: 'floor', use: 'attic' })],
      site: { code: 'ru', snow: 1.8, rain: null, wind: 0.23, terrain: 'B', place: 'Ярославль' },
    } as const;
    expect(fromFile(toFile('x', model)).model).toEqual(model);
    const broken = (site: object) => () => fromFile(toFile('x', { ...model, site: { ...model.site, ...site } } as never));
    for (const bad of [{ code: 'mars' }, { snow: -1 }, { snow: 1e6 }, { terrain: 'II' }]) expect(broken(bad)).toThrow(FileError);
  });
});
