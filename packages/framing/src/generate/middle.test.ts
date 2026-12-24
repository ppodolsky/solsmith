import { describe, expect, it } from 'vitest';
import { runScript } from '@buildkit/script/run';
import { emptySite } from '@buildkit/norms';
import { guideOf } from '../assembly/guide';
import { jointsUnder } from '../joints';
import { emptyModel, vec, type FramingModel, type Item, type LoadSite, type Member, type Role } from '../index';
import type { BuiltInId } from '../materials/presets';
import { takeoff } from '../order/takeoff';
import { BUILDING } from '../script';
import { finder as finderOf } from '../script/read';
import { offered } from '../model/swap';
import { judge, type Verdict } from '../strength';
import { judgeAll, need, part, stick } from '../strength/fixture';

/** Snow, wind, soil and frost of an ordinary place of every country. */
const PLACES: Readonly<Record<BuiltInId, Partial<LoadSite>>> = {
  ru: { snow: 1.8, wind: 0.23, soil: 'sand', frost: 1.2 },
  eu: { snow: 0.65, wind: 25, soil: 'sand', frost: 0.8 },
  uk: { snow: 0.6, wind: 24, soil: 'firm', frost: 0.45 },
  us: { snow: 1.436, wind: 49.2, soil: 'sand', frost: 0.8 },
  ca: { snow: 2, rain: 0.4, wind: 0.4, soil: 'sand', frost: 1 },
  au: { snow: 0, wind: 40, soil: 'firm', frost: 0 },
};
const COUNTRIES = Object.keys(PLACES) as BuiltInId[];
const codeOf = (id: BuiltInId) => (id === 'uk' || id === 'au' ? 'eu' : id);
const run = (id: BuiltInId, source: string) => {
  const site = { ...emptySite(codeOf(id)), code: codeOf(id), ...PLACES[id] };
  return runScript(source, { name: 'Test', model: { ...emptyModel(id), site } }, BUILDING, { step: 1 });
};
const make = (id: BuiltInId, source: string): FramingModel => run(id, source).state.model;
const house = (o: string) => `const h = house({ name: "House", length: 9000, warm: true, middle: true, safety: null, ${o} })`;
const ROOF = 'roof({ on: h.id, name: "Roof", shape: "gable", pitch: 30, safety: null })';
const withRole = (m: FramingModel, ...roles: Role[]) => m.items.filter((i): i is Member => i.kind === 'member' && roles.includes(i.role));
const tooLong = (m: FramingModel) => takeoff(m, finderOf(m)).oversize.map((id) => m.items.find((i) => i.id === id) as Member);
const judged = (m: FramingModel) => judge(m, m.site!, finderOf(m), offered(m));
const verdictOf = (m: FramingModel, what: string) =>
  judged(m).find(({ r }) => r.subject === what || (r.subject === 'floor' && r.surface.use === what))!.v!;

