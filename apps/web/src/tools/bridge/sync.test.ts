import { beforeEach, describe, expect, it } from 'vitest';
import {
  containerBox,
  emptyModel,
  generatePiles,
  isPileMaterial,
  moveItems,
  planLinkOf,
  vec,
  type Box,
  type FramingModel,
  type Member,
} from '@buildkit/framing';
import { pilesOf } from '@buildkit/pile-field';
import { designFromContainers, newProject } from '../drawing/model/project';
import { parseProject } from '../drawing/model/parse';
import { newIdentity, useProject } from '../drawing/model/store';
import { find, useFraming } from '../modeling/model/store';
import { planSheetOf } from './sheet';
import { refresh2d, refresh3d, to2d, to3d } from './sync';

const usual = 'ru-pile-screw-108x4';
const sheet = () => useProject.getState();
const model = () => useFraming.getState().model;
const piles3d = () => model().items.filter((i): i is Member => i.kind === 'member' && isPileMaterial(find(i.material)));
const boxes = () => model().items.filter((i): i is Box => i.kind === 'box');
const piles2d = () => pilesOf(sheet().design.doc);
const load3d = (m: FramingModel) => useFraming.getState().load({ id: `f${Math.random()}`, name: '', model: m });

beforeEach(() => {
  sheet().open(newIdentity('Site'), newProject()); // a 20′ container on six piles
  sheet().setDefaults({ pile: usual, depth: 2200, above: 300 });
  load3d(emptyModel('ru'));
});

describe('from the drawing to 3D', () => {
  it('shows every pile and the container, heads and container level', () => {
    to3d();
    expect(piles3d()).toHaveLength(6);
    expect(boxes()).toMatchObject([{ origin: { x: 0, y: 0, z: 300 }, size: { x: 6058, y: 2438, z: 2591 } }]);
    const [p] = piles3d();
    expect([p!.start.z, p!.end.z, p!.cap, p!.material]).toEqual([300, -2200, 200, usual]);
    expect(useFraming.getState().name).toBe('Site');
  });

  it('coming again changes nothing, and later changes of the drawing follow', () => {
    to3d();
    const first = model();
    to3d();
    expect(model()).toBe(first);
    const e = piles2d()[1]!;
    sheet().updatePile(e.id, { model: 'ru-pile-c30', depth: 5700 });
    refresh3d();
    const p = piles3d().find((i) => i.id.endsWith(`-${e.id}`))!;
    expect(p).toMatchObject({ material: 'ru-pile-c30', end: { z: -5700 } });
    expect(p.cap).toBeUndefined();
  });

  it('keeps an unrelated 3D project, and starts one of its own', () => {
    const box = containerBox('b', '40', 'high', vec(0, 0, 0));
    load3d({ ...emptyModel('ru'), items: [box] });
    const before = useFraming.getState().id;
    to3d();
    expect(useFraming.getState().id).not.toBe(before);
    expect(boxes().map((b) => b.size.x)).toEqual([6058]);
  });

  it('a container at an angle is left out and counted; a quarter turn is not', () => {
    const [bg] = sheet().design.backgrounds;
    sheet().updateBackground(bg!.id, { rotation: 30 });
    expect(planSheetOf(sheet().design, usual)).toMatchObject({ skipped: 1, sheet: { boxes: {} } });
    sheet().updateBackground(bg!.id, { rotation: 90 });
    expect(Object.values(planSheetOf(sheet().design, usual).sheet.boxes)).toMatchObject([{ x: -2438, y: 0, length: 2438, width: 6058 }]);
  });
});

