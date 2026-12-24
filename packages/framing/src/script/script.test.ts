import { manual, ScriptError, Timeline, writeScript } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { dist } from '@buildkit/geometry/vec3';
import { fittingPoints } from '../materials/iso-container';
import { emptyModel } from '../model/model';
import { fromFile, toFile } from '../file/world';
import { emptySite } from '@buildkit/norms';
import { ABOUT_BUILDING, act, BUILDING, type Project } from './index';

const EMPTY: Project = { name: 'Test', model: emptyModel('ru') };
const run = (source: string, on = EMPTY, step = 1) => runScript(source, on, BUILDING, { step });
const says = (source: string, on = EMPTY): string => {
  try {
    run(source, on);
  } catch (e) {
    if (e instanceof ScriptError) return e.message;
    throw e;
  }
  return 'nothing wrong';
};

const HOUSE = run('house({ length: 6000, width: 4000, name: "House" })\nroof({ on: "House", name: "Roof" })').state;
const LAND = {
  name: 'Plot',
  step: 1000,
  columns: 2,
  rows: 2,
  levels: [0, 100, 200, 300],
  at: { x: 0, y: 0 },
  turn: 0,
  zero: 0,
};

describe('the language of the building site', () => {
  it('runs every example of its own manual', () => {
    const site = { ...emptySite('ru'), code: 'ru', place: 'Москва' } as const;
    const ready = { ...HOUSE, model: { ...HOUSE.model, land: LAND, site } };
    const words = { ...BUILDING.verbs, ...BUILDING.queries };
    for (const [name, w] of Object.entries(words)) {
      expect(manual(BUILDING, ABOUT_BUILDING)).toContain(w.example);
      // presets are of the app, whose own tests make this one
      if (name === 'make') continue;
      const on =
        name === 'split' ? run('add({ role: "ridge", material: "50x200", from: [0, 0, 0], to: [4000, 0, 0] })', ready, 5).state : ready;
      expect(() => run(w.example, on, 9), `${name}: ${w.example}`).not.toThrow();
    }
  });

  it('gives the cutting map, and the guide calls pieces the same', () => {
    const made = run('add({ role: "stud", material: "50x150", from: [0, 0, 0], to: [0, 0, 2400] }); copy("stud", [600, 0, 0], 2); add({ role: "stud", material: "50x150", from: [3000, 0, 0], to: [3000, 0, 1200] })').state; // prettier-ignore
    const [board] = run('cuts()', made, 2).value as [{ pieces: unknown; sticks: { count: number; pieces: string[]; lines: unknown }[] }];
    expect(board.pieces).toMatchObject([{ mark: 'A1', count: 3, length: 2400, angles: [0, 0], cutouts: [] }, { mark: 'A2', count: 1, length: 1200 }]); // prettier-ignore
    expect(board.sticks.reduce((n, s) => n + s.count * s.pieces.length, 0)).toBe(4);
    expect(board.sticks[0]!.lines).toContainEqual({ at: 2400, angle: 0, side: 'beyond' });
    expect(run('guide().flatMap((s) => s.pieces.map((p) => p.mark))', made, 2).value).toEqual(['A1', 'A2']);
  });

  it('keeps what is taken off crooked ends only when somebody asked for it', () => {
    const asked = run('settings({ trim: 15 })').state;
    expect(asked.model.settings.trim).toBe(15);
    expect(fromFile(toFile('', asked.model)).model.settings).toEqual(asked.model.settings);
    expect(run('settings({ trim: 0 })', asked, 2).state.model.settings).toEqual(EMPTY.model.settings);
  });

  it('doubles the number of beams, and of rafters', () => {
    const beams = run('add({ role: "beam", material: "50x200", from: [0, 0, 0], to: [4000, 0, 0] }); copy("beam", [0, 600, 0], 3)').state;
    const r = run('spread("beam", { times: 2 }); count("beam")', beams, 2);
    expect(r.value).toBe(8);
    const ys = r.state.model.items.flatMap((i) => (i.kind === 'member' ? [i.start.y] : [])).sort((a, b) => a - b);
    expect(ys[0]).toBeCloseTo(0);
    expect(ys[7]).toBeCloseTo(1800);
    for (const [k, y] of ys.entries()) expect(y).toBeCloseTo((1800 / 7) * k, 3);
    const before = run('count("rafter")', HOUSE).value as number;
    expect(run('spread("rafter", { times: 2 }); count("rafter")', HOUSE, 2).value).toBe(before * 2);
  });

  it('writes down what it did as a script that does it again', () => {
    const source = `
      const id = container({ size: "20", clamps: "top" })
      roof({ on: id, shape: "mono", name: "Cover" })
      set("rafter", { material: "50x200" })
      for (const b of find("beam")) if (b.length > 3000) move(b, [0, 0, 10])
      site({ code: "ru", snow: 2, wind: 0.3, soil: "firm", frost: 1.4 })
    `;
    const once = run(source);
    expect(run(writeScript(once.commands)).state).toEqual(once.state);
    expect(once.commands.length).toBe(4 + (run(`${source}\nfind("beam").filter((b) => b.length > 3000).length`).value as number));
  });

  it('takes the clamps of a container wherever it goes, and leaves those of others and of a roof', () => {
    const two = 'const a = container({ size: "20", clamps: "all" }); const b = container({ size: "20", clamps: "top", at: [9000, 0, 0] })';
    /** How many clamps are in a fitting of some container, and how many there are. */
    const seated = (source: string) => {
      const { items } = run(`${two}\n${source}`).state.model;
      const holes = items.flatMap((i) => (i.kind === 'box' ? fittingPoints(i) : []));
      const clamps = items.flatMap((i) => (i.kind === 'part' && i.part === 'corner-clamp' ? [i.at] : []));
      return [clamps.filter((c) => holes.some((h) => dist(h, c) < 1)).length, clamps.length];
    };
    expect(seated('')).toEqual([12, 12]);
    expect(seated('remove(a)')).toEqual([4, 4]);
    expect(seated('remove(a); remove(b)')).toEqual([0, 0]);
    expect(seated('move(a, [0, 7000, 500])')).toEqual([12, 12]);
    expect(seated('copy(a, [0, 7000, 0], 2)')).toEqual([28, 28]);
    expect(seated('turn(a)')).toEqual([12, 12]);
    // those of a roof are taken away with the roof
    expect(seated('roof({ on: b }); remove(b)')).toEqual([8, 12]);
    expect(seated('roof({ on: b, name: "R" }); remove(b); remove("R")')).toEqual([8, 8]);
  });

  it('tells what holds and what does not', () => {
    const cover = run(
      'roof({ on: "new:20-standard", shape: "mono" }); site({ code: "ru", snow: 2.4, wind: 0.3, soil: "gravel", frost: 1 })',
    ).state;
    type Said = { state: string; parts: { role: string; use: number; better?: string }[] }[];
    const [weak] = run('remake("roof-n1-1", { rafter: "50x100", rafterSpacing: 1200 }); check()', cover, 2).value as unknown as Said;
    const rafter = weak!.parts.find((x) => x.role === 'rafter')!;
    expect(weak!.state).toBe('no');
    expect(rafter.use).toBeGreaterThan(1);
    expect(run('check()[0].wants').value).toBeTruthy();
  });

  it('makes a house again with something different, and its roof with it', () => {
    const wide = run('remake("House", { width: 5000 }); move("all", [1000, 0, 0]); remake("house", { height: 3000 })', HOUSE, 2);
    const box = run('box("Roof")', wide.state, 3).value as unknown as { min: number[]; size: number[] };
    const old = run('box("Roof")', HOUSE, 3).value as unknown as { min: number[]; size: number[] };
    expect(box.size[1]).toBeGreaterThan(old.size[1]! + 900);
    expect(box.min[0]! - old.min[0]!).toBeCloseTo(1000, 0);
    expect(run('remake("Roof", { rafterSpacing: 300 }); count("rafter")', HOUSE, 2).value).toBeGreaterThan(run('count("rafter")', HOUSE).value as number); // prettier-ignore
    expect(says('remake("Barn", {})', HOUSE)).toContain('"House", "Roof"');
    expect(says('remake("Roof", { rafterSpacing: "wide" })', HOUSE)).toContain('number');
    // turned, it is still the same house, as long along its front
    const turned = run('turn("House"); remake("House", { length: 7000 }); box("House")', HOUSE, 4).value as unknown as { size: number[] };
    expect(turned.size[1]).toBeGreaterThan(6900);
  });

  it('says what is wrong in words that help', () => {
    expect(says('move("rafter", [0, 0, 1])')).toBe('the project is empty');
    expect(says('move("wing", [0, 0, 1])', HOUSE)).toContain('"rafter"');
    expect(says('move("rafter", 5)', HOUSE)).toContain('[x, y, z]');
    expect(says('add({ role: "beam", material: "gold", from: [0, 0, 0], to: [1, 0, 0] })')).toContain('materials()');
    expect(says('add({ role: "beam", material: "50x200", start: [0, 0, 0] })')).toContain('there is no "start"');
    expect(says('add({ role: "beam", material: "50x200", from: [0, 0, 0] })')).toContain('missing');
    expect(says('roof({ on: "Moon" })', HOUSE)).toContain('"House"');
    expect(says('site({ soil: "cheese" })')).toContain('"firm"');
    expect(says('container({ size: "5" })')).toContain('"20"');
    expect(says('set("rafter", { size: [1, 1, 1] })', HOUSE)).toContain('none of these');
    expect(says('spread("ridge", { count: 3 })', run('add({ role: "ridge", material: "50x200", from: [0, 0, 0], to: [4000, 0, 0] })').state)).toContain('copy'); // prettier-ignore
  });

  it('changes a site and land bit by bit', () => {
    const r = run(
      `land(${JSON.stringify(LAND)}); land({ turn: 30 }); site({ code: "ru", soil: "firm", frost: 1.4 }); site({ code: "eu" })`,
    );
    expect(r.state.model.land).toEqual({ ...LAND, turn: 30 });
    expect(r.state.model.site).toMatchObject({ code: 'eu', soil: 'firm', frost: 1.4 });
    expect(run('land(null)', r.state, 2).state.model.land).toBeUndefined();
  });
});

