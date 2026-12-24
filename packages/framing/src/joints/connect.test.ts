import { runScript } from '@buildkit/script/run';
import { emptySite, type CodeId } from '@buildkit/norms';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { describe, expect, it } from 'vitest';
import { JointTrial } from '../design';
import { readJoints } from '../file/file';
import { connectorOf } from '../materials/connectors';
import { findMaterial } from '../materials/presets';
import { emptyModel, type FramingModel, type Member } from '../model/model';
import { offered } from '../model/swap';
import { orderLines } from '../order/order';
import { NO_WORDS } from '../prices';
import { takeoff, withFixings } from '../order/takeoff';
import { BUILDING } from '../script';
import { judge } from '../strength';
import { countFixings, cutoutsFor, fixedJoints, forcesOf, jointsOf, jointsUnder, placement, type Fixed, type JointSpecs } from './index';

const find = (id: string) => findMaterial(id);
const SITES = {
  ru: { snow: 1.5, wind: 0.38 },
  us: { snow: 1.5, wind: 45 },
  eu: { snow: 1.5, wind: 27 },
} as const;
const at = (preset: keyof typeof SITES): FramingModel => ({
  ...emptyModel(preset),
  site: { ...emptySite(preset), code: preset, ...SITES[preset], soil: 'sand', frost: 1 },
});
const run = (source: string, model: FramingModel) => runScript(source, { name: '', model }, BUILDING, { step: 1 });
const judged = (m: FramingModel) => judge(m, m.site!, find, offered(m));
const joined = (m: FramingModel, joints: JointSpecs = {}) => jointsUnder({ ...m, joints }, find, judged(m));
const of = (all: readonly Fixed[], kind: string) => all.filter((f) => f.joint.kind === kind);

const LOW = 'terrace({ width: 4000, length: 6000, height: 250 })';
const MONO = 'container({ size: "20" }); roof({ shape: "mono", mountBy: "posts" })';

let id = 0;
const stick = (role: Member['role'], start: Vec3, end: Vec3, material = 'ru-50x200'): Member => ({
  ...{ id: `s${id++}`, kind: 'member', role, material, start, end, roll: 0, cutStart: 0, cutEnd: 0 },
});
const made = (items: Member[], code: CodeId = 'ru', joints: JointSpecs = {}) =>
  fixedJoints({ items, joints }, find, { code, grade: 'k24' });

describe('joists at the side of a beam', () => {
  it.each(['ru', 'us', 'eu'] as const)('hang in the hanger that fits them, fits the beam and holds: %s', (preset) => {
    const m = run(LOW, at(preset)).state.model;
    const usual = of(joined(m), 'hung');
    expect(usual.length).toBeGreaterThan(10);
    expect(new Set(usual.map((f) => f.state))).toEqual(new Set(['uncounted']));
    for (const f of of(joined(m, { hung: { by: 'connector' } }), 'hung')) {
      const part = connectorOf(f.fixing.part)!;
      const mat = find(f.joint.first.material)!;
      const [wide, tall] = mat.kind === 'stick' ? [mat.width * (f.joint.plies ?? 1), mat.height] : [0, 0];
      expect([f.state, f.fixing.count]).toEqual(['holds', 1]);
      expect(part.wide).toBeGreaterThanOrEqual(wide - 0.5);
      expect(part.wide).toBeLessThanOrEqual(wide + 4);
      expect(part.tall).toBeGreaterThanOrEqual(0.6 * tall - 2);
      expect(part.tall).toBeLessThanOrEqual(tall + 2);
    }
  });

  it('are those with nothing under their end: a rim over the ends of joists that lie is no hanger', () => {
    const beams = [0, 2000].map((y) => stick('beam', vec(-500, y, 0), vec(2000, y, 0)));
    const lying = stick('joist', vec(0, -400, 200), vec(0, 2400, 200));
    const rim = stick('joist', vec(-500, 2425, 200), vec(2000, 2425, 200));
    expect(jointsOf({ items: [...beams, lying, rim] }, find).map((j) => j.kind).sort()).toEqual(['joist', 'joist', 'rim']); // prettier-ignore
    const between = stick('joist', vec(0, 25, 0), vec(0, 1975, 0));
    expect(jointsOf({ items: [...beams, between] }, find).map((j) => j.kind)).toEqual(['hung', 'hung']);
  });

  it('keep what was said of joists before they were a kind of their own', () => {
    const items = [stick('beam', vec(-500, 0, 0), vec(500, 0, 0)), stick('joist', vec(0, 25, 0), vec(0, 2000, 0))];
    expect(made(items, 'ru', { joist: { by: 'screws' } })[0]).toMatchObject({ joint: { kind: 'hung' }, fixing: { by: 'screws' } });
    expect(made(items, 'ru', { joist: { by: 'connector' } })[0]!.fixing.by).toBe('nails');
  });
});