describe('from 3D to the drawing', () => {
  it('moves the pile that was moved, in one step to undo', () => {
    to3d();
    const doc = sheet().design.doc;
    const all = new Set(piles3d().map((p) => p.id));
    useFraming.getState().change((m) => ({ ...m, items: moveItems(m.items, all, vec(500, 0, 0)) }));
    to2d();
    expect(piles2d()[0]!.x).toBeCloseTo(600);
    expect(piles2d()).toHaveLength(6);
    // both sides agree afterwards
    const after = sheet().design;
    refresh2d();
    expect(sheet().design).toBe(after);
    expect(planLinkOf(model())!.last).toEqual(planSheetOf(after, usual).sheet);
    expect(sheet().design.doc).not.toBe(doc);
  });

  it('relations of the drawing hold, and 3D takes the result over', () => {
    to3d();
    const [first] = piles3d();
    useFraming.getState().change((m) => ({ ...m, items: moveItems(m.items, new Set([first!.id]), vec(-400, 0, 0)) }));
    to2d();
    const at = new Map(Object.entries(planSheetOf(sheet().design, usual).sheet.piles));
    for (const p of piles3d()) {
      const q =
        at.get(p.id.replace(/^.*-(p.*)$/, '$1')) ?? [...at.values()].find((v) => Math.hypot(v.x - p.start.x, v.y - p.start.y) < 0.1);
      expect(q && Math.hypot(q.x - p.start.x, q.y - p.start.y), p.id).toBeLessThan(0.1);
    }
  });

  it('piles and containers made in 3D get a drawing of their own', () => {
    const field = generatePiles(
      { origin: vec(0, 0, 200), columns: 3, rows: 2, stepX: 2000, stepY: 2000, material: 'us-pile-hp10x42', length: 6096, cap: 300 },
      find,
      'g',
      'Piles',
    );
    const box = containerBox('b', '20', 'high', vec(0, 0, 200));
    const old = sheet().sketch.id;
    load3d({
      ...emptyModel('us'),
      items: [...field.items, { ...box, size: vec(box.size.y, box.size.x, box.size.z) }],
      groups: [field.group],
    });
    to2d();
    expect(sheet().sketch.id).not.toBe(old);
    expect(piles2d().map((p) => [p.x, p.y])).toContainEqual([4000, 2000]);
    expect(piles2d()[0]).toMatchObject({ model: 'us-pile-hp10x42', head: 300, above: 200, depth: 5896, label: 'C1' });
    expect(new Set(piles2d().map((p) => p.label)).size).toBe(6);
    expect(sheet().design.backgrounds[0]).toMatchObject({ name: "20'", rotation: 90, offset: { x: 2438, y: 0 } });
    // the height the container has in 3D is not lost by coming back
    const ids = model()
      .items.map((i) => i.id)
      .sort();
    to3d();
    expect(
      model()
        .items.map((i) => i.id)
        .sort(),
    ).toEqual(ids);
    expect(boxes()[0]).toMatchObject({ origin: { z: 200 }, size: { x: 2438, z: 2896 } });
  });

  it('what was deleted in 3D goes from the drawing, one container of two too', () => {
    sheet().open(newIdentity('Two'), { ...newProject(), design: designFromContainers(['20', '40'], { head: 200, inset: 0 }) });
    to3d();
    const [a, b] = boxes();
    const gone = new Set([a!.id, piles3d()[0]!.id]);
    const n = piles3d().length;
    useFraming
      .getState()
      .edit((items) => items.filter((i) => !gone.has(i.id)).map((i) => (i.id === b!.id ? { ...b!, origin: vec(7000, 0, 300) } : i)));
    to2d();
    expect(piles2d()).toHaveLength(n - 1);
    const { sheet: s } = planSheetOf(sheet().design, usual);
    expect(Object.values(s.boxes)).toMatchObject([{ x: 7000, length: 12192 }]);
    to3d();
    expect(boxes().map((x) => x.id)).toEqual([b!.id]);
  });

  it('shows the frame as a reference that is not set out', () => {
    to3d();
    const post = { id: 'x', kind: 'member', role: 'post', material: 'ru-150x150', roll: 0, cutStart: 0, cutEnd: 0 } as const;
    useFraming.getState().edit((items) => [...items, { ...post, start: vec(0, -95, 0), end: vec(0, -95, 3000) }]);
    to2d();
    const bg = sheet().design.backgrounds.find((x) => x.id === 'bg-3d')!;
    expect(bg.shapes).toMatchObject([{ kind: 'polyline', closed: true }]);
    expect(piles2d()).toHaveLength(6);
  });

  it('survives saving: the drawing keeps what kind of pile it is', () => {
    const { design, fieldwork, view } = sheet();
    expect(parseProject(JSON.parse(JSON.stringify({ design, fieldwork, view })))!.design.defaults).toEqual({
      head: 200,
      inset: 0,
      pile: usual,
      depth: 2200,
      above: 300,
    });
  });
});