describe('a house wider than boards reach', () => {
  it.each(COUNTRIES)('is made of boards that are sold, whatever its walls and its foot: %s', (id) => {
    for (const width of [7000, 9000])
      for (const wall of ['frame', 'timber', 'masonry'])
        for (const foot of ['joists', 'swedish', 'finnish']) {
          const m = make(id, `${house(`width: ${width}, wall: "${wall}", foot: "${foot}"`)}; ${ROOF}`);
          const what = `${width} ${wall} ${foot}`;
          expect(tooLong(m), what).toEqual([]);
          expect(m.groups.find((g) => g.name === 'House')!.footprint!.middle, what).toBe(width / 2);
        }
  });

  it('says when even two boards do not reach', () => {
    const wide = (id: BuiltInId) => run(id, `${house('width: 11000, foot: "joists"')}; h`).value as { notes?: readonly string[] };
    expect(JSON.stringify(wide('us'))).toMatch(/tooWide/);
    expect(JSON.stringify(wide('ru'))).not.toMatch(/tooWide/);
  });

  it('has nothing along its middle where boards reach, or when nobody asks', () => {
    const [narrow, asked] = ['', ', middle: true'].map((x) => make('ru', `house({ width: 5000, warm: true, safety: null${x} })`));
    const plain = (m: FramingModel) => m.items.filter((i) => !(i.kind === 'panel' && i.role === 'sheathing')).map(({ id: _, ...i }) => i);
    // but its floor boards are thick enough to walk on
    expect(plain(asked!)).toEqual(plain(narrow!));
    expect(make('ru', 'house({ width: 9000, warm: true, safety: null })').groups[0]!.footprint).not.toHaveProperty('middle');
  });

  it('stands with its girder on a third row of piles, which goes along when it changes', () => {
    const at = (width: number) => `remake("House", { width: ${width} })`;
    const rows = (m: FramingModel) => [...new Set(withRole(m, 'pile').map((p) => Math.round(p.start.y)))].sort((a, b) => a - b);
    const first = `${house('width: 9000, foot: "joists"')}; piles({ under: "House", safety: null })`;
    const m = make('eu', first);
    expect(rows(m)).toHaveLength(3);
    const [front, middle, back] = rows(m) as [number, number, number];
    expect(middle).toBeCloseTo((front + back) / 2, 0);
    const other = make('eu', `${first}; ${at(8000)}`);
    expect(rows(other)).toHaveLength(3);
    expect(rows(other)[2]! - rows(other)[0]!).toBe(back - front - 1000);
    expect(rows(make('eu', `${first}; ${at(5000)}`))).toHaveLength(2);
    // every post stands over a pile
    const heads = withRole(m, 'pile').map((p) => p.start.x);
    for (const post of withRole(m, 'post')) expect(Math.min(...heads.map((x) => Math.abs(x - post.start.x)))).toBeLessThan(150);
  });

  it('holds the rafters together with ties in two pieces, joined for their whole pull', () => {
    const m = make('ru', `${house('width: 9000, foot: "joists"')}; ${ROOF}`);
    const find = finderOf(m);
    const all = judged(m);
    const splices = jointsUnder(m, find, all).filter((j) => j.joint.kind === 'splice');
    const pull = need(all.find((x) => x.r.subject === 'roof')!.v, 'ties')!.down;
    expect(splices.length).toBeGreaterThan(0);
    expect(Math.max(...splices.map((s) => s.force!))).toBeCloseTo(pull, 6);
    for (const s of splices) expect(s.holds!).toBeGreaterThanOrEqual(s.force!);
    // no tie is longer than what is sold, and the pieces of each meet over the middle
    const ends = withRole(m, 'tie').flatMap((t) => [t.start.y, t.end.y]);
    expect(ends.filter((y) => Math.abs(y - 4500) < 1).length).toBeGreaterThanOrEqual(splices.length);
  });

  it('is put together step by step: the girder before the joists, posts before the ceiling', () => {
    const m = make('ru', `${house('width: 9000, foot: "joists"')}; ${ROOF}; piles({ under: "House", safety: null })`);
    const find = finderOf(m);
    const steps = guideOf(m, find, jointsUnder(m, find, judged(m)));
    const facts = (kind: string) => steps.find((s) => s.kind === kind)!.facts;
    expect(facts('floor').girder).toBeGreaterThanOrEqual(1);
    expect(facts('floor').hung).toBeGreaterThan(0);
    expect(facts('ceiling').posts).toBeGreaterThan(1);
    expect(facts('rafters').halved).toBeGreaterThan(0);
    const all = steps.flatMap((s) => s.ids);
    expect(new Set(all).size).toBe(m.items.length);
  });

  it('puts its posts on a rib of the slab, as wide as the soil under it asks for', () => {
    const m = make('eu', house('width: 9000, foot: "swedish"'));
    const v = verdictOf(m, 'loft');
    const rib = need(v, 'rib')!;
    // EN 1997-1 leaves the soil to a table: 200 mm at least
    expect(rib.size).toBeGreaterThanOrEqual(200);
    expect(rib.down).toBeGreaterThan(0);
  });

  it('gets sizes that hold when they are worked out', () => {
    const m = make(
      'eu',
      // so tall a house on piles would not stand in more wind than that
      `site({ wind: 20 }); ${house('width: 9000, foot: "joists"').replace(
        'safety: null',
        'safety: 1',
      )}; ${ROOF.replace('null', '1')}; piles({ under: "House" })`,
    );
    const states = judged(m).flatMap(({ v }) => (v ? [v.state] : []));
    expect(states.length).toBeGreaterThanOrEqual(2);
    expect(new Set(states)).toEqual(new Set(['go']));
    const { nailing } = m.groups.find((g) => g.name === 'House')!.made!.with as { nailing?: number };
    expect(nailing).toBeLessThan(150);
    expect(tooLong(m)).toEqual([]);
  }, 60_000);
});

