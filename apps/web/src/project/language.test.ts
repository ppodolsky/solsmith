import { describe, expect, it } from 'vitest';
import { emptyModel, isPileMaterial, findMaterial, type Item } from '@buildkit/framing';
import { type ScriptError, writeScript } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { pilesOf } from '@buildkit/pile-field';
import { designFromContainers, newProject } from '@/tools/drawing/model/project';
import { DRAWING } from './drawing';
import {
  act,
  fromEntry,
  joined,
  LANGUAGE,
  newHistory,
  projectManual,
  readFile,
  readWhole,
  toEntry,
  writeProject,
  type Whole,
} from './language';

const EMPTY = joined({ name: 'Shed', model: emptyModel('ru') }, null);
/** A 20′ container on six piles, as drawn. */
const DRAWN = joined({ name: 'Shed', model: emptyModel('ru') }, newProject());
const run = (source: string, on: Whole = DRAWN, step = 1) => runScript(source, on, LANGUAGE, { step });
const isPile = (i: Item) => i.kind === 'member' && isPileMaterial(findMaterial(i.material));
const piles3d = (p: Whole) => p.model.items.filter(isPile);
const boxes = (p: Whole) => p.model.items.flatMap((i) => (i.kind === 'box' ? [i] : []));
/** Heads of the piles as each side has them. */
const heads = (p: Whole) => ({
  above: pilesOf(p.design.doc).map((q) => [Math.round(q.x), Math.round(q.y)].join()).sort(), // prettier-ignore
  space: piles3d(p).flatMap((i) => (i.kind === 'member' ? [[Math.round(i.start.x), Math.round(i.start.y)].join()] : [])).sort(), // prettier-ignore
});
const inStep = (p: Whole) => {
  const { above, space } = heads(p);
  expect(space).toEqual(above);
  return p;
};

describe('a project seen from above and in space', () => {
  it('is one: a drawing stands in 3D from the start', () => {
    expect(piles3d(DRAWN)).toHaveLength(6);
    expect(boxes(DRAWN)).toMatchObject([{ origin: { z: 300 }, size: { x: 6058, y: 2438 } }]);
    inStep(DRAWN);
  });

  it('follows the drawing', () => {
    const p = inStep(run('pile([9000, 0]); setPile("C1", { depth: 3000 }); erase({ elements: [pileList()[1].id] })').state);
    expect(piles3d(p)).toHaveLength(6);
    expect(piles3d(p).some((i) => i.kind === 'member' && i.end.z === -3000)).toBe(true);
    expect(boxes(inStep(run('removeBackground(drawing().backgrounds[0].id)').state))).toHaveLength(0);
  });

  it('follows the model', () => {
    const p = inStep(
      run('piles({ columns: 2, rows: 1, at: [9000, 0, 300] }); move("container", [0, 0, 100]); move("pile", [500, 0, 0])').state,
    );
    expect(pilesOf(p.design.doc)).toHaveLength(8);
    expect(new Set(pilesOf(p.design.doc).map((q) => q.label)).size).toBe(8);
    expect(boxes(p)[0]!.origin.z).toBe(400);
    expect(run('remove("pile"); pileList().length').value).toBe(0);
    expect(run('container({ size: "40" }); drawing().backgrounds.length').value).toBe(2);
  });

  it('keeps relations of the drawing when a pile is moved in 3D', () => {
    const p = run('move(find("pile")[0].id, [-400, 0, 0])').state;
    inStep(p);
    expect(heads(p)).not.toEqual(heads(DRAWN));
  });

  it('drops readings of piles removed in 3D, and undo brings all of it back', () => {
    const t = newHistory();
    let log = t.begin(DRAWN);
    log = t.do(log, [act('readAsDrawn')]).log;
    const before = t.at(log);
    const { log: after, state } = t.do(log, [act('remove', 'pile')]);
    expect(before.fieldwork.measurements.length).toBeGreaterThan(5);
    expect(state.fieldwork.measurements).toEqual([]);
    expect(t.at(t.go(after, after.at - 1))).toBe(before);
  });

  it('leaves the other side alone when nothing about it changed', () => {
    const roofed = run('roof({ shape: "mono" })').state;
    expect(roofed.design).toBe(DRAWN.design);
    expect(run('label([0, -2000], "Road", 200)').state.model).toBe(DRAWN.model);
  });

  it('other standard sizes do not change the piles that are drawn', () => {
    const p = inStep(run('sizes("us"); label([0, -2000], "Road", 200)').state);
    expect(piles3d(p).every((i) => i.kind === 'member' && i.material.startsWith('ru-'))).toBe(true);
  });
});

