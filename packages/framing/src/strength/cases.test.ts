import { describe, expect, it } from 'vitest';
import { Contacts, follow } from '@buildkit/physics';
import { cornerClamps, generateHouse, PRESETS, vec, type HouseSpec, type Item, type LoadSite, type RoofSpec } from '../index';
import type { Panel } from '../model/model';
import { box, check, codes, cover, deck, finder, judgeAll, judgeOne, need, part, roofItems, siteOf, stick } from './fixture';
import type { CodeId } from '@buildkit/norms';
import { bodiesOf } from './bodies';
import { judge } from './safety';
import { regulated, type Regulated } from './regulated';
import type { Verdict } from './types';

const TOP = box.size.z; // of the container
const find = finder('ru');
/** A kilopascal on it. */
const pressed = ({ id, bearers, spacing }: Regulated) => ({ id, bearers, spacing, q: 1 });

const houseSpec = (patch: Partial<HouseSpec> = {}): HouseSpec => {
  const d = PRESETS.ru.defaults;
  return {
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
    sheathing: 'ru-osb-12',
    insulation: null,
    joist: null,
    joistSpacing: 600,
    subfloor: null,
    ...patch,
  };
};
const house = (patch: Partial<HouseSpec> = {}, roof: Partial<RoofSpec> = {}): Item[] => {
  const h = generateHouse(houseSpec(patch), find, 'h', 'House');
  return [...h.items, ...roofItems('ru', { base: h.group.footprint!, mount: null, piles: null, shape: 'mono', ...roof })];
};
/** Four posts or piles, two beams over them, and a deck. */
const stand = (upright: 'post' | 'pile', x: readonly [number, number] = [0, 4000], beam = 'ru-150x200') => {
  const [material, foot] = upright === 'post' ? (['ru-150x150', 0] as const) : (['ru-pile-screw-108x4', -2000] as const);
  const uprights = [0, 4000].flatMap((px) => [0, 3000].map((y) => stick(upright, material, vec(px, y, foot), vec(px, y, 2000))));
  const beams = [0, 3000].map((y) => stick('beam', beam, vec(x[0], y, 2100), vec(x[1], y, 2100)));
  return { uprights, beams };
};

