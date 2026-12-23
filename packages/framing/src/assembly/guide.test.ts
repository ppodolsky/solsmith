import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { guideOf, spacingOf, STEP_KINDS } from './guide';
import { jointsUnder } from '../joints';
import { emptyModel, type FramingModel } from '../model/model';
import { findMaterial } from '../materials/presets';
import { BUILDING } from '../script';

const find = (id: string) => findMaterial(id);
const run = (source: string): FramingModel => runScript(source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model;
const guide = (m: FramingModel) => guideOf(m, find, jointsUnder(m, find));
const HOUSE = 'house({ length: 6000, width: 4000, name: "House" }); roof({ on: "House" })';
const CANOPY = 'container({ size: "20" }); roof({ shape: "canopy" })';

describe('the guide', () => {
  it('goes from the ground up and leaves nothing out', () => {
    for (const source of [HOUSE, CANOPY, 'container({ size: "20" }); roof({ shape: "gable" })']) {
      const m = run(source);
      const steps = guide(m);
      const order = steps.map((s) => STEP_KINDS.indexOf(s.kind));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(steps.flatMap((s) => s.ids).sort()).toEqual(m.items.map((i) => i.id).sort());
      expect(steps.flatMap((s) => s.joints)).toHaveLength(jointsUnder(m, find).length);
    }
  });

  it('makes a joint once both of its sticks are there', () => {
    const steps = guide(run(HOUSE));
    const at = new Map(steps.flatMap((s, n) => s.ids.map((id) => [id, n] as const)));
    steps.forEach((s, n) => {
      for (const { joint } of s.joints) expect(Math.max(at.get(joint.first.id)!, joint.second ? at.get(joint.second.id)! : 0)).toBe(n);
    });
  });

  it('puts a short post up with the beam it stands on', () => {
    const steps = guide(run(CANOPY));
    const posts = steps.find((s) => s.kind === 'posts')!;
    expect(posts.facts).toMatchObject({ count: 4 });
    expect(posts.facts.least).toBeGreaterThan(2000);
  });

  it('gives the sizes to keep', () => {
    const m = run(HOUSE);
    const fact = (kind: string) => guide(m).find((s) => s.kind === kind)!.facts;
    expect(fact('walls')).toMatchObject({ spacing: 600, diagonal: Math.round(Math.hypot(6000, 4000)), edges: 150, middle: 300 });
    expect(fact('rafters').pitch).toBe(10);
    const battens = m.items.flatMap((i) => (i.kind === 'member' && i.role === 'batten' ? [i] : []));
    // up the slope, not on the plan
    const flat = battens.map((b) => ({ ...b, start: { ...b.start, z: 0 }, end: { ...b.end, z: 0 } }));
    expect(spacingOf(battens)! / spacingOf(flat)!).toBeCloseTo(1 / Math.cos((10 * Math.PI) / 180), 2);
  });

  it('starts with the digging when there is a level place', () => {
    const levels = Array.from({ length: 41 * 41 }, (_, k) => (k % 41) * 100);
    const land = { name: 'Slope', step: 1000, columns: 41, rows: 41, levels, at: { x: 20_000, y: 20_000 }, turn: 0, zero: 2000 };
    const levelled = runScript('levelPlace({})', { name: '', model: { ...run(CANOPY), land } }, BUILDING, { step: 2 }).state.model;
    const [first, second] = guide(levelled);
    expect([first!.kind, second!.kind]).toEqual(['level', 'setout']);
    expect(first!.facts.cut).toBeGreaterThan(1);
  });
});

describe('the guide of a warm house', () => {
  const steps = (wall: string, foot: string) => {
    const m = run(
      `house({ warm: true, wall: "${wall}", foot: "${foot}", length: 8000, width: 6000, name: "House" }); roof({ on: "House", shape: "gable" })`,
    );
    const all = guide(m);
    expect(all.flatMap((s) => s.ids).sort()).toEqual(m.items.map((i) => i.id).sort());
    return all.map((s) => s.kind).filter((k) => !ROOF.includes(k));
  };
  const ROOF = ['beams', 'rafters', 'membrane', 'counter', 'battens', 'fascia', 'covering'];

  it('begins in the ground and ends with what the room sees', () => {
    const inside = ['windows', 'outer', 'insulation', 'vapour', 'lining'];
    expect(steps('frame', 'swedish')).toEqual(['bed', 'boards', 'slab', 'walls', 'ceiling', ...inside]);
    expect(steps('masonry', 'finnish')).toEqual(['bed', 'footing', 'stem', 'boards', 'slab', 'blocks', 'ceiling', ...inside]);
    expect(steps('timber', 'joists')).toEqual(['floor', 'timbers', 'ceiling', ...inside]);
  });
  it('counts holes for a heat pump, not the pipes in them, and tells how deep they are from the ground', () => {
    const [first] = guide(run('house({ warm: true, name: "House" }); loop({ kind: "holes", holes: 3, deep: 90000 })'));
    expect(first!.kind).toBe('loop');
    expect(first!.facts).toMatchObject({ count: 3, deep: 90_000 });
  });
});
