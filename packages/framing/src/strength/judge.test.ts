import { describe, expect, it } from 'vitest';
import { emptySite, loadsOn } from '@buildkit/norms';
import { emptyModel, generateHouse, generatePiles, PRESETS, regulated, vec } from '../index';
import type { HouseSpec, Item, LoadSite, Member, RoofSpec, Verdict } from '../index';
import { FITTING } from '../materials/iso-container';
import { ask, box, check, codes, finder, judgeOne as judge, need, part, roofItems as roof } from './fixture';
import { judge as judgeAll } from './safety';

describe('verdict on a roof', () => {
  it('follows the load of a canopy on a container down to its piles', () => {
    const v = judge('ru', [box, ...roof('ru')]);
    expect(v!.state).toBe('go');
    expect(codes(v)).toEqual([]);
    expect(v!.parts.map((p) => p.kind)).toEqual(['batten', 'rafter', 'beam', 'post', 'box']);
    // two spans of 2.4 m under 3.17 kPa × 0.55 m: about qL²/8 over the middle beam, W = 333 cm³
    const bending = part(v, 'rafter').checks.find((c) => c.kind === 'bending')!;
    expect(bending.value).toBeGreaterThan(3.2);
    expect(bending.value).toBeLessThan(4);
    // under a roof but not in a heated room: 0.9 of dry wood, SP 64, T 9 and T А.2
    expect(bending.allowed).toBeCloseTo(19.5 * 0.66 * 0.9, 5);
    expect(bending.damp).toEqual({ air: 'sheltered', is: 0.9, dry: 1 });
    expect(ask(v, 'pile')!.count).toBe(4);
    expect(ask(v, 'box')!.count).toBe(1);
  });

  it('follows the load of a raised roof as well, and asks for braces between its posts', () => {
    for (const by of ['top', 'posts'] as const)
      for (const shape of ['canopy', 'mono', 'gable'] as const)
        for (const raise of [100, 1000]) {
          const v = judge('ru', [box, ...roof('ru', { shape, mount: { by, bottom: 0 }, raise })]);
          expect(codes(v), `${shape} ${by} ${raise}`).toEqual([]);
          // by a little it lies on blocks
          if (raise === 1000) expect(need(v, 'braces'), `${shape} ${by}`).toBeDefined();
        }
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
        const v = judgeAll(model, site, finder('eu'), []).find((x) => x.r.id === r!.id)!.v!;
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
    // concrete posts are in neither code here
    const concrete = roof('ru', { mount: null, post: 'ru-pile-c30' });
    expect(codes(judge('ru', [box, ...concrete]))).toContain('material');
  });

  it('wants rafters that lean on each other tied', () => {
    const tied = judge('eu', [box, ...roof('eu', { shape: 'gable' })]);
    expect(tied!.state).toBe('go');
    // q a / (2 tan 10°) for half a roof 1.3 m wide in plan
    expect(need(tied, 'ties')!.down).toBeGreaterThan(4);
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
    const long = (length: number) => {
      const h = generateHouse({ ...spec, length }, finder('eu'), 'h', 'House');
      return [...h.items, ...roof('eu', { base: h.group.footprint!, mount: null, piles: null, shape: 'mono' })];
    };
    for (const v of [on({ shape: 'gable' }), on({ shape: 'mono' }), on({ shape: 'gable', beam: null, sides: 0 })]) {
      expect(codes(v)).toEqual([]);
      expect(ask(v, 'wall')!.down).toBeGreaterThan(50);
      expect(v!.parts.map((p) => p.kind)).toEqual(expect.arrayContaining(['stud', 'wall']));
      expect(part(v, 'wall').use).toBeLessThan(1);
      expect(part(v, 'rafter')).toBeDefined();
    }
    // a joint of the plate stays clear of the end of the wall, and a short end past it is fine
    for (const length of [5800, 6000, 6400, 7000]) expect(codes(judge('eu', long(length)))).toEqual([]);
    // rafters past the ends of the house have no wall under them, and without beams nothing else either
    const past = on({ shape: 'gable', beam: null });
    expect(past!.doubts).toEqual([{ code: 'loose', ids: expect.any(Array) }]);
    expect(past!.doubts[0]!.ids).toHaveLength(4);
  });

  it('checks screw piles in the soil, and frost', () => {
    const items = [box, ...roof('ru')];
    // nobody has looked at the soil: the timber holds, the piles are left open
    expect(ask(judge('ru', items), 'pile')!.count).toBe(4);
    expect(part(judge('ru', items), 'pile')).toBeUndefined();
    expect(judge('ru', items)!.wants).toEqual(['soil']);
    expect(judge('ru', items, { soil: 'firm' })!.wants).toEqual(['frost']);

    const firm = judge('ru', items, { soil: 'firm', frost: 0.3 });
    const pile = part(firm, 'pile');
    expect(firm!.state).toBe('go');
    expect(firm!.wants).toEqual([]);
    expect(firm!.asks).toEqual([]);
    expect(pile.count).toBe(4);
    expect(pile.checks.map((c) => c.kind)).toEqual(['soil', 'pull', 'depth', 'shaft', 'blade', 'apart', 'frost', 'heave']);

    // the frost of Yaroslavl, 1.4 m deep, lifts such a pile by its shaft; not in gravel
    const cold = judge('ru', items, { soil: 'firm', place: 'Ярославль' });
    expect(cold!.state).toBe('no');
    expect(check(cold, 'pile', 'heave').use).toBeGreaterThan(1);
    expect(part(cold, 'pile').more).toBeUndefined();
    expect(judge('ru', items, { soil: 'gravel', place: 'Ярославль' })!.state).toBe('go');

    const bad = judge('ru', items, { soil: 'bad' });
    expect(bad!.state).toBe('unclear');
    expect(codes(bad)).toEqual(['soil']);
    expect(ask(bad, 'pile')!.count).toBe(4);
  });

  it('says which pile would do, and it does', () => {
    const at = (piles: { material: string; length: number }, soil: 'soft' | 'sand' = 'soft') =>
      judge('ru', [box, ...roof('ru', { piles: { ...piles, cap: null } })], { soil, frost: 0, snow: 1.8 });
    const small = { material: 'ru-pile-screw-57x3.5', length: 1500 };
    const v = at(small);
    expect(v!.state).toBe('no');
    const p = part(v, 'pile');
    expect(p.use).toBeGreaterThan(1);
    expect(part(at({ material: p.better!, length: p.betterLength! }), 'pile').use).toBeLessThanOrEqual(1);
    const shallow = part(at({ material: 'ru-pile-screw-108x4', length: 1500 }, 'sand'), 'pile');
    expect(shallow.longer).toBeGreaterThan(1500);
    expect(part(at({ material: 'ru-pile-screw-108x4', length: shallow.longer! }, 'sand'), 'pile').use).toBeLessThanOrEqual(1);
  });

  it('keeps the strength that is wanted on top', () => {
    const at = (margin: number) => judge('ru', [box, ...roof('ru')], { soil: 'firm', frost: 0.3, margin });
    expect(check(at(0.5), 'rafter', 'bending').use / check(at(0), 'rafter', 'bending').use).toBeCloseTo(1.5, 5);
    expect(check(at(0.5), 'pile', 'heave').use).toBeGreaterThan(1.4 * check(at(0), 'pile', 'heave').use);
    expect(need(at(1), 'corner')!.size).toBeGreaterThan(need(at(0), 'corner')!.size!);
  });

  it('checks the piles under a container by what is in it, and asks for that', () => {
    const under = (material: string, length: number): readonly Item[] =>
      generatePiles(
        {
          ...{ material, length, cap: null, columns: 2, rows: 2 },
          ...{ stepX: box.size.x - 2 * FITTING.x, stepY: box.size.y - 2 * FITTING.y },
          origin: vec(box.origin.x + FITTING.x, box.origin.y + FITTING.y, box.origin.z),
        },
        finder('ru'),
        'under',
        'Piles',
      ).items;
    const low = roof('ru', { shape: 'gable', piles: null });
    const on = (piles: readonly Item[], patch: Partial<LoadSite>) =>
      judge('ru', [box, ...low, ...piles], { soil: 'sand', frost: 1, ...patch })!;
    const ofPiles = (v: Verdict) => v.parts.filter((p) => p.kind === 'pile');
    const some = under('ru-pile-screw-108x4', 2500);
    expect(on(some, {}).wants).toEqual(['cargo']);
    expect(ofPiles(on(some, {}))).toEqual([]);
    expect(on([], {}).wants).toEqual([]);
    const [light] = ofPiles(on(some, { cargo: 4 }));
    const [heavy] = ofPiles(on(some, { cargo: 24 }));
    expect(light).toMatchObject({ count: 4 });
    expect(heavy!.use).toBeGreaterThan(light!.use * 2);
    // no footing is asked for where there are piles
    expect(need(on(some, { cargo: 4 }), 'corner')).toBeUndefined();
    expect(need(on([], { cargo: 4 }), 'corner')).toBeDefined();
  });

  it('leaves driven piles to an engineer and sizes footings', () => {
    const driven = judge('ru', [box, ...roof('ru', { piles: { material: 'ru-pile-c30', length: 3000, cap: null } })], {
      soil: 'firm',
      frost: 1,
    });
    expect(ask(driven, 'pile')!.count).toBe(4);
    const ground = (patch: Partial<LoadSite>) => judge('ru', [box, ...roof('ru', { piles: null })], patch);
    expect(ask(ground({}), 'ground')!.count).toBe(4);
    const v = ground({ soil: 'firm', frost: 1.2 });
    expect(v!.asks).toEqual([]);
    const { size, down, deep } = need(v, 'footing')!;
    expect(size! % 50).toBe(0);
    expect(deep).toBe(1200);
    expect(down / (size! / 1000) ** 2).toBeLessThanOrEqual(180 * 0.47);
    // a full container: 30.48 t × 9.81 × 1.2 / 4 and its share of the roof
    expect(need(v, 'corner')!.down).toBeGreaterThan(90);
    expect(need(ground({ soil: 'firm', cargo: 5 }), 'corner')!.down).toBeLessThan(60);
  });

  it('checks steel too, and says what joints need', () => {
    const tube = PRESETS.ru.materials.find(
      (m) => m.kind === 'stick' && m.substance === 'steel' && m.profile?.shape === 'tube' && m.width >= 80,
    )!.id;
    const v = judge('ru', [box, ...roof('ru', { post: tube })]);
    expect(codes(v)).toEqual([]);
    expect(check(v, 'post', 'compression').allowed).toBeGreaterThan(50);
    expect(need(v, 'screws')!.pieces).toBe(2);
    expect(need(v, 'straps')!.pieces).toBeGreaterThan(0);
    expect(need(v, 'sheet')!.size).toBeGreaterThan(300);
  });

  it('waits for the site', () => {
    expect(judge('ru', [box, ...roof('ru')], { snow: null })).toBeNull();
  });
});