describe('the load path', () => {
  it('brings to the ground what lies on the roof, whatever carries it', () => {
    const models: Record<string, Item[]> = {
      overhang: [...Object.values(stand('post', [-1500, 5500])).flat(), ...deck(2200, [-1500, 5500], [-800, 3800])],
      canopy: [box, ...roofItems('ru')],
      gable: [box, ...roofItems('ru', { shape: 'gable' })],
      house: house(),
      gableHouse: house({}, { shape: 'gable' }),
    };
    for (const [name, items] of Object.entries(models)) {
      const roofs = regulated({ items }, find).filter((r) => r.subject === 'roof' || r.subject === 'canopy');
      const flow = follow(new Contacts(bodiesOf({ items }, find)), roofs.map(pressed));
      const down = flow.ends.reduce((s, e) => s + e.force, 0) / 1000;
      const rafters = new Map(items.flatMap((i) => (i.kind === 'member' ? [[i.id, i] as const] : [])));
      const carried = roofs.flatMap((r) => r.bearers).reduce((s, b) => {
        const m = rafters.get(b.id)!;
        return s + (b.width * Math.hypot(m.end.x - m.start.x, m.end.y - m.start.y)) / 1e6;
      }, 0); // prettier-ignore
      expect(flow.unclear, name).toEqual([]);
      expect(down / carried, name).toBeCloseTo(1, 3);
    }
  });

  it('checks level rafters that only reach across a container', () => {
    const items = [box, ...deck(TOP, [0, box.size.x], [0, box.size.y], 'ru-50x100')];
    const v = judgeOne('ru', items);
    expect(codes(v)).toEqual([]);
    expect(check(v, 'rafter', 'bending').use).toBeGreaterThan(0.5);
    // lying along a rail there is nothing to bend
    const rail = stick('beam', 'ru-100x150', vec(0, 50, TOP + 75), vec(box.size.x, 50, TOP + 75));
    const contacts = new Contacts(bodiesOf({ items: [box, rail] }, find));
    expect(contacts.bed(contacts.bar(rail.id)!)).toEqual({ on: 'box', id: box.id });
  });

  it('adds up two roofs that lie on the same beams', () => {
    const { uprights, beams } = stand('post');
    const one = deck(2200, [0, 1800], [0, 3000]);
    const two = deck(2200, [2400, 4000], [0, 3000]).map((i) => ({ ...i, group: 'two' }));
    const alone = judgeOne('ru', [...uprights, ...beams, ...one]);
    const all = judgeAll('ru', [...uprights, ...beams, ...one, ...two]).filter((x) => x.r.subject === 'canopy');
    expect(all).toHaveLength(2);
    expect(all.map((x) => [!!x.v, x.withRoof])).toEqual([
      [true, false],
      [false, true],
    ]);
    const both = all[0]!.v;
    expect(check(both, 'beam', 'bending').use).toBeGreaterThan(1.4 * check(alone, 'beam', 'bending').use);
    expect(part(both, 'rafter').count).toBe(8);
    expect(need(both, 'braces')!.down).toBeGreaterThan(1.6 * need(alone, 'braces')!.down);
  });

  it('holds down a support that a long overhang lifts', () => {
    const { uprights, beams } = stand('pile', [-400, 6500]);
    const items = [...uprights, ...beams, ...deck(2200, [4600, 6500], [0, 3000])];
    const v = judgeOne('ru', items, { soil: 'gravel' });
    // the snow at the end of the beams turns them over the second pair of piles
    expect(check(v, 'pile', 'pull').value).toBeGreaterThan(2);
    expect(need(v, 'straps')!.up).toBeGreaterThan(check(v, 'pile', 'pull').value);
  });

  it('leaves open a post in the middle of the roof of a container', () => {
    const at = (y: number) => {
      const posts = [500, 5500].flatMap((x) => [50, y].map((py) => stick('post', 'ru-100x100', vec(x, py, TOP), vec(x, py, TOP + 600))));
      const beams = [50, y].map((py) => stick('beam', 'ru-100x200', vec(400, py, TOP + 700), vec(5600, py, TOP + 700)));
      return codes(judgeOne('ru', [box, ...posts, ...beams, ...deck(TOP + 800, [400, 5600], [0, y + 50])]));
    };
    expect(at(1200)).toContain('roofSheet');
    expect(at(2390)).toEqual([]);
  });
});

describe('rafters that lean on each other', () => {
  const at = (raise: number) => {
    const slope = 0.6;
    const top = 2000 * slope;
    const posts = [0, 4000].flatMap((y) => [0, 2400].map((x) => stick('post', 'ru-150x150', vec(x, y, 0), vec(x, y, 1900))));
    const beams = [0, 4000].map((y) => stick('beam', 'ru-150x200', vec(0, y, 2000), vec(2400, y, 2000)));
    const low = 2100 + 100 / Math.cos(Math.atan(slope));
    const rafters = [0, 600, 1200, 1800, 2400].flatMap((x) => [
      stick('rafter', 'ru-50x200', vec(x, 0, low), vec(x, 2000, low + top)),
      stick('rafter', 'ru-50x200', vec(x, 4000, low), vec(x, 2000, low + top)),
      stick('tie', 'ru-50x150', vec(x + 50, raise * 2000, low + raise * top), vec(x + 50, 4000 - raise * 2000, low + raise * top)),
    ]);
    const sheets = [0, 4000].map((y) => cover([vec(0, y, low + 130), vec(2400, y, low + 130), vec(2400, 2000, low + 130 + top), vec(0, 2000, low + 130 + top)], 'g')); // prettier-ignore
    return [...posts, ...beams, ...rafters, ...sheets];
  };
  it('pull harder at a tie that sits higher, and bend more', () => {
    const [low, high] = [judgeOne('ru', at(0)), judgeOne('ru', at(0.3))];
    expect(codes(low)).toEqual([]);
    expect(codes(high)).toEqual([]);
    expect(need(high, 'ties')!.down / need(low, 'ties')!.down).toBeCloseTo(1 / 0.7, 1);
    // q a² / 8 with the tie at the foot, q a² t (1 − t/2) with it at t: 0.125 and 0.255
    const ratio = check(high, 'rafter', 'bending').value / check(low, 'rafter', 'bending').value;
    expect(ratio).toBeGreaterThan(0.255 / 0.125);
    expect(ratio).toBeLessThan(2.4);
    expect(codes(judgeOne('ru', at(0.5)))).toContain('highTie');
  });

  it('give their beams all of the weight, the part of the ridge too', () => {
    const items = at(0);
    const [r] = regulated({ items }, find);
    const flow = follow(new Contacts(bodiesOf({ items }, find)), [pressed(r!)]);
    const middle = flow.meetings.filter((m) => m.kind === 'rafter').map((m) => m.force);
    expect(Math.max(...middle)).toBeCloseTo(600 * 2, 0); // 0.6 m × 2 m × 1 kPa, N
  });
});

