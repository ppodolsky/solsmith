import { SOILS } from '@buildkit/physics';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { emptySite } from '@buildkit/norms';
import { dist, unit, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { guideOf } from '../assembly/guide';
import { emptyModel, type FramingModel, type Member } from '../model/model';
import { findMaterial, presetOf } from '../materials/presets';
import { offered } from '../model/swap';
import { BUILDING } from '../script';
import { judge } from '../strength';
import { bestEye, drawing, fixedJoints, jointRows, jointsOf, jointsUnder, placement, type Fixed } from './index';

const PRESETS = ['ru', 'eu', 'uk', 'us', 'ca', 'au'] as const;
type Preset = (typeof PRESETS)[number];
const find = (id: string) => findMaterial(id);
const run = (source: string, preset: Preset): FramingModel =>
  runScript(source, { name: '', model: emptyModel(preset) }, BUILDING, { step: 1 }).state.model;
const ROOFS = ['mono', 'gable', 'canopy'].flatMap((shape) =>
  [10, 20, 45].flatMap((pitch) => [
    `container({ size: "20" }); roof({ shape: "${shape}", pitch: ${pitch} })`,
    `house({ length: 6000, width: 4000, name: "H" }); roof({ on: "H", shape: "${shape}", pitch: ${pitch} })`,
  ]),
);
/** The model, or nothing where the generator says that such a roof cannot be. */
const tried = (source: string, preset: Preset): FramingModel | null => {
  try {
    return run(source, preset);
  } catch {
    return null;
  }
};
const wind = (m: FramingModel, code: 'ru' | 'eu', more: object = {}): readonly Fixed[] => {
  const site = { code, ...emptySite(code), snow: 1.5, wind: code === 'eu' ? 40 : 0.6, ...more };
  return jointsUnder({ ...m, site }, find, judge(m, site, find, offered(m)));
};
const stick = (id: string, role: Member['role'], start: Vec3, end: Vec3, material = 'ru-50x200'): Member => ({ id, kind: 'member', role, material, start, end, roll: 0, cutStart: 0, cutEnd: 0 }); // prettier-ignore
const kinds = (...items: Member[]) => jointsOf({ items }, find).map((j) => j.kind);
const row = (all: readonly Fixed[], kind: string) => jointRows(all).find((r) => r.kind === kind)!;

describe('roofs of every country', () => {
  it.each(PRESETS)(
    'have a place, a picture and a step for every joint: %s',
    (preset) => {
      let built = 0;
      const bad: string[][] = [];
      for (const source of ROOFS) {
        const m = tried(source, preset);
        if (!m) continue;
        built++;
        const all = fixedJoints(
          m,
          find,
          { code: preset === 'us' || preset === 'ca' ? preset : 'eu', grade: 'C24' },
          { rafter: 3, beam: 9, counter: 0.3 },
        );
        expect(guideOf(m, find, all).flatMap((s) => s.joints)).toHaveLength(all.length);
        for (const f of all) {
          const said = [source, f.joint.kind, f.joint.id];
          const { fasteners } = placement(f, find);
          const d = drawing(f, find, bestEye(f, find));
          const numbers = [
            ...fasteners.flatMap((x) => [x.from.x, x.from.y, x.from.z, x.to.x, x.to.y, x.to.z]),
            ...d.sticks.flatMap((s) => s.outline.flat()),
          ];
          if (!numbers.length || !numbers.every(Number.isFinite) || f.state === 'short') bad.push(said);
          // a rafter lies on its beam wherever along it, its end too
          if (f.joint.kind === 'rafter' && f.joint.slanted) bad.push(said);
        }
      }
      expect(bad).toEqual([]);
      expect(built).toBeGreaterThan(10);
    },
    60_000,
  );
});

describe('forces on joints', () => {
  const canopy = run('container({ size: "20" }); roof({ shape: "canopy" })', 'uk');

  it('adds up on a counter-batten what every batten on it pulls with', () => {
    const all = wind(canopy, 'eu');
    const [batten, counter] = [row(all, 'batten').joints[0]!, row(all, 'counter').joints[0]!];
    const crossings = jointsOf(canopy, find).filter((j) => j.kind === 'batten' && j.second!.id === counter.joint.first.id).length;
    expect(crossings).toBeGreaterThan(5);
    expect(counter.force).toBeCloseTo(batten.force! * crossings, 6);
    expect(counter.state).toBe('holds'); // because there are more of them than usual
    expect(counter.fixing.every).toBeLessThan(300);
  });

  it('counts the bolts of straps through the width of the beam, as many as there is room for', () => {
    const { fixing, joints } = row(wind(canopy, 'eu'), 'beam');
    const [f] = joints;
    const beam = find([f!.joint.first, f!.joint.second!].find((m) => m.role !== 'post')!.material)!;
    if (beam.kind !== 'stick') throw new Error('a beam is a stick');
    expect(fixing.length).toBeLessThan(beam.height);
    const bolts = placement(f!, find).fasteners.map((x) => x.from);
    const nearest = Math.min(...bolts.flatMap((p, i) => bolts.slice(i + 1).map((q) => dist(p, q))));
    expect(nearest).toBeGreaterThanOrEqual(4 * fixing.d - 0.01);
    // forty would not fit, and it does not say that they hold
    const many = fixedJoints({ ...canopy, joints: { beam: { count: 40 } } }, find, { code: 'eu', grade: 'C24' }, { beam: 200 });
    expect(row(many, 'beam').joints[0]).toMatchObject({ state: 'weak' });
    expect(row(many, 'beam').fixing.count).toBeLessThan(13);
  });

  it('knows what lifts a pile whether its soil is known or not', () => {
    const m = run('container({ size: "20" }); roof({ shape: "canopy" })', 'ru');
    const force = (more: object) => row(wind(m, 'ru', more), 'pile').joints[0]!.force!;
    expect(force({})).toBeGreaterThan(1);
    expect(force({ soil: SOILS[1], frost: 1.4 })).toBeCloseTo(force({}), 6);
  });

  it('does not share the wind with clamps at the bottom of the container', () => {
    const roof = 'roof({ shape: "gable" })';
    const force = (clamps: string) => row(wind(run(`container({ size: "20"${clamps} }); ${roof}`, 'ru'), 'ru'), 'cleat').joints[0]!.force!;
    expect(force(', clamps: "all"')).toBeGreaterThan(force('') / 2.1);
  });
});

describe('sizes that are typed', () => {
  const house = (joint: string) => run(`house({ length: 6000, width: 4000, name: "H" }); roof({ on: "H" }); ${joint}`, 'ru');

  it('go only to joints made with such a fastener', () => {
    const plates = jointRows(jointsUnder(house('joint("plates", { d: 3.5, length: 90 })'), find)).filter((r) => r.kind === 'plates');
    expect(new Set(plates.map((r) => r.fixing.by))).toEqual(new Set(['nails', 'screws']));
    for (const { fixing } of plates) expect(fixing.length === 90).toBe(fixing.by === 'nails');
  });

  it('are those there are', () => {
    expect(() => house('joint("rafter", { d: 7 })')).toThrow();
    expect(() => house('joint("tie", { by: "bolts", d: 4 })')).toThrow();
    const m = run('container({ size: "20" }); roof({ shape: "gable" }); joint("tie", { by: "bolts", length: 20 })', 'ru');
    expect(row(jointsUnder(m, find), 'tie').joints[0]!.state).toBe('short');
  });
});

describe('sticks drawn by hand', () => {
  const beam = (z: number) => stick('b', 'beam', vec(0, 0, z), vec(4000, 0, z), 'ru-150x150');

  it('are joined whatever they are called', () => {
    const post = stick('p', 'post', vec(1000, 0, 0), vec(1000, 0, 2000), 'ru-150x150');
    expect(kinds(post, stick('r', 'rafter', vec(1000, -500, 2100), vec(1000, 500, 2100)))).toEqual(['other']);
    // a thin beam at the side of a post is screwed to it, and does not break anything
    const side = stick('s', 'beam', vec(0, 100, 1000), vec(3000, 100, 1000));
    const [j] = jointsOf({ items: [post, side] }, find);
    expect([j!.kind, j!.slanted]).toEqual(['other', false]);
    // two rafters at the top of a roof without a ridge board
    const slope = (id: string, y: number) => stick(id, 'rafter', vec(0, y, 0), vec(0, 0, 1000));
    expect(kinds(slope('a', -2000), slope('c', 2000))).toEqual(['other']);
  });

  it('are not joined when they only pass each other', () => {
    const way = unit(vec(1, 1, 1))!;
    const brace = stick('x', 'stick', vec(2000, 190, 0), vec(2000 + 2000 * way.x, 190 + 2000 * way.y, 2000 * way.z));
    expect(kinds(beam(0), brace)).toEqual([]);
  });

  it('may have no length', () => {
    const nothing = stick('n', 'rafter', vec(0, 0, 0), vec(0, 0, 0));
    const m = { ...emptyModel('ru'), items: [beam(0), nothing] };
    expect(guideOf(m, find, jointsUnder(m, find)).length).toBeGreaterThan(0);
  });

  it('are screwed through the sheets under counter-battens', () => {
    const { defaults } = presetOf('ru');
    const m = run(`container({ size: "20" }); roof({ shape: "mono", batten: null, sheathing: "ru-osb-12" })`, 'ru');
    const counters = m.items.filter((i) => i.kind === 'member' && i.role === 'counterBatten');
    if (!defaults || !counters.length) return;
    const joints = jointsUnder(m, find).filter((f) => f.joint.kind === 'counter');
    expect(joints).toHaveLength(counters.length);
    expect(joints[0]!.joint.gap).toBeGreaterThan(10);
    const { from, to } = placement(joints[0]!, find).fasteners[0]!;
    expect(dist(from, to)).toBeGreaterThan(sub(from, to).z);
  });
});