describe('connectors', () => {
  it('hold a post on its pile, whose screws in the end of the wood hold nothing', () => {
    const m = run(MONO, at('ru')).state.model;
    expect(new Set(of(joined(m), 'pile').map((f) => f.state))).toEqual(new Set(['uncounted']));
    const shoes = of(joined(m, { pile: { by: 'connector' } }), 'pile');
    expect(new Set(shoes.map((f) => [f.state, f.fixing.part].join()))).toEqual(new Set(['holds,shoe-150x150-2']));
  });

  it('of a post cap do not go where two beams meet on the post', () => {
    const post = stick('post', vec(0, 0, 0), vec(0, 0, 2000), 'na-6x6');
    const beam = (from: number, to: number) => stick('beam', vec(from, 0, 2070), vec(to, 0, 2070), 'na-6x6');
    const parts = (items: Member[]) => made(items, 'us', { beam: { by: 'connector' } }).map((f) => f.fixing.part ?? f.fixing.by);
    expect(parts([post, beam(-1000, 1000)])).toEqual(['cap-AC6']);
    expect(parts([post, beam(-1000, 0), beam(0, 1000)])).toEqual(['straps', 'straps']);
  });

  it('are bought with every nail they take, and drawn with them', () => {
    const m = run(LOW, at('eu')).state.model;
    const hung = of(joined(m, { hung: { by: 'connector' } }), 'hung');
    const counts = countFixings(hung);
    const nails = hung.reduce((s, f) => s + connectorOf(f.fixing.part)!.nails.count.reduce((p, q) => p + q, 0), 0);
    const rings = counts.filter((c) => c.what === 'ringNail');
    expect(rings.map((c) => [c.d, c.length])).toEqual([[4, 40], [4, 60]]); // prettier-ignore
    expect(rings.reduce((s, c) => s + c.count, 0)).toBe(nails);
    expect(counts.filter((c) => c.what === 'connector').reduce((s, c) => s + c.count, 0)).toBe(hung.length);
    expect(hung.reduce((s, f) => s + placement(f, find).fasteners.length, 0)).toBe(nails);
    const nothing = takeoff({ items: [], settings: m.settings, preset: m.preset }, find);
    const names = orderLines(withFixings(nothing, counts), 'ru', NO_WORDS).map((l) => l.name);
    expect(names.some((n) => n.startsWith('Опора бруса'))).toBe(true);
  });
});

describe('what is sawn', () => {
  /** A rafter whose lower side goes through the top of its beam over the middle of it, as the generators lay them. */
  const roofAt = (pitch: number, wide = 150, out = 400) => {
    const [c, s] = [Math.cos((pitch * Math.PI) / 180), Math.sin((pitch * Math.PI) / 180)];
    const p = (along: number) => vec(0, along * c - 100 * s, along * s + 100 * c);
    const beam = stick('beam', vec(-500, 0, -wide / 2), vec(500, 0, -wide / 2), `ru-${wide}x${wide}`);
    return [beam, stick('rafter', p(-out), p(3000))];
  };

  it('is a level seat over the half of the beam that is down the slope', () => {
    const [f] = made(roofAt(10));
    const { cut } = f!;
    // 75 mm of the beam × sin 10°
    expect(cut!.deep).toBeCloseTo(75 * Math.sin(Math.PI / 18), 6);
    expect([cut!.kind, cut!.isMade, cut!.isOver, f!.state]).toEqual(['seat', true, false, 'usual']);
    const [[of, [cutout]]] = [...cutoutsFor([f!])] as [[string, NonNullable<typeof cut>['sawn'][number]['cutout'][]]];
    expect(of).toBe(f!.joint.first.id);
    expect(cutout!.face).toBe('wide');
    const along = cutout!.outline.map((p) => p[0]);
    // the plumb face of the beam meets the lower side of the rafter 75 mm away on the level
    expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(75 / Math.cos(Math.PI / 18), 6);
    expect(Math.max(...along)).toBeCloseTo(400, 6);
    expect(Math.min(...cutout!.outline.map((p) => p[1]))).toBeCloseTo(-100, 6);
  });

  it('is left out where the code does not let it be so deep, and weak where somebody wants it', () => {
    const steep = roofAt(45); // 53 mm of 200, more than a quarter
    const [f] = made(steep);
    expect(f!.cut).toMatchObject({ isOver: true, isMade: false, most: { value: 50, ref: { doc: 'sp64', clause: '9.18' } } });
    expect([f!.state, cutoutsFor([f!]).size]).toEqual(['usual', 0]);
    const [wanted] = made(steep, 'ru', { rafter: { cut: true } });
    expect([wanted!.state, wanted!.own, cutoutsFor([wanted!]).size]).toEqual(['weak', true, 1]);
    // 3 1/2 in stay
    expect(made(steep, 'us')[0]!.cut!.isMade).toBe(true);
    expect(made(roofAt(10), 'ru', { rafter: { cut: false } })[0]!.cut!.isMade).toBe(false);
  });

  it('is a notch in a post for a beam let into it, and half a lap in each of two that cross at one height', () => {
    const post = stick('post', vec(0, 0, 0), vec(0, 0, 3000), 'ru-150x150');
    const beam = stick('beam', vec(-1000, 60, 2000), vec(1000, 60, 2000), 'ru-50x200');
    const [let_] = made([post, beam]);
    // the beam is 50 thick and stands out by 10 on the far side of a post 75 to its side
    expect(let_!.cut).toMatchObject({ kind: 'notch', isMade: true, sawn: [{ id: post.id }] });
    expect(let_!.cut!.deep).toBeCloseTo(40, 6);
    const crossing = made([stick('stick', vec(-1000, 0, 0), vec(1000, 0, 0)), stick('stick', vec(0, -1000, 40), vec(0, 1000, 40))]);
    expect(crossing[0]!.cut).toMatchObject({ kind: 'lap', deep: 80, isOver: true, isMade: false });
    expect(crossing[0]!.cut!.sawn).toHaveLength(2);
  });
});

