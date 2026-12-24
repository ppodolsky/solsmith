import { ScriptError, Timeline, writeScript, type Json } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { FileError, WORLD_VERSION } from '../file/file';
import { roundLength } from '../generate/round';
import { loopOf } from '../heat/report';
import { boundsOf, itemPoints } from '../model/geometry';
import { emptyModel, type FramingModel, type Item } from '../model/model';
import { BUILDING, type Project } from '../script';
import { finder } from '../script/read';
import { presetFromText, putObjects, Questions, readObjects, readPresetFile, takeObjects, writeObjects, writePreset, type Answers, type Preset } from './index'; // prettier-ignore

const project = (model = emptyModel('ru')): Project => ({ name: 'Test', model });
const run = (source: string, on = project(), step = 1) => runScript(source, on, BUILDING, { step });
const all = (m: FramingModel) => new Set(m.items.map((i) => i.id));
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;
/** Objects through a file, as they are kept. */
const kept = (m: FramingModel, ids = all(m)) => readObjects(plain(writeObjects(takeObjects(m, ids))));
const lowest = (m: FramingModel, items: readonly Item[]) => boundsOf(items.flatMap((i) => [...itemPoints(i, finder(m))]))!.min;
const problemOf = (read: () => unknown) => {
  try {
    read();
  } catch (e) {
    return e instanceof FileError ? e.problem : e;
  }
  return 'none';
};

const HOUSE = run('const h = house({ length: 6000, width: 4000, at: [3000, 5000, 0] }).id; roof({ on: h, shape: "gable" })').state;