describe('its language', () => {
  it('runs every example of the drawing', () => {
    const drawn = run('readAsDrawn()').state;
    for (const [name, w] of Object.entries({ ...DRAWING.verbs, ...DRAWING.queries })) {
      expect(() => run(w.example, drawn, 9), `${name}: ${w.example}`).not.toThrow();
      if (!('old' in w)) expect(projectManual()).toContain(w.example);
    }
  });

  it('writes a script of both sides that does the same again', () => {
    const r = run(
      'const p = pile([9000, 0]).id; setPile(p, { label: "Gate" }); roof({ shape: "mono" }); move("pile", [0, 0, -50]); measure("C1", "Gate")',
    );
    expect(run(writeScript(r.commands)).state).toEqual(r.state);
  });

  it('takes a pile for the point under it', () => {
    const { state } = run(
      'const by = relate([{ kind: "distance", a: "C1", b: "C2", d: 5000 }]).added; line("C1", "C3"); drag("C1", [0, 0])',
    );
    const [point] = state.design.doc.points;
    expect(state.design.doc.lines.at(-1)).toMatchObject({ a: point!.id });
  });

  it('says what is wrong', () => {
    const says = (source: string) => {
      try {
        run(source);
        return '';
      } catch (e) {
        return (e as ScriptError).message;
      }
    };
    expect(says('setPile("C99", { label: "x" })')).toContain('C99');
    expect(says('setPile("C1", { head: "wide" })')).toContain('head has to be a number');
    expect(says('point("here")')).toContain('no point "here"');
    expect(says('line("a", "b")')).toContain('no point "a"');
    expect(says('circle([0, 0], -1)')).toContain('above 0');
    expect(says('setDrawing({ x: 1 })')).toContain('not a drawing');
    expect(says('load({ things: 5 })')).toContain('not a project');
  });
});

describe('a project as text', () => {
  const full = run('readAsDrawn(); roof({ shape: "mono" }); label([0, -2000], "Road", 200); site({ code: "ru", snow: 2 })').state;

  it('is saved and opened without a loss', () => {
    const text = writeProject(full);
    const back = readFile(text, emptyModel('eu'));
    expect(writeProject(back)).toBe(text);
    expect(back.design).toEqual(full.design);
    expect(back.fieldwork).toEqual(full.fieldwork);
    expect(run('const w = world(); load(w)', full).state.model.items).toHaveLength(full.model.items.length);
  });

  it('opens drawings and models of earlier versions', () => {
    const two = { ...newProject(), design: designFromContainers(['20', '40'], { head: 200, inset: 0 }) };
    const drawing = readFile(JSON.stringify({ kind: 'buildkit.pile-field', version: 5, name: 'Two', ...two }), emptyModel('ru'));
    expect(drawing.name).toBe('Two');
    expect(boxes(inStep(drawing))).toHaveLength(2);
    const model = readFile(JSON.stringify({ kind: 'buildkit.framing', version: 4, name: 'Old', model: DRAWN.model }), emptyModel('ru'));
    expect(pilesOf(inStep(model).design.doc)).toHaveLength(6);
    for (const bad of ['no', '5', '{}', '{"kind":"buildkit.pile-field"}']) expect(() => readFile(bad, emptyModel('ru'))).toThrow();
  });

  it('goes through the library, and finds the drawing an earlier version kept apart', () => {
    const none = () => null;
    const read = (raw: unknown, drawingOf: (id: string) => unknown = none) =>
      fromEntry('Shed', JSON.parse(JSON.stringify(raw)), emptyModel('ru'), drawingOf);
    expect(read(toEntry(full))).toEqual(JSON.parse(JSON.stringify(full)));
    expect(pilesOf(read(full.model)!.design.doc)).toHaveLength(6);
    const drawn = { design: { ...full.design, doc: { ...full.design.doc, lines: [] } }, fieldwork: full.fieldwork };
    expect(read(full.model, () => drawn)!.fieldwork.measurements).toHaveLength(full.fieldwork.measurements.length);
    expect(read(drawn)!.model.items.length).toBeGreaterThan(5);
    expect(read({ x: 1 })).toBeNull();
    expect(read({ ...toEntry(full), design: { doc: 5 } })).toBeNull();
    expect(readWhole(JSON.parse(JSON.stringify(full)))).toEqual(JSON.parse(JSON.stringify(full)));
  });
});

it('an empty project is empty on both sides', () => {
  expect(EMPTY.model.items).toEqual([]);
  expect(EMPTY.design.doc.points).toEqual([]);
});