describe('walls', () => {
  it('have to be sheathed on two sides each way, with boards that are thick enough', () => {
    expect(codes(judgeOne('ru', house()))).toEqual([]);
    const items = house();
    const boards = (keep: (p: Panel) => boolean) => items.filter((i) => i.kind !== 'panel' || i.role !== 'sheathing' || keep(i));
    const gable = (p: Panel) => Math.max(...p.points.map((q) => q.x)) - Math.min(...p.points.map((q) => q.x)) < 100;
    expect(
      codes(
        judgeOne(
          'ru',
          boards((p) => !gable(p)),
        ),
      ),
    ).toContain('openSide');
    // the decking of the roof stiffens no wall
    const bare = house({ sheathing: null }, { sheathing: 'ru-osb-12' });
    expect(codes(judgeOne('ru', bare))).toContain('openSide');
    const thin = items.map((i) => (i.kind === 'panel' && i.role === 'sheathing' ? { ...i, material: 'ru-steel-3' } : i));
    expect(codes(judgeOne('ru', thin))).toContain('openSide');
  });

  it('hold less where openings leave narrow pieces', () => {
    const doors = [600, 1900, 3200, 4500].map((offset, i) => ({ id: `d${i}`, wall: 'front', kind: 'door', offset, width: 900, height: 2000, sill: 0 }) as const); // prettier-ignore
    const [whole, cut] = [judgeOne('ru', house({ openings: [] })), judgeOne('ru', house({ openings: [...doors] }))];
    // 6 m of wall against two ends 0.6 m long, too narrow to count
    expect(codes(whole)).toEqual([]);
    expect(codes(cut)).toContain('openSide');
  });

  it('are pushed over harder by more wind, and so are their studs', () => {
    const at = (wind: number) => judgeOne('ru', house(), { wind });
    const [calm, windy] = [at(0.17), at(0.6)];
    expect(check(windy, 'wall', 'rack').use / check(calm, 'wall', 'rack').use).toBeCloseTo(0.6 / 0.17, 0);
    expect(check(windy, 'stud', 'bending').value).toBeGreaterThan(2.5 * check(calm, 'stud', 'bending').value);
  });

  it('hold what nails at the edges of their sheets do, by the nails and the code', () => {
    const racks = (nailing: number | undefined, code: CodeId = 'ru') => {
      const items = house({ openings: [], ...(nailing && { nailing }) });
      return judge({ items }, siteOf(code), find, PRESETS.ru.materials).find((x) => x.r.subject === 'roof')!.v!;
    };
    const holds = (v: Verdict) => check(v, 'wall', 'rack').allowed;
    // SDPWS T 4.3A, 7/16 in, 8d: 670, 980, 1260 and 1640 lb/ft break it, times 0.8 and 0.92 for spruce
    const PLF = 0.0145939; // kN/m
    [150, 100, 75, 50].forEach((nails, i) =>
      expect(holds(racks(nails, 'us'))).toBeCloseTo([670, 980, 1260, 1640][i]! * 0.8 * 0.92 * PLF, 2),
    );
    expect(holds(racks(undefined, 'us'))).toBe(holds(racks(150, 'us')));
    // between two steps it is the wider one that is known
    expect(holds(racks(90))).toBe(holds(racks(100)));

    // EN 1995-1-1, 9.2.4.2, method A, with 8.2.2 for a 3.3 × 64 nail through 12 mm of OSB into C24, without the rope effect
    const [d, t] = [3.3, 12];
    const [fh1, fh2, My] = [65 * d ** -0.7 * t ** 0.1, 0.082 * 350 * d ** -0.3, 0.3 * 600 * d ** 2.6];
    const beta = fh2 / fh1;
    const Fv =
      ((1.05 * fh1 * t * d) / (2 + beta)) * (Math.sqrt(2 * beta * (1 + beta) + (4 * beta * (2 + beta) * My) / (fh1 * d * t * t)) - beta);
    expect(Fv).toBeCloseTo(701, -1); // N, the least of (8.6)
    const en = (nails: number) => (((Fv * 1.1) / 1.3) * 1.2) / nails; // kN/m; wind for a moment, 1.2 by 9.2.4.2 (5)
    for (const nails of [150, 100, 75, 50]) expect(holds(racks(nails, 'eu')) / en(nails)).toBeLessThan(1.03);
    expect(holds(racks(150, 'eu')) / en(150)).toBeGreaterThan(0.95);
  });

  it('say which nails would do, and what their ends have to hold', () => {
    const at = (nailing: number) => judgeOne('ru', house({ nailing }), { wind: 1.5 });
    const weak = at(150);
    const { use, closer } = part(weak, 'wall');
    expect(use).toBeGreaterThan(1);
    expect(part(at(closer!), 'wall').use).toBeLessThanOrEqual(1);
    const next = { 100: 150, 75: 100, 50: 75 }[closer as 50 | 75 | 100];
    expect(part(at(next), 'wall').use).toBeGreaterThan(1);
    // nothing does when the wind is much stronger still
    expect(part(judgeOne('ru', house(), { wind: 5 }), 'wall').closer).toBeUndefined();
    // SDPWS (4.3-7) with whole pieces of wall: T = v h, from the sole plate to the top one
    const ends = need(weak, 'wallEnds')!;
    expect(ends.down).toBeCloseTo(check(weak, 'wall', 'rack').value, 6);
    expect(ends.up / ends.down).toBeGreaterThan(2.4);
    expect(ends.up / ends.down).toBeLessThan(2.5);
  });

  it('carry the roof on their studs and headers', () => {
    const at = (snow: number) => judgeOne('ru', house(), { snow });
    const [little, much] = [at(0.5), at(4)];
    expect(part(much, 'stud').checks.some((c) => c.kind === 'compression' || c.kind === 'bending')).toBe(true);
    expect(check(much, 'stud', 'crushing').use).toBeGreaterThan(3 * check(little, 'stud', 'crushing').use);
    expect(check(much, 'beam', 'bending').use).toBeGreaterThan(3 * check(little, 'beam', 'bending').use);
  });

  it('are checked when they are low, and left open without studs', () => {
    expect(part(judgeOne('ru', house({ height: 1300, openings: [] })), 'stud').span).toBeLessThan(1300);
    const none = house().filter((i) => !(i.kind === 'member' && i.role === 'stud' && i.start.y > 3000));
    expect(codes(judgeOne('ru', none)).length).toBeGreaterThan(0);
  });
});