describe('objects that are kept', () => {
  it('come back from a file as they were taken', () => {
    const kit = takeObjects(HOUSE.model, all(HOUSE.model));
    expect(kit.items).toHaveLength(HOUSE.model.items.length);
    expect(writeObjects(readObjects(plain(writeObjects(kit))))).toEqual(plain(writeObjects(kit)));
    const min = lowest(HOUSE.model, kit.items);
    for (const v of [min.x, min.y, min.z]) expect(v).toBeCloseTo(0);
  });

  it('go in twice as two of their own, each to be made again', () => {
    const objects = writeObjects(kept(HOUSE.model));
    const log = `put(${JSON.stringify(objects)}, [0, 0]); put(${JSON.stringify(objects)}, [20000, 0])`;
    const { state } = run(log);
    expect(state.model.items).toHaveLength(2 * HOUSE.model.items.length);
    expect(all(state.model).size).toBe(state.model.items.length);
    const houses = state.model.groups.filter((g) => g.made?.by === 'house');
    const roofs = state.model.groups.filter((g) => g.made?.by === 'roof');
    expect(roofs.map((r) => r.made!.with.on)).toEqual(houses.map((h) => h.id));
    expect(roofs.map((r) => r.id)).toEqual(houses.map((h) => `roof-${h.id}`));
    // longer: the roof of that one follows, the other stays
    const longer = run(`remake(${JSON.stringify(houses[1]!.id)}, { length: 8000 })`, state, 2).state;
    const span = (id: string) => {
      const b = boundsOf(longer.model.items.filter((i) => i.group === id).flatMap((i) => [...itemPoints(i, finder(longer.model))]))!;
      return b.max.x - b.min.x;
    };
    expect(span(roofs[1]!.id) - span(roofs[0]!.id)).toBeCloseTo(2000, 0);
  });

  it('are the same when the history is done again', () => {
    const { commands, state } = run(`put(${JSON.stringify(writeObjects(kept(HOUSE.model)))})`);
    const t = new Timeline<Project>(BUILDING);
    const { log, state: done } = t.do(t.begin(project()), commands);
    expect(plain(done)).toEqual(plain(state));
    const again = new Timeline<Project>(BUILDING);
    expect(plain(again.at(JSON.parse(JSON.stringify(log)) as typeof log))).toEqual(plain(state));
    expect(plain(run(writeScript(commands)).state)).toEqual(plain(state));
  });

  it('stand on the ground, right of what is there, or where they are told to', () => {
    const post = '{ things: [{ role: "post", material: "100x100", from: [0, 0, 0], to: [0, 0, 2400] }] }';
    const at = (source: string, on?: Project) => {
      const { state, value } = run(source, on);
      const post = state.model.items.find((i) => i.id === (value as string[])[0]);
      return post?.kind === 'member' ? Object.values(post.start).slice(0, 3) : null;
    };
    expect(at(`put(${post})`)).toEqual([0, 0, 0]);
    expect(at(`put(${post})`, run('container({ size: "20", at: [0, 0, 0] })').state)).toEqual([8100, 0, 0]);
    expect(at(`put(${post}, [500, 700, 300])`)).toEqual([500, 700, 300]);
    const land = { name: 'Hill', step: 1000, columns: 2, rows: 2, levels: [400, 400, 400, 400], at: { x: 0, y: 0 }, turn: 0, zero: 0 };
    expect(at(`put(${post}, [500, 700])`, project({ ...emptyModel('ru'), land }))).toEqual([500, 700, 400]);
  });

  it('leave a group behind when only a part of it is taken', () => {
    const rafters = HOUSE.model.items.filter((i) => i.kind === 'member' && i.role === 'rafter');
    const kit = kept(HOUSE.model, new Set(rafters.map((i) => i.id)));
    expect(kit.groups).toEqual([]);
    expect(kit.items.every((i) => i.group === undefined)).toBe(true);
    // a roof in the air comes down
    expect(lowest(HOUSE.model, kit.items).z).toBeCloseTo(0);
  });

  it('forget what a roof was made on when that stays behind', () => {
    const roof = HOUSE.model.groups.find((g) => g.made?.by === 'roof')!;
    const kit = kept(HOUSE.model, new Set(HOUSE.model.items.filter((i) => i.group === roof.id).map((i) => i.id)));
    expect(kit.groups).toMatchObject([{ name: roof.name }]);
    expect(kit.groups[0]!.made).toBeUndefined();
    const { model } = putObjects(HOUSE.model, kit, { x: 0, y: 0, z: 0 }, counted());
    expect(new Set(model.groups.map((g) => g.id)).size).toBe(model.groups.length);
  });

  it('bring clamps along with their container', () => {
    const { model } = run('container({ size: "20", clamps: "all" })').state;
    const box = model.items.find((i) => i.kind === 'box')!;
    const kit = kept(model, new Set([box.id]));
    expect(kit.items).toHaveLength(model.items.length);
    const put = putObjects(model, kit, { x: 0, y: 9000, z: 0 }, counted()).model;
    const boxes = put.items.filter((i) => i.kind === 'box').map((i) => `clamps-${i.id}`);
    expect(put.groups.map((g) => g.id)).toEqual(boxes);
  });

  it('keep one loop to a project', () => {
    const { model } = run('loop({ kind: "holes", holes: 2, deep: 50000 })').state;
    const put = putObjects(model, kept(model), { x: 0, y: 30000, z: 0 }, counted()).model;
    expect(put.groups).toHaveLength(2);
    expect(put.groups[1]!.made).toBeUndefined();
    expect(loopOf(put)?.id).toBe('loop');
    expect(loopOf(putObjects(emptyModel('ru'), kept(model), { x: 0, y: 0, z: 0 }, counted()).model)).toBeDefined();
  });

  it('bring own materials, under another name when the name is taken', () => {
    const oak = (width: number) =>
      `material({ id: "oak", kind: "stick", label: { en: "Oak", ru: "Дуб" }, height: 90, width: ${width}, stock: [3000] })`;
    const beam = 'add({ role: "beam", material: "oak", from: [0, 0, 0], to: [2000, 0, 0] })';
    const { model } = run(`${oak(40)}; ${beam}`).state;
    const kit = kept(model);
    expect(kit.materials.map((m) => m.id)).toEqual(['oak']);
    const [into, other] = [emptyModel('ru'), run(oak(60)).state.model];
    const materialsIn = (on: FramingModel) => {
      const put = putObjects(on, kit, { x: 0, y: 0, z: 0 }, counted()).model;
      return [put.customMaterials.map((m) => m.id), put.items.map((i) => 'material' in i && i.material)];
    };
    expect(materialsIn(into)).toEqual([['oak'], ['oak']]);
    expect(materialsIn(model)).toEqual([['oak'], ['oak', 'oak']]);
    expect(materialsIn(other)).toEqual([['oak', 'oak-2'], ['oak-2']]);
  });

  it('take nothing about the place', () => {
    expect(Object.keys(writeObjects(takeObjects(HOUSE.model, all(HOUSE.model))))).toEqual(['solsmith', 'things', 'groups']);
    expect(takeObjects(HOUSE.model, new Set())).toEqual({ items: [], groups: [], materials: [] });
  });
});
const counted = () => {
  let n = 0;
  return () => `new-${++n}`;
};