describe('the best way', () => {
  it('holds first and costs least after that, with a word why', () => {
    const m = run(MONO, at('ru')).state.model;
    const trial = new JointTrial(m, find, judged(m));
    const rafter = trial.ways('rafter')!;
    expect([rafter.best.by, rafter.isBetter]).toEqual(['screws', false]);
    const pile = trial.ways('pile')!;
    expect([pile.best.by, pile.why, pile.isBetter]).toEqual(['connector', 'only', true]);
    const priced = trial.ways('beam')!;
    expect(priced.best.bad).toBe(0);
    for (const w of priced.ways) if (!w.bad) expect(priced.best.price).toBeLessThanOrEqual(w.price! * 1.05);
  });

  it('is not the weakest one while nobody knows the loads', () => {
    const m = run(MONO, emptyModel('ru')).state.model;
    const trial = new JointTrial(m, find);
    expect(trial.ways('rafter')).toMatchObject({ why: 'known', isBetter: false, best: { by: 'screws' } });
    expect(trial.ways('beam')!.best.by).toBe('straps');
  });

  it('is one command that a history repeats without looking for it again', () => {
    const m = run(LOW, at('us'));
    const best = run('join("all")', m.state.model);
    expect(best.state.model.joints).toEqual({ hung: { by: 'connector' } });
    expect(best.value).toEqual({ hung: { by: 'connector' } });
    expect(best.commands).toEqual([{ do: 'join', args: ['all', { hung: { by: 'connector' } }] }]);
    expect(new Set(of(joined(best.state.model, best.state.model.joints), 'hung').map((f) => f.state))).toEqual(new Set(['holds']));
    expect(run('ways("hung").better', best.state.model).value).toBe(false);
    expect(run('join("all")', best.state.model).value).toEqual({});
  });

  it('comes back from a file, but not with a part that is no part of that joint', () => {
    const joints = { rafter: { by: 'connector', part: 'angle-90', cut: false } };
    expect(readJoints(joints)).toEqual(joints);
    for (const bad of [
      { rafter: { by: 'connector', part: 'hanger-46x137' } },
      { rafter: { by: 'connector', part: 'nothing' } },
      { rafter: { part: 'angle-90' } },
      { rafter: { cut: 1 } },
      { deck: { by: 'connector' } },
    ])
      expect(() => readJoints(bad)).toThrow();
  });
});