describe('the world as text', () => {
  const full = run(`
    container({ size: "20", clamps: "all", at: [9000, 0, 0] })
    piles({ columns: 2, rows: 2, at: [0, -4000, 200] })
    land(${JSON.stringify({ ...LAND, levels: [0, null, 200, 300] })})
    site({ code: "ru", snow: 2, wind: 0.3, frost: 1.4 })
    settings({ kerf: 5 })
    price({ "ru-50x200": { value: 18000, per: "m3" } })`, HOUSE, 2).state; // prettier-ignore

  it('is saved and opened without a loss', () => {
    const text = toFile(full.name, full.model);
    const back = fromFile(text);
    expect(toFile(back.name, back.model)).toBe(text);
    expect(back.model.items).toHaveLength(full.model.items.length);
    expect(back.model.land).toEqual(full.model.land);
    expect(back.model.settings).toEqual(full.model.settings);
    expect(back.model.groups).toEqual(full.model.groups);
    expect(text.split('\n').length).toBeGreaterThan(full.model.items.length);
  });

  it('is what world() gives and load() takes', () => {
    expect(run('const w = world(); load(w); world().things.length === w.things.length', full, 3).value).toBe(true);
    expect(says('load({ things: [] })')).toContain('not a project');
    expect(says('load({ solsmith: 99, things: [] })')).toContain('newer');
  });

  it('still opens what older versions saved', () => {
    const old = JSON.stringify({ kind: 'buildkit.framing', version: 4, name: 'Old', model: HOUSE.model });
    expect(fromFile(old)).toEqual({ name: 'Old', model: HOUSE.model });
    expect(() => fromFile('{"kind":"buildkit.framing","version":5}')).toThrow();
    expect(() => fromFile('no')).toThrow();
  });
});