describe('a preset in a file', () => {
  const roof: Preset = { id: 'a', name: 'Roof', about: 'Over anything', makes: { kind: 'script', source: 'roof({})' } };
  const things: Preset = { id: 'b', name: 'House', makes: { kind: 'objects', objects: kept(HOUSE.model) } };

  it('comes back the same', () => {
    for (const p of [roof, things]) expect(plain(presetFromText(JSON.stringify(writePreset(p)), p.id))).toEqual(plain(p));
  });

  it('is refused with the reason when it is not one', () => {
    const text = (change: object) => JSON.stringify({ ...writePreset(roof), ...change });
    const of = (t: string) => problemOf(() => presetFromText(t, 'x'));
    expect(of('roof({})')).toBe('notJson');
    expect(of('[1]')).toBe('otherKind');
    expect(of('{"solsmith":5,"things":[]}')).toBe('otherKind');
    expect(of(text({ solsmithPreset: 99 }))).toBe('newer');
    expect(of(text({ solsmith: 99 }))).toBe('newer');
    expect(writePreset(roof).solsmith).toBe(WORLD_VERSION);
    expect(writePreset(things).objects!.solsmith).toBe(WORLD_VERSION);
    expect(of(text({ name: ' ' }))).toBe('damaged');
    expect(of(text({ script: 5 }))).toBe('damaged');
    expect(of(text({ script: 'x'.repeat(200_000) }))).toBe('damaged');
    expect(of(text({ objects: {} }))).toBe('damaged');
    expect(of(text({ script: undefined }))).toBe('damaged');
    const objects = (o: object) => problemOf(() => readPresetFile({ solsmithPreset: 1, name: 'x', objects: o }, 'x'));
    expect(objects({ solsmith: 99 })).toBe('newer');
    expect(objects({ things: [{ role: 'post' }] })).toBe('damaged');
    expect(objects({ things: [{ role: 'post', material: 'nobody-has-it', from: [0, 0, 0], to: [0, 0, 9] }] })).toBe('damaged');
    expect(objects({ things: [null] })).toBe('damaged');
  });
});

