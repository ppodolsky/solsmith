import { boltPasses, screwHolds, SCREWS } from '@buildkit/norms';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { dist, dot, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { memberFrame } from '../model/geometry';
import { emptyModel, type FramingModel, type Member } from '../model/model';
import { findMaterial } from '../materials/presets';
import { BUILDING } from '../script';
import {
  countFixings,
  drawing,
  bestEye,
  fixedJoints,
  jointRows,
  jointsOf,
  jointsUnder,
  placement,
  placementSolid,
  type Fixed,
} from './index';

type Preset = 'ru' | 'us' | 'ca' | 'eu';
const find = (id: string) => findMaterial(id);
const run = (source: string, preset: Preset = 'ru'): FramingModel =>
  runScript(source, { name: '', model: emptyModel(preset) }, BUILDING, { step: 1 }).state.model;
const GABLE = run('container({ size: "20" }); roof({ shape: "gable" })');
const HOUSE = run('house({ length: 6000, width: 4000, name: "House" }); roof({ on: "House" })', 'us');
const row = (all: readonly Fixed[], kind: string) => jointRows(all).filter((r) => r.kind === kind);

const stick = (id: string, role: Member['role'], from: Vec3, to: Vec3, material = 'ru-50x200'): Member => ({
  id,
  kind: 'member',
  role,
  material,
  start: from,
  end: to,
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
});
const kinds = (...items: Member[]) => jointsOf({ items }, find).map((j) => [j.kind, j.first.id, j.second?.id]);

describe('where sticks meet', () => {
  it('is found from what touches', () => {
    const beam = stick('b', 'beam', vec(0, 0, 0), vec(4000, 0, 0), 'ru-150x150');
    const over = stick('r', 'rafter', vec(1000, -500, 175), vec(1000, 500, 175));
    expect(kinds(beam, over)).toEqual([['rafter', 'r', 'b']]);
    // 10 mm clear of it, or past its end
    expect(kinds(beam, { ...over, start: vec(1000, -500, 185), end: vec(1000, 500, 185) })).toEqual([]);
    expect(kinds(beam, { ...over, start: vec(4030, -500, 175), end: vec(4030, 500, 175) })).toEqual([]);
    const [j] = jointsOf({ items: [beam, over] }, find);
    expect(j!.at).toEqual(vec(1000, 0, 75));
    expect(j!.dir.z).toBeCloseTo(-1);
  });

  it('leaves out ends that only follow each other, and sees steel for what it is', () => {
    const [a, b] = [vec(0, 0, 0), vec(2000, 0, 0)];
    expect(kinds(stick('a', 'beam', a, b), stick('c', 'beam', b, vec(4000, 0, 0)))).toEqual([]);
    const post = stick('p', 'post', vec(1000, 0, -2075), vec(1000, 0, -75), 'ru-150x150');
    expect(kinds(stick('s', 'beam', a, b, 'ru-beam-20Б1'), { ...post, end: vec(1000, 0, -100) })).toEqual([['steel', 's', 'p']]);
  });

  it('names every joint of a roof and of a house', () => {
    const names = (m: FramingModel) => [...new Set(jointsOf(m, find).map((j) => j.kind))].sort();
    expect(names(GABLE)).toEqual(['batten', 'cleat', 'counter', 'fascia', 'other', 'rafter', 'ridge', 'tie']);
    expect(names(HOUSE)).toEqual(['batten', 'beam', 'counter', 'fascia', 'header', 'pile', 'plates', 'rafter', 'sole', 'stud', 'studs']);
  });
});

describe('what fastens them', () => {
  it('is what the code for houses says', () => {
    const of = (preset: Preset) => {
      const studs = row(jointsUnder(run('house({ length: 6000, width: 4000 })', preset), find), 'stud')[0]!;
      return { ...studs.fixing, ref: studs.joints[0]!.ref!.doc };
    };
    expect(of('ru')).toMatchObject({ by: 'nails', length: 80, count: 2, ref: 'sp31' });
    expect(of('ca')).toMatchObject({ by: 'nails', length: 82, d: 3.66, count: 2, ref: 'nbc9' });
    expect(of('us')).toMatchObject({ by: 'nails', length: 89, count: 2, ref: 'irc' });
    expect(of('eu').ref).toBe('nbc9');
  });

  it('grows with the wind that lifts the roof', () => {
    const at = (rafter: number) => row(fixedJoints(GABLE, find, { code: 'ru', grade: 'k24' }, { rafter }), 'rafter')[0]!;
    const one = screwHolds('ru', 'k24', SCREWS.frame).value;
    expect(at(0).fixing).toMatchObject({ by: 'screws', d: 8, length: 280, count: 2 });
    expect(at(0).joints[0]!.state).toBe('usual');
    expect(at(one * 3.5).fixing.count).toBe(4);
    expect(at(one * 3.5).joints[0]).toMatchObject({ state: 'holds', force: one * 3.5 });
  });

  it('is what the user wants, and says when that is too little', () => {
    const with_ = (script: string) => {
      const m = run(`container({ size: "20" }); roof({ shape: "gable" }); ${script}`);
      return row(fixedJoints(m, find, { code: 'ru', grade: 'k24' }, { rafter: 6 }), 'rafter')[0]!;
    };
    expect(with_('joint("rafter", { count: 1 })').joints[0]).toMatchObject({ state: 'weak', own: true });
    // too short to reach the beam through a rafter 200 high
    expect(with_('joint("rafter", { length: 200, count: 9 })').joints[0]).toMatchObject({ state: 'short', holds: 0 });
    // codes give slanted nails nothing against lifting
    expect(with_('joint("rafter", { by: "nails" })').joints[0]).toMatchObject({ state: 'uncounted', holds: null });
    expect(with_('joint("rafter", { count: 1 }); joint("rafter", null)').joints[0]).toMatchObject({ state: 'holds', own: false });
    expect(() => with_('joint("rafter", { by: "straps" })')).toThrow('"screws", "nails"');
    expect(() => with_('joint("rafter", { count: 0 })')).toThrow('out of range');
  });

  it('counts bolts of a tie by the sides they go through', () => {
    const tie = row(fixedJoints(GABLE, find, { code: 'ru', grade: 'k24' }, { tie: 5 }), 'tie')[0]!;
    const one = boltPasses(50, 50).value;
    expect(tie.fixing).toMatchObject({ by: 'bolts', d: 12, count: Math.ceil(5 / one) });
  });

  it('goes to the order piece by piece', () => {
    const all = jointsUnder(GABLE, find);
    const rafters = row(all, 'rafter')[0]!;
    expect(countFixings(all).find((f) => f.length === 280)).toEqual({ what: 'screw', d: 8, length: 280, count: 2 * rafters.joints.length });
    // two straps to a joint, and as many bolts in the beam as in the post
    const beams = row(jointsUnder(HOUSE, find), 'beam').filter((r) => r.fixing.by === 'straps');
    const joints = beams.reduce((s, r) => s + r.joints.length, 0);
    const count = countFixings(jointsUnder(HOUSE, find));
    expect(count.find((f) => f.what === 'strap')!.count).toBe(2 * joints);
    expect(count.find((f) => f.what === 'bolt')!.count).toBe(4 * joints);
  });
});

/** How far a point is outside of a stick, mm; 0 inside. */
const outside = (m: Member, p: Vec3): number => {
  const f = memberFrame(m);
  const mat = find(m.material)!;
  if (mat.kind !== 'stick') return Infinity;
  const d = sub(p, m.start);
  const along = dot(d, f.dir);
  const past = Math.max(0, -along, along - dist(m.start, m.end));
  return Math.max(past, Math.abs(dot(d, f.up)) - mat.height / 2, Math.abs(dot(d, f.side)) - mat.width / 2, 0);
};

describe('where they go', () => {
  const all = [...jointsUnder(GABLE, find), ...jointsUnder(HOUSE, find)];

  it('puts each one through the first stick and into the second', () => {
    const bad = all.filter((f) => {
      const { second } = f.joint;
      if (!second || f.fixing.by === 'bolts' || f.fixing.by === 'straps') return false;
      return placement(f, find).fasteners.some(({ from, to, d }) => {
        // a nail that is longer than what it ends in comes out at the back; the way into it has to be there
        const n = unit(sub(to, from))!;
        const inside = Array.from({ length: 20 }, (_, i) => vec(from.x + n.x * (dist(from, to) * (i + 0.5)) / 20, from.y + n.y * (dist(from, to) * (i + 0.5)) / 20, from.z + n.z * (dist(from, to) * (i + 0.5)) / 20)); // prettier-ignore
        const into = inside.filter((p) => outside(second, p) === 0).length;
        return outside(f.joint.first, from) > d + 1 || into < 4;
      });
    });
    expect(bad.map((f) => [f.joint.kind, f.joint.id])).toEqual([]);
  });

  it('gives a place to every one, none twice', () => {
    for (const f of all) {
      const { fasteners, plates } = placement(f, find);
      const isStrap = f.fixing.by === 'straps';
      expect(fasteners).toHaveLength(isStrap ? 2 * f.fixing.count : f.fixing.count);
      expect(plates).toHaveLength(isStrap ? 2 : 0);
      const close = fasteners.some((a, i) =>
        fasteners.some((b, k) => k > i && dist(a.from, b.from) < 2 * a.d && dist(a.to, b.to) < 2 * a.d),
      );
      expect([f.joint.id, close]).toEqual([f.joint.id, false]);
    }
  });

  it('keeps bolts four of their Ø apart, however many the force takes', () => {
    const strong = fixedJoints(GABLE, find, { code: 'ru', grade: 'k24' }, { tie: 9, cleat: 9 });
    const bolted = strong.filter((f) => f.fixing.by === 'bolts');
    expect(Math.max(...bolted.map((f) => f.fixing.count))).toBeGreaterThan(4);
    for (const f of bolted) {
      const at = placement(f, find).fasteners.map((x) => x.from);
      const nearest = Math.min(...at.flatMap((p, i) => at.slice(i + 1).map((q) => dist(p, q))));
      expect([f.joint.id, f.fixing.count, nearest >= 4 * f.fixing.d]).toEqual([f.joint.id, f.fixing.count, true]);
    }
  });

  it('draws every joint there is', () => {
    const shed = run('container({ size: "40" }); roof({ shape: "shed" })', 'eu');
    for (const m of [GABLE, HOUSE, shed])
      for (const f of jointsUnder(m, find)) {
        const d = drawing(f, find, bestEye(f, find));
        const numbers = [...d.sticks.flatMap((s) => s.outline), ...d.fasteners.flatMap((x) => [x.from, x.to])].flat();
        expect([f.joint.id, numbers.every(Number.isFinite), d.sticks.length > 0]).toEqual([f.joint.id, true, true]);
      }
  });

  it('draws a joint so that its fasteners are seen from the side', () => {
    const rafter = all.find((f) => f.joint.kind === 'rafter')!;
    const d = drawing(rafter, find, bestEye(rafter, find));
    expect(d.sticks.map((s) => s.outline.length)).toEqual([4, 4]);
    const lengths = d.fasteners.map(({ from, to }) => Math.hypot(from[0] - to[0], from[1] - to[1]));
    expect(Math.min(...lengths)).toBeGreaterThan(270);
    const s = placementSolid([placement(rafter, find)]);
    expect(Math.max(...s.triangles)).toBeLessThan(s.positions.length);
  });
});

describe('where the wood is met at its end', () => {
  const post = stick('p', 'post', vec(0, 0, 0), vec(0, 0, 2000), 'ru-150x150');
  const pile = { ...stick('s', 'pile', vec(0, 0, 0), vec(0, 0, -2500), 'ru-pile-screw-108x4'), cap: 200 };
  it('joins a post to its pile, and does not count its screws against wind', () => {
    const on = { code: 'ru', grade: '2' } as const;
    const [f] = fixedJoints({ items: [post, pile] }, find, on, { pile: 2 });
    expect([f?.joint.kind, f?.fixing.count, f?.state]).toEqual(['pile', 4, 'uncounted']);
  });
  it('drives no screw along a stick', () => {
    const prop = stick('q', 'stick', vec(1000, 0, 0), vec(1000, 0, 400));
    const [j] = jointsOf({ items: [stick('b', 'beam', vec(0, 0, 475), vec(2000, 0, 475), 'ru-150x150'), prop] }, find);
    expect([j?.kind, j?.slanted]).toEqual(['other', true]);
  });
});