describe('walls nailed closer than usual', () => {
  const at = (nailing?: number) =>
    make('eu', `house({ length: 6000, width: 5000, sheathing: "eu-osb-12", safety: null${nailing ? `, nailing: ${nailing}` : ''} })`);
  const nails = (m: FramingModel) => takeoff(m, finderOf(m)).fasteners.find((f) => f.id === 'sheetScrews')!.count;

  it('take more nails, and say so in the guide', () => {
    const [usual, close] = [at(), at(75)];
    const area = takeoff(usual, finderOf(usual)).panels.filter((p) => p.material.id === 'eu-osb-12').reduce((s, p) => s + p.netArea, 0); // prettier-ignore
    // 2.4 m of edges on every m² of 1.25 × 2.5 m sheets: 13.3 nails to a metre and not 6.7
    expect(nails(close) - nails(usual)).toBeCloseTo(area * 2.4 * (1000 / 75 - 1000 / 150), -1);
    const walls = (m: FramingModel) => guideOf(m, finderOf(m), []).find((s) => s.kind === 'walls')!.facts;
    // SDPWS T 4.3A: 8d nails, 64 mm long
    expect(walls(usual)).toMatchObject({ edges: 150, nail: 64 });
    expect(walls(close)).toMatchObject({ edges: 75, nail: 64 });
    expect(walls(close)).not.toHaveProperty('twin');
    expect(walls(at(50))).toHaveProperty('twin');
  });

  it('have two studs where sheets meet once nails would split one, and none in each other', () => {
    const studs = (m: FramingModel) => withRole(m, 'stud').filter((i) => Math.abs(i.end.z - i.start.z) > 2000);
    expect(studs(at(75))).toHaveLength(studs(at()).length);
    const twins = studs(at(50));
    expect(twins.length).toBeGreaterThan(studs(at()).length);
    const near = twins.flatMap((a, i) => twins.slice(i + 1).map((b) => Math.hypot(a.start.x - b.start.x, a.start.y - b.start.y)));
    expect(Math.min(...near)).toBeGreaterThanOrEqual(45 - 0.01);
    expect(() => at(40)).toThrow(/nailing/);
  });
});

describe('beams of boards side by side', () => {
  /** A girder of a few 38 mm boards on two posts, joists ending at it from both sides, and their other ends at more like it. */
  const floor = (board: string, plies: number, span: number, wide: number): Item[] => {
    const z = 700;
    const thick = 38 * plies;
    const beams = [0, -1, 1].map((s) => s * (thick + wide));
    const steps = Math.round(span / 300);
    const joists = Array.from({ length: steps + 1 }, (_, i) => (i * span) / steps);
    const [low, high] = [beams[1]! - thick / 2, beams[2]! + thick / 2];
    return [
      ...beams.flatMap((at) =>
        Array.from({ length: plies }, (_, i) => at + (i + 0.5) * 38 - thick / 2).map((y) =>
          stick('beam', board, vec(-45, y, z), vec(span + 45, y, z)),
        ),
      ),
      ...joists.flatMap((x) => [-1, 1].map((s) => stick('joist', board, vec(x, (s * thick) / 2, z), vec(x, s * (thick / 2 + wide), z)))),
      ...beams.flatMap((y) => [0, span].map((x) => stick('post', 'na-6x6', vec(x, y, 0), vec(x, y, z - 92)))),
      {
        ...{ id: 'boards', kind: 'panel', role: 'sheathing', material: 'ca-osb-18', holes: [] },
        points: [vec(-45, low, z + 92), vec(span + 45, low, z + 92), vec(span + 45, high, z + 92), vec(-45, high, z + 92)],
      },
    ];
  };

  /** Bending of the worst of its boards. */
  const girder = (v: Verdict) => part(v, 'rim').checks.find((c) => c.kind === 'bending')!;

  it('are never let go further than the tables of house codes do', () => {
    // SP 31-105-2002, table Б-8, softwood of grade 2 as in NBC 9.23.4.2: how far 3, 4 and 5 boards 38 × 184 reach, m, under joists of 4.2 m
    for (const [plies, span] of [
      [3, 2450],
      [4, 2830],
      [5, 3170],
    ] as const) {
      // prettier-ignore
      const v = judgeAll('ca', floor('na-2x8', plies, span, 4200)).find((x) => x.r.subject === 'floor')!.v!;
      const { use: open, damp } = girder(v);
      // the table is for a house, and rain reaches this bare floor
      expect(damp!.air).toBe('rain');
      const use = open * damp!.is;
      expect(use).toBeGreaterThan(1);
      expect(use).toBeLessThan(1.35);
    }
  });
  it('share what comes to them evenly', () => {
    const of = (plies: number) => girder(judgeAll('ca', floor('na-2x8', plies, 2400, 2400)).find((x) => x.r.subject === 'floor')!.v!);
    // four are 76 mm wider together and weigh more, and have as much more on them
    const ratio = of(2).value / of(4).value;
    expect(ratio).toBeGreaterThan(1.85);
    expect(ratio).toBeLessThan(2);
  });
});