describe('a beam at the side of a post', () => {
  const POST = 100;
  /** Boards 50 × 150 beside a post 100 × 100 that goes on above them, `back` and `on` mm to each side of it. */
  const beside = (plies: number, back = 1000, tall = 3000, on = 1000) => [
    stick('post', vec(0, 0, 0), vec(0, 0, tall), 'ru-100x100'),
    ...Array.from({ length: plies }, (_, i) => {
      const y = POST / 2 + 25 + 50 * i;
      return stick('beam', vec(-back, y, 1000), vec(on, y, 1000), 'ru-50x150');
    }),
  ];
  const at = (items: Member[], code: CodeId = 'ru', force?: number, joints: JointSpecs = {}) =>
    of(fixedJoints({ items, joints }, find, { code, grade: code === 'ru' ? 'k24' : code === 'us' ? 'spf' : 'C24' }, force === undefined ? {} : { side: force }), 'side'); // prettier-ignore
  /** M10 through 100 and 100 mm, SP 64 T 18: 3.1 × 1² bends it, across the grain of the beam. */
  const M10 = 0.66 * 0.7 * 3.1;

  it('is one joint of all its boards, and only where the post goes on above it', () => {
    expect([1, 2, 3].map((n) => at(beside(n)).map((f) => f.joint.plies ?? 1))).toEqual([[1], [2], [3]]);
    expect(at(beside(2))[0]!.joint.dir.z).toBeCloseTo(0, 9);
    // a post under it stays a beam on a post, one that ends beside it any two sticks
    expect(at(beside(2, 1000, 1000))).toEqual([]);
    const [post, ...boards] = beside(2);
    const on = boards.map((b) => ({ ...b, start: { ...b.start, y: b.start.y - 100 }, end: { ...b.end, y: b.end.y - 100 } }));
    expect(
      made([{ ...post!, end: vec(0, 0, 925) }, ...on])
        .map((f) => f.joint.kind)
        .sort(),
    ).toEqual(['beam', 'plies']);
  });

  it('takes the greater force of the checks, whichever way it goes', () => {
    const need = { kind: 'sides', down: 4, up: 6 };
    expect(forcesOf([{ v: { needs: [need], parts: [] } }] as unknown as Parameters<typeof forcesOf>[0])).toEqual({ side: 6 });
  });

  it('is bolted right through, in two rows that keep the distances of the codes', () => {
    const [f] = at(beside(2), 'ru', 5);
    // M12 has no room for two rows in 150 mm: 2 × 48 + 84
    expect(f!.fixing).toEqual({ by: 'bolts', d: 10, length: 220, count: 4 });
    expect([f!.state, f!.holds]).toEqual(['holds', expect.closeTo(4 * M10, 6) as number]);
    const { fasteners } = placement(f!, find);
    const spots = [...new Set(fasteners.map(({ from }) => `${Math.round(from.x)} ${Math.round(from.z)}`))].sort();
    expect(spots).toEqual(['-20 1035', '-20 965', '20 1035', '20 965']);
    for (const b of fasteners) expect([b.from.y, b.to.y]).toEqual([expect.closeTo(158, 6), expect.closeTo(-62, 6)]);
    expect(at(beside(2), 'ru', 2)[0]!.fixing.count).toBe(2);
    // more than there is room for: on a block, unless somebody wants bolts
    expect(at(beside(2), 'ru', 7)[0]).toMatchObject({ state: 'holds', fixing: { by: 'block' } });
    expect(at(beside(2), 'ru', 7, { side: { by: 'bolts' } })[0]!.state).toBe('weak');
  });

  it('bears on a block where bolts may not be counted on: at an end of its boards, and in the US by DCA 6', () => {
    const [us] = at(beside(2), 'us', 5);
    expect(us).toMatchObject({ state: 'holds', fixing: { by: 'block' } });
    expect(at(beside(2), 'us', 5, { side: { by: 'bolts' } })[0]).toMatchObject({ state: 'uncounted', ref: { doc: 'dca6' } });
    expect(at(beside(2), 'us')[0]!.ref).toEqual({ doc: 'dca6', clause: 'Post requirements, F 9' });
    // level with the far side of the post: 7 × 10 from the end leaves one column
    const [end] = at(beside(2, POST / 2), 'ru', 5, { side: { by: 'bolts' } });
    expect([end!.fixing.by, end!.fixing.count, end!.state]).toEqual(['bolts', 2, 'weak']);
    expect(placement(end!, find).fasteners.map((b) => Math.round(b.from.x))).toEqual([20, 20]);
    expect(at(beside(2, 20), 'ru', 2)[0]!.fixing.by).toBe('block');
  });

  it('is bought with its bolts and its block, which stands right under the beam', () => {
    const [f] = at(beside(2), 'ru', 7, { side: { by: 'block' } });
    expect(f!.state).toBe('holds');
    // M12: 4.07 kN along the grain × 0.66 are 2.7 of each, in one column
    expect(f!.fixing).toMatchObject({ d: 12, count: 3 });
    expect(f!.block).toEqual({ thick: 100, wide: 100, long: 340 });
    expect(countFixings([f!])).toEqual([
      { what: 'block', d: 100, length: 340, count: 1 },
      { what: 'bolt', d: 12, length: 220, count: 5 },
    ]);
    const { fasteners, plates } = placement(f!, find);
    expect(fasteners).toHaveLength(5);
    expect(plates[0]!.mid.z + plates[0]!.up.z).toBeCloseTo(925, 6);
  });
});
