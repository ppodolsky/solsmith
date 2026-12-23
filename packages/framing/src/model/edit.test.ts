import { describe, expect, it } from 'vitest';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { findMaterial } from '../materials/presets';
import { copyItems, carryFootprints, moveItems, quarterTurn, splitMember, turnAbout, withLength, madeTogether } from './edit';
import { memberCorners, memberFrame } from './geometry';
import { alongAxis, anchors, dragFrom, pick, type PickInput } from './infer';
import { type FileError, readModel } from '../file/file';
import { fromFile, toFile } from '../file/world';
import type { StickMaterial } from '../materials/materials';
import { emptyModel, type FramingModel, type Member } from './model';

const find = (id: string) => findMaterial(id);
const m: Member = {
  id: 'a',
  kind: 'member',
  role: 'stick',
  material: 'ru-50x150',
  start: vec(0, 0, 0),
  end: vec(3000, 0, 0),
  roll: 0,
  cutStart: 0,
  cutEnd: 0,
  group: 'g',
};
const ids = new Set(['a']);

describe('edits', () => {
  it('moves and arrays', () => {
    expect(moveItems([m], ids, vec(0, 0, 100))[0]).toMatchObject({ start: vec(0, 0, 100), end: vec(3000, 0, 100) });
    let n = 0;
    const footprint = { origin: vec(0, 0, 0), length: 3000, width: 50, top: 200 };
    const model = { items: [m, { ...m, id: 'b' }], groups: [{ id: 'g', name: 'Roof', footprint }] };
    const newId = () => `n${++n}`;
    const some = copyItems(model, ids, vec(0, 600, 0), 3, newId);
    expect((some.items as Member[]).map((c) => c.start.y)).toEqual([600, 1200, 1800]);
    expect(some.items[0]!.group).toBeUndefined();
    expect(some.groups).toEqual([]);
    // a whole roof stays a roof
    const all = copyItems(model, new Set(['a', 'b']), vec(0, 600, 10), 1, newId);
    expect(all.groups).toMatchObject([{ name: 'Roof', footprint: { origin: vec(0, 600, 10), top: 210 } }]);
    expect(new Set(all.items.map((i) => i.group))).toEqual(new Set([all.groups[0]!.id]));
  });

  it('turns a flat upright stud with its section, four turns are none', () => {
    const post: Member = { ...m, end: vec(0, 0, 3000), roll: 0 };
    const once = quarterTurn([post], ids, vec(0, 0, 0))[0] as Member;
    expect(Math.abs(memberFrame(once).up.x)).toBeCloseTo(1);
    let items = quarterTurn([post], ids, vec(100, 50, 0));
    for (let i = 0; i < 3; i++) items = quarterTurn(items, ids, vec(100, 50, 0));
    const [a, b] = [post, items[0] as Member].map((x) => memberCorners(x, find(x.material) as StickMaterial));
    a!.forEach((p, i) => (['x', 'y', 'z'] as const).forEach((k) => expect(b![i]![k]).toBeCloseTo(p[k], 6)));
  });

  it('knows what was made together', () => {
    const items = [m, { ...m, id: 'n' }, { ...m, id: 'alone', group: undefined }];
    expect(madeTogether(items, 'n')).toEqual([m.id, 'n']);
    expect(madeTogether(items, 'alone')).toEqual(['alone']);
  });

  it('takes the footprint along when the whole group moves or turns', () => {
    const footprint = { origin: vec(0, 0, 0), length: 6000, width: 4000, top: 2700 };
    const model: FramingModel = { ...emptyModel(), items: [m], groups: [{ id: 'g', name: '', footprint }] };
    const moved = carryFootprints(model, ids, (p) => ({ ...p, x: p.x + 500, z: p.z + 100 }));
    expect(moved[0]!.footprint).toEqual({ ...footprint, origin: vec(500, 0, 100), top: 2800 });
    // about the origin the house lands on the other side of Y
    expect(carryFootprints(model, ids, turnAbout(vec(0, 0, 0)), true)[0]!.footprint).toEqual({
      origin: vec(-4000, 0, 0),
      length: 4000,
      width: 6000,
      top: 2700,
    });
    expect(carryFootprints(model, new Set(), (p) => p)).toEqual(model.groups);
  });

  it('splits and stretches', () => {
    const [a, b] = splitMember(m, 0.25, () => 'b');
    expect([a.end.x, b.start.x, b.id]).toEqual([750, 750, 'b']);
    expect(withLength(m, 1234).end).toEqual(vec(1234, 0, 0));
  });
});