describe('a generator', () => {
  /** What is asked with these answers, and what went wrong. */
  const asks = (source: string, answers: Answers = {}, on = project()) => {
    const questions = new Questions(answers);
    try {
      const { value } = runScript(source, on, BUILDING, { step: 1, queries: { ask: questions.ask } });
      return { asked: questions.asked, value };
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      return { asked: questions.asked, wrong: e.message };
    }
  };

  it('gets the usual answers, or those that were given', () => {
    const source = 'const w = ask("Width", 4000, { unit: "mm", min: 1000, max: 12000 }); w';
    expect(asks(source)).toEqual({ asked: [{ kind: 'length', label: 'Width', value: 4000, min: 1000, max: 12000 }], value: 4000 });
    expect(asks(source, { Width: 5000 }).value).toBe(5000);
    expect(asks(source, { Height: 5000 }).value).toBe(4000);
  });

  it('is offered round lengths where people measure in feet, and gets what was typed', () => {
    const inFeet = (mm: number) => roundLength(mm, 'ftin');
    const asked = (source: string, answers: Answers = {}) => {
      const questions = new Questions(answers, inFeet);
      return runScript(source, project(), BUILDING, { step: 1, queries: { ask: questions.ask } }).value;
    };
    expect(asked('ask("Height", 900, { unit: "mm" })')).toBeCloseTo(35 * 25.4);
    expect(asked('ask("Height", 900, { unit: "mm", min: 900 })')).toBe(900);
    expect(asked('ask("Height", 900, { unit: "mm" })', { Height: 1000 })).toBe(1000);
    expect(asked('ask("Posts", 900)')).toBe(900);
  });

  it('asks more after an answer that calls for it', () => {
    const source = 'if (ask("Roof", false)) ask("Pitch", 10, { min: 1, max: 45 })';
    expect(asks(source).asked.map((q) => q.label)).toEqual(['Roof']);
    expect(asks(source, { Roof: true }).asked.map((q) => q.label)).toEqual(['Roof', 'Pitch']);
  });

  it('knows each kind of question', () => {
    const one = (source: string, on?: Project) => asks(source, {}, on).asked[0];
    expect(one('ask("Posts", 4, { whole: true })')).toEqual({ kind: 'number', label: 'Posts', value: 4, whole: true });
    expect(one('ask("Kind", "a", { of: ["a", "b"] })')).toMatchObject({ kind: 'choice', of: [{ value: 'a', label: 'a' }, { value: 'b' }] });
    expect(one('ask("Kind", "a", { of: { a: "First" } })')).toMatchObject({ of: [{ value: 'a', label: 'First' }] });
    expect(one('ask("Beam", "50x200", { material: "stick" })')).toMatchObject({ kind: 'material', of: 'stick', value: expect.stringContaining('50x200') }); // prettier-ignore
    expect(one('ask("On", null, { thing: "house" })')).toMatchObject({ kind: 'thing', value: null, of: [] });
    const house = HOUSE.model.groups.find((g) => g.made?.by === 'house')!;
    const stud = HOUSE.model.items.find((i) => i.group === house.id)!;
    // a stud of the house stands for the house
    expect(one(`ask("On", "${stud.id}", { thing: ["container", "house"] })`, HOUSE)).toMatchObject({ value: house.id, of: [{ id: house.id }] }); // prettier-ignore
  });

  it('is told what does not fit, and still shows the field', () => {
    const wrong = (source: string, answer: Json) => asks(source, { A: answer });
    expect(wrong('ask("A", 5, { unit: "mm", min: 3 })', 2)).toEqual({
      asked: [{ kind: 'length', label: 'A', value: 2, min: 3 }],
      wrong: '"A" is at least 3 mm',
    });
    expect(wrong('ask("A", 5, { max: 9 })', 10).wrong).toBe('"A" is at most 9');
    expect(wrong('ask("A", 5, { whole: true })', 1.5).wrong).toBe('"A" is a whole number');
    expect(wrong('ask("A", 5)', 'x').wrong).toBe('"A" has to be a number');
    expect(wrong('ask("A", true)', 1).wrong).toBe('"A" is true or false');
    expect(wrong('ask("A", 1, { of: [1, 2] })', 3).wrong).toBe('"A" is one of 1, 2');
    expect(wrong('ask("A", "50x200", { material: "stick" })', 'eu-osb-12').wrong).toBeDefined();
    expect(wrong('ask("A", null, { thing: "house" })', 'gone').wrong).toContain('there is none yet');
  });

  it('says what is wrong with a question', () => {
    expect(asks('ask()').wrong).toBeDefined();
    expect(asks('ask("A")').wrong).toContain('usual answer');
    expect(asks('ask("A", 1, { unit: "m" })').wrong).toContain('"mm"');
    expect(asks('ask("A", 1, { of: [] })').wrong).toContain('list');
    expect(asks('ask("A", 1, { most: 1 })').wrong).toContain('most');
    expect(asks('for (let i = 0; i < 60; i++) ask("Q" + i, 1)').wrong).toContain('50 questions');
    expect(asks('ask("A", 1); ask("A", 2)')).toMatchObject({ asked: [{ value: 1 }], value: 1 });
  });

  it('leaves commands that say nothing of the questions', () => {
    const questions = new Questions({ Rows: 3 });
    const source = 'piles({ columns: 2, rows: ask("Rows", 1, { whole: true }) })';
    const { commands, state } = runScript(source, project(), BUILDING, { step: 1, queries: { ask: questions.ask } });
    expect(state.model.items).toHaveLength(6);
    expect(plain(run(writeScript(commands)).state)).toEqual(plain(state));
  });
});
