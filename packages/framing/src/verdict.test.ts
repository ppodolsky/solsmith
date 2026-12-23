import { describe, expect, it } from 'vitest';
import { emptySite, loadsOn, type CodeId } from '@buildkit/norms';
import {
  containerBox,
  emptyModel,
  footprintOf,
  generateHouse,
  generateRoof,
  PRESETS,
  regulated,
  vec,
  verdict,
  type BuiltInId,
  type FramingModel,
  type HouseSpec,
  type Item,
  type LoadSite,
  type Member,
  type RoofSpec,
  type Verdict,
} from './index';

const box = containerBox('c', '20', 'standard', vec(0, 0, 0));
const finder = (id: BuiltInId) => (m: string) => PRESETS[id].materials.find((x) => x.id === m);
const roof = (id: BuiltInId, patch: Partial<RoofSpec> = {}) => {
  const d = PRESETS[id].defaults;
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
    rafter: d.rafter,
    rafterSpacing: d.rafterSpacing,
    rafterRun: 'continuous',
    beam: d.beam,
    post: d.post,
    postSpacing: 2100,
    ridge: d.rafter,
    tie: d.rafter,
    counterBatten: d.counterBatten,
    batten: d.batten,
    battenSpacing: d.battenSpacing,
    sheathing: null,
    membrane: d.membrane,
    insulation: null,
    fascia: d.fascia,
    covering: d.covering,
    mount: { by: 'top', bottom: 0 },
    piles: { material: d.pile, length: 2500, cap: null },
    ...patch,
  };
  return generateRoof(spec, finder(id), 'r', 'Roof').items;
};
const SITES: Readonly<Record<CodeId, Partial<LoadSite>>> = {
  ru: { snow: 1.8, wind: 0.23 },
  eu: { snow: 1.5, wind: 25 },
  us: { snow: 40, wind: 115 },
  ca: { snow: 2, wind: 0.4, rain: 0.4 },
};
const judge = (id: BuiltInId, items: readonly Item[], patch: Partial<LoadSite> = {}): Verdict | null => {
  const code: CodeId = id === 'uk' || id === 'au' ? 'eu' : id;
  const site: LoadSite = { code, ...emptySite(code), ...SITES[code], ...patch };
  const model: FramingModel = { ...emptyModel(id), items };
  const r = regulated(model, finder(id)).find((x) => x.subject === 'roof' || x.subject === 'canopy')!;
  return verdict(r, loadsOn(r.surface, code, site), model, site, finder(id), PRESETS[id].materials);
};
const part = (v: Verdict | null, kind: string) => v!.parts.find((p) => p.kind === kind)!;
const ask = (v: Verdict | null, kind: string) => v!.asks.find((a) => a.kind === kind);
const codes = (v: Verdict | null) => v!.doubts.map((d) => d.code);