describe('snapping', () => {
  // looking straight down from 10 m; one pixel is 10 mm
  const at = (x: number, y: number, extra: Partial<PickInput> = {}): PickInput => ({
    ray: { origin: vec(x, y, 10_000), dir: vec(0, 0, -1) },
    pointer: { x: x / 10, y: y / 10 },
    project: (p: Vec3) => ({ x: p.x / 10, y: p.y / 10 }),
    radius: 12,
    anchors: anchors([m], find),
    level: 0,
    grid: 50,
    ...extra,
  });

  it('prefers a stick end, then its corners, then the grid', () => {
    expect(pick(at(2990, 10))).toMatchObject({ kind: 'end', point: vec(3000, 0, 0) });
    expect(pick(at(1512, 6))).toMatchObject({ kind: 'middle', point: vec(1500, 0, 0) });
    expect(pick(at(812, 1033))).toEqual({ kind: 'grid', point: vec(800, 1050, 0) });
  });

  it('follows an axis from the start point and stays on a locked one', () => {
    expect(pick(at(812, 1033, { from: vec(800, 0, 0) }))).toMatchObject({ kind: 'axis', axis: 'y', point: vec(800, 1050, 0) });
    // locked to X, pointing at the stick's far end: level with it, still on the axis
    expect(pick(at(2995, 5, { from: vec(0, 500, 0), lock: 'x' }))).toMatchObject({ point: vec(3000, 500, 0), axis: 'x' });
  });

  it('gives no distance along an axis seen end-on', () => {
    expect(alongAxis({ origin: vec(0, 0, 10), dir: vec(0, 0, -1) }, vec(0, 0, 0), vec(0, 0, 1))).toBeNull();
  });

  it('drags over the level, along a locked axis, and upright when seen from the side, in steps of the grid', () => {
    const from = vec(103, 7, 2000);
    const down = (x: number, y: number) => ({ origin: vec(x, y, 10_000), dir: vec(0, 0, -1) });
    const over = dragFrom(from, vec(0, 0, -1));
    expect(over(down(1120, -320), null, 50)).toEqual(vec(1103, -343, 2000));
    expect(over(down(1120, -320), 'x', 50)).toEqual(vec(1103, 7, 2000));
    expect(over({ origin: vec(0, 0, 10_000), dir: vec(0, 0, 1) }, null, 50)).toBeNull();
    const side = { origin: vec(400, -5000, 2990), dir: vec(0, 1, 0) };
    expect(dragFrom(from, side.dir)(side, null, 100)).toEqual(vec(403, 7, 3000));
  });
});

describe('files', () => {
  const model: FramingModel = { ...emptyModel(), items: [m], groups: [{ id: 'g', name: 'Навес' }] };
  const problem = (f: () => unknown) => {
    try {
      f();
    } catch (e) {
      return (e as FileError).problem;
    }
    return null;
  };

  it('round-trips', () => {
    expect(fromFile(toFile('Дом', model))).toEqual({ name: 'Дом', model });
  });

  it('says why a file is refused', () => {
    expect(problem(() => fromFile('{'))).toBe('notJson');
    expect(problem(() => fromFile('{"kind":"buildkit.pile-field"}'))).toBe('otherKind');
    expect(problem(() => fromFile(JSON.stringify({ kind: 'buildkit.framing', version: 9 })))).toBe('newer');
    expect(problem(() => readModel({ ...model, items: [{ ...m, start: { x: 'a', y: 0, z: 0 } }] }))).toBe('damaged');
    expect(problem(() => readModel({ ...model, items: [m, m] }))).toBe('damaged');
  });
});