describe('a valley', () => {
  it('leaves the verdict open: the snow in it is not counted', () => {
    const posts = [0, 2000, 4000].flatMap((y) => [0, 2400].map((x) => stick('post', 'ru-150x150', vec(x, y, 0), vec(x, y, y === 2000 ? 1900 : 2300)))); // prettier-ignore
    const beams = [0, 2000, 4000].map((y) =>
      stick('beam', 'ru-150x200', vec(-100, y, y === 2000 ? 2000 : 2400), vec(2500, y, y === 2000 ? 2000 : 2400)),
    );
    const h = 100 * Math.hypot(1, 0.2);
    const rafters = [0, 600, 1200, 1800, 2400].flatMap((x) => [0, 4000].map((y) => stick('rafter', 'ru-50x200', vec(x + (y ? 50 : 0), y, 2500 + h), vec(x + (y ? 50 : 0), 2000, 2100 + h)))); // prettier-ignore
    const sheets = [0, 4000].map((y) =>
      cover([vec(0, y, 2640 + h), vec(2400, y, 2640 + h), vec(2400, 2000, 2240 + h), vec(0, 2000, 2240 + h)], 'g'),
    );
    const [x] = judgeAll('ru', [...posts, ...beams, ...rafters, ...sheets]).filter((j) => j.v);
    expect(x!.r.surface.shape).toBe('valley');
    expect(codes(x!.v)).toEqual(['valley']);
  });
});