describe('verdict on a roof', () => {
  it('follows the load of a canopy on a container down to its piles', () => {
    const v = judge('ru', [box, ...roof('ru')]);
    expect(v!.state).toBe('go');
    expect(codes(v)).toEqual([]);
    expect(v!.parts.map((p) => p.kind)).toEqual(['rafter', 'beam', 'post']);
    // two spans of 2.4 m under 3.17 kPa × 0.55 m: about qL²/8 over the middle beam, W = 333 cm³
    const bending = part(v, 'rafter').checks.find((c) => c.kind === 'bending')!;
    expect(bending.value).toBeGreaterThan(3.2);
    expect(bending.value).toBeLessThan(4);
    expect(bending.allowed).toBeCloseTo(19.5 * 0.66, 5);
    expect(ask(v, 'pile')!.count).toBe(4);
    expect(ask(v, 'box')!.count).toBe(1);
  });

  it('loses no load on the way', () => {
    for (const mount of [
      { by: 'top', bottom: 0 },
      { by: 'posts', bottom: 0 },
    ] as const)
      for (const shape of ['canopy', 'mono', 'gable'] as const) {
        const items = [box, ...roof('eu', { shape, mount, post: 'eu-kvh-140x140' })];
        const model = { ...emptyModel('eu'), items };
        const [r] = regulated(model, finder('eu'));
        const site: LoadSite = { code: 'eu', ...emptySite('eu'), snow: 1.5, wind: 0.01 };
        const report = loadsOn(r!.surface, 'eu', site);
        const v = verdict(r!, report, model, site, finder('eu'), [])!;
        // 'pile' tells the worst one, so add up what the container and the piles can get at most
        const down = report.designs.find((d) => d.kind === 'down')!.value * r!.plan;
        const got = (ask(v, 'box')?.down ?? 0) + (ask(v, 'pile') ? ask(v, 'pile')!.down * ask(v, 'pile')!.count : 0);
        expect(got).toBeGreaterThan(0.97 * down);
        if (shape !== 'canopy' && mount.by === 'top') expect(got).toBeLessThan(1.04 * down);
      }
  });

  it('says no and what would do when the snow is too much', () => {
    const v = judge('ru', [box, ...roof('ru', { rafter: 'ru-50x150', rafterSpacing: 1500 })], { snow: 12 });
    expect(v!.state).toBe('no');
    const bad = part(v, 'rafter');
    expect(bad.use).toBeGreaterThan(1);
    expect(bad.better).toBeTruthy();
    expect(bad.closer).toBeLessThan(1500);
    // the advice holds
    const again = judge('ru', [box, ...roof('ru', { rafter: bad.better!, rafterSpacing: 1500 })], { snow: 12 });
    expect(part(again, 'rafter').use).toBeLessThanOrEqual(1.02);
  });

  it('knows that heavy No. 2 timbers are weak in North America', () => {
    const v = judge('us', [box, ...roof('us')]);
    expect(v!.state).toBe('no');
    expect(part(v, 'beam').use).toBeGreaterThan(1);
    expect(part(judge('us', [box, ...roof('us')], { timber: 'dfl' }), 'beam').use).toBeLessThan(part(v, 'beam').use);
  });

  it('sees a beam whose end has lost its support', () => {
    const items = roof('ru', { mount: { by: 'posts', bottom: 0 }, post: 'ru-150x150' });
    const posts = items.filter((i): i is Member => i.kind === 'member' && i.role === 'post').sort((a, b) => a.start.x - b.start.x);
    const front = Math.max(...posts.map((p) => p.start.y));
    const kept = items.filter((i) => i !== posts.find((p) => p.start.y === front));
    const [all, less] = [judge('ru', [box, ...items]), judge('ru', [box, ...kept])];
    expect(all!.state).toBe('go');
    expect(part(less, 'beam').use).toBeGreaterThan(1.5 * part(all, 'beam').use);
  });

  it('does not judge what it cannot follow', () => {
    const items = roof('ru', { mount: { by: 'posts', bottom: 0 }, post: 'ru-150x150' });
    const none = items.filter((i) => !(i.kind === 'member' && i.role === 'post'));
    expect(judge('ru', [box, ...none])!.state).toBe('unclear');
    expect(codes(judge('ru', [box, ...none]))).toContain('loose');
    const hanging = items.filter((i) => !(i.kind === 'member' && i.role === 'pile'));
    const lifted = hanging.map((i) => (i.kind === 'member' && i.role === 'post' ? { ...i, [i.start.z < i.end.z ? 'start' : 'end']: { ...i.start, z: 700 } } : i)); // prettier-ignore
    expect(codes(judge('ru', [box, ...lifted]))).toContain('floats');
    const bare = items.filter((i) => !(i.kind === 'member' && i.role === 'rafter'));
    expect(codes(judge('ru', [box, ...bare]))).toEqual(['bearers']);
    // steel posts are not in the timber code
    const steel = roof('ru', { mount: null, post: PRESETS.ru.materials.find((m) => m.kind === 'stick' && m.substance === 'steel' && !m.pile)!.id }); // prettier-ignore
    expect(codes(judge('ru', [box, ...steel]))).toContain('material');
  });

  it('wants rafters that lean on each other tied', () => {
    const tied = judge('eu', [box, ...roof('eu', { shape: 'gable' })]);
    expect(tied!.state).toBe('go');
    // q a / (2 tan 10°) for half a roof 1.3 m wide in plan
    expect(ask(tied, 'tie')!.down).toBeGreaterThan(4);
    const loose = judge('eu', [box, ...roof('eu', { shape: 'gable', tie: null })]);
    expect(loose!.state).toBe('no');
    expect(codes(loose)).toContain('spread');
  });

  it('stops at the walls of a house', () => {
    const d = PRESETS.eu.defaults;
    const spec: HouseSpec = {
      origin: vec(0, 0, 0),
      length: 6000,
      width: 4000,
      height: 2500,
      stud: d.stud,
      studSpacing: d.studSpacing,
      plate: d.plate,
      topPlates: 2,
      header: d.header,
      openings: [{ id: 'w', wall: 'front', kind: 'window', offset: 2000, width: 1200, height: 1200, sill: 900 }],
      sheathing: 'eu-osb-12',
      insulation: null,
      joist: null,
      joistSpacing: 600,
      subfloor: null,
    };
    const house = generateHouse(spec, finder('eu'), 'h', 'House');
    const base = house.group.footprint!;
    const on = (patch: Partial<RoofSpec>) => judge('eu', [...house.items, ...roof('eu', { base, mount: null, piles: null, ...patch })]);
    for (const v of [on({ shape: 'gable' }), on({ shape: 'mono' }), on({ shape: 'gable', beam: null, sides: 0 })]) {
      expect(codes(v)).toEqual([]);
      expect(ask(v, 'wall')!.down).toBeGreaterThan(50);
      expect(part(v, 'rafter')).toBeDefined();
    }
    // rafters past the ends of the house have no wall under them, and without beams nothing else either
    const past = on({ shape: 'gable', beam: null });
    expect(past!.doubts).toEqual([{ code: 'loose', ids: expect.any(Array) }]);
    expect(past!.doubts[0]!.ids).toHaveLength(4);
  });

  it('waits for the site', () => {
    expect(judge('ru', [box, ...roof('ru')], { snow: null })).toBeNull();
  });
});