describe('the history of a project', () => {
  it('undoes, redoes and is stored', () => {
    const t = new Timeline(BUILDING);
    let log = t.begin(EMPTY);
    log = t.do(log, [act('container', { size: '20' })]).log;
    const { log: done, state } = t.do(log, [act('roof', { name: 'Cover' }), act('move', 'Cover', [0, 0, 5])]);
    const undone = t.go(done, done.at - 1);
    expect(t.at(undone).model.items).toHaveLength(1);
    expect(t.at(t.go(undone, undone.at + 1))).toEqual(state);
    const stored = JSON.parse(JSON.stringify(done)) as unknown;
    const back = new Timeline(BUILDING).restore(stored, state, (raw) => raw as Project);
    expect(back.steps).toHaveLength(2);
    expect(new Timeline(BUILDING).at(back)).toEqual(state);
  });
});

describe('on the land', () => {
  /** Falls 1 in 10 to the west, 40 × 20 m, its middle at 0, 0. */
  const slope = {
    name: 'Slope',
    step: 1000,
    columns: 41,
    rows: 21,
    levels: Array.from({ length: 41 * 21 }, (_, k) => 50_000 + (k % 41) * 100),
    at: { x: 20_000, y: 10_000 },
    turn: 0,
    zero: 52_000,
  };
  const built = run('container({ size: "20", at: [0, 0, 300] }); piles({ columns: 2, rows: 1, stepX: 5000, at: [0, 0, 300] })').state;
  const ON = { ...built, model: { ...built.model, land: slope } };

  it('level 0 is where the ground under the building says', () => {
    const zero = (z: string) => run(`land({ zero: "${z}" })`, ON).state.model.land!.zero;
    // the container is 6058 long
    expect([zero('lowest'), zero('highest'), zero('average')]).toEqual([52_000, 52_606, 52_303]);
    expect(says('land({ zero: "top" })', ON)).toContain('"highest"');
    expect(says('land({ zero: "highest" })')).toContain('no land yet');
    expect(says('levelPlace({})')).toContain('no land yet');
  });

  it('piles go as deep as they have to, and keep their heads', () => {
    const { state } = run('land({ zero: "highest" }); fitToGround("all", { depth: 2000 })', ON);
    const { value } = run('standing()', state);
    expect(value).toMatchObject([
      { kind: 'pile', above: 906 },
      { kind: 'pile', above: 406 },
    ]);
    for (const s of value as { depth: number }[]) expect(s.depth).toBeGreaterThanOrEqual(2000);
    // the same once more: nothing is left to do
    expect(run('fitToGround()', run('fitToGround()', ON).state).state).toEqual(run('fitToGround()', ON).state);
  });

  it('fresh fill holds no pile', () => {
    const p = run('levelPlace({ level: 500, margin: 1000 }); fitToGround("pile", { depth: 2000 }); standing()', ON);
    for (const s of p.value as { at: [number, number]; ground: number; depth: number; needs: number }[]) {
      expect(s.ground).toBe(500);
      const fill = 500 - s.at[0] / 10; // from the land as it was
      expect(s.depth).toBeGreaterThanOrEqual(2000 + fill);
      expect(s.needs).toBeCloseTo(2200 + fill, 0);
    }
  });

  it('tells which piles are not sold long enough', () => {
    expect(run('fitToGround("pile", { depth: 30000 })', ON).value).toHaveLength(2);
    expect(says('fitToGround("pile", { depth: -5 })', ON)).toContain('100 mm');
  });

  it('a post reaches the ground, but one on a pile or a container does not', () => {
    const p = run(
      `add({ role: "post", material: "ru-150x150", from: [-10000, 0, 0], to: [-10000, 0, 2500] })
       add({ role: "post", material: "ru-150x150", from: [0, 0, 300], to: [0, 0, 2500] })
       fitToGround("post"); find("post").map((x) => x.length)`,
      ON,
      2,
    );
    expect(p.value).toEqual([3500, 2200]);
  });

  it('a level place takes as much as it gives', () => {
    const p = run('levelPlace({ margin: 1000 }); earthwork()', ON);
    const e = p.value as { cut: number; fill: number; level: number };
    expect(e.level).toBeCloseTo(303, -1);
    expect(e.cut).toBeGreaterThan(5);
    expect(Math.abs(e.cut - e.fill)).toBeLessThan(0.5);
    expect(run('ground([0, 0]) == ground([6000, 2000])', p.state).value).toBe(true);
    // lower means more to dig; the place stays where it is
    const low = run('levelPlace({ level: 0 }); earthwork()', p.state);
    expect((low.value as { cut: number }).cut).toBeGreaterThan(e.cut);
    expect(low.state.model.land!.pad).toMatchObject({ min: p.state.model.land!.pad!.min, bank: 2 });
    expect(run('levelPlace(null)', low.state).state.model.land).toEqual(slope);
  });
});