describe('what stands under it', () => {
  it('is never passed over in peat', () => {
    const { uprights, beams } = stand('post');
    const items = [...uprights, ...beams, ...deck(2200, [0, 4000], [0, 3000])];
    const bad: Partial<LoadSite> = { soil: 'bad' };
    expect(codes(judgeOne('ru', items, bad))).toContain('soil');
    expect(codes(judgeOne('ru', house(), bad))).toContain('soil');
    expect(judgeOne('ru', items, { soil: 'firm', frost: 1 })!.state).toBe('go');
  });

  it('is told to hold a roof on a container down, clamps or not', () => {
    const items = roofItems('ru', { mount: null, piles: null, shape: 'mono', beam: 'ru-100x150' });
    const v = judgeOne('ru', [box, ...items], { wind: 0.6 });
    expect(need(v, 'anchor')!.up).toBeGreaterThan(5);
    const clamped = judgeOne('ru', [box, ...items, ...cornerClamps(box, 'top', 'k', 'Clamps').items], { wind: 0.6 });
    expect(need(clamped, 'anchor')).toBeUndefined();
    const { up, pieces } = need(clamped, 'clamps')!;
    expect(up).toBeCloseTo((need(v, 'anchor')!.up / pieces!) * 1.5, 5);
  });

  it('is pushed from the side by the wind', () => {
    const { uprights, beams } = stand('pile');
    const items = [...uprights, ...beams, ...deck(2200, [0, 4000], [0, 3000])];
    const at = (wind: number) => judgeOne('ru', items, { soil: 'sand', frost: 0.5, wind });
    expect(check(at(0.6), 'pile', 'side').value / check(at(0.3), 'pile', 'side').value).toBeCloseTo(2, 1);
    const onPosts = [...Object.values(stand('post')).flat(), ...deck(2200, [0, 4000], [0, 3000])];
    const brace = (wind: number) => need(judgeOne('ru', onPosts, { wind }), 'braces')!.down;
    expect(brace(0.6) / brace(0.3)).toBeCloseTo(2, 1);
    const on = judgeOne('ru', [box, ...roofItems('ru', { shape: 'mono', piles: null })], { wind: 0.6 });
    expect(check(on, 'box', 'sway').value).toBeGreaterThan(1);
    // a full one weighs 30.48 t: a quarter of that on every corner, and 1.5 of an even share of the roof
    expect(check(on, 'box', 'corner').value).toBeCloseTo((30.48 * 9.81) / 4 + (check(on, 'box', 'wall').value * 6.058 * 1.5) / 4, 0);
  });

  it('crushes wood under steel beams as well', () => {
    const { uprights, beams } = stand('post');
    const steel = deck(2200, [0, 4000], [0, 3000], 'ru-beam-20Б1', 4000);
    const v = judgeOne('ru', [...uprights, ...beams, ...steel]);
    expect(check(v, 'beam', 'crushing').use).toBeGreaterThan(0);
  });

  it('stands on the ground where the ground is', () => {
    const { uprights, beams } = stand('pile');
    const items = [...uprights, ...beams, ...deck(2200, [0, 4000], [0, 3000])];
    const land = (level: number) => ({ name: 'a', step: 20_000, columns: 2, rows: 2, levels: [level, level, level, level], at: { x: 10_000, y: 10_000 }, turn: 0, zero: 0 }); // prettier-ignore
    const at = (level: number) => judgeAll('ru', items, { soil: 'firm', frost: 0.5 }, land(level)).find((x) => x.r.subject === 'canopy')!;
    // half a metre lower: the blade is less deep, the pile longer above it, the roof higher in the wind
    expect(part(at(0).v, 'pile').span - part(at(-500).v, 'pile').span).toBeCloseTo(500, 3);
    expect(check(at(-500).v, 'pile', 'side').allowed).toBeLessThan(check(at(0).v, 'pile', 'side').allowed);
    expect(at(-500).r.surface.top - at(0).r.surface.top).toBeCloseTo(0.5, 5);
  });
});
