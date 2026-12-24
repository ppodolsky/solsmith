import { vec } from '@buildkit/geometry/vec3';
import { runScript } from '@buildkit/script/run';
import type { Json } from '@buildkit/script';
import { describe, expect, it } from 'vitest';
import { fromFile, toFile, worldOf } from '../file/world';
import { emptyModel, type FramingModel, type Item, type Part } from '../model/model';
import { findMaterial, type BuiltInId } from '../materials/presets';
import { BUILDING } from '../script';
import { heatOf } from '../heat';
import { holesOf } from './holes';
import { airReportOf, ductGroupOf, ductSetsOf, type AirReport } from './index';

/** Air in whole houses and in ducts drawn by hand, against numbers that can be told without the program. */
const find = (id: string) => findMaterial(id);
const PLACES = { ru: 'Москва', eu: 'Lahti, Finland', us: 'Minneapolis, MN', ca: 'Winnipeg, MB' } as const;
type Where = keyof typeof PLACES;
const run = (at: Where, source: string) =>
  runScript(
    `site({ code: "${at}", place: "${PLACES[at]}", soil: "firm" }); ${source}`,
    { name: '', model: emptyModel(at as BuiltInId) },
    BUILDING,
    { step: 1 },
  );
const make = (at: Where, source: string): FramingModel => run(at, source).state.model;
const report = (m: FramingModel): AirReport => airReportOf(m, find)!;
const WINDOWS = `[
  { wall: "front", kind: "window", offset: 1500, width: 1200, height: 1400, sill: 900 },
  { wall: "back", kind: "window", offset: 5000, width: 1200, height: 1400, sill: 900 },
  { wall: "front", kind: "door", offset: 5000, width: 900, height: 2100, sill: 0 }]`;
const HOUSE = `house({ warm: true, length: 9000, width: 7000, name: "H", openings: ${WINDOWS} }); roof({ on: "H", shape: "gable", pitch: 35 });`;
const day = (r: AirReport, name: string) => r.days.find((d) => d.day === name)!;
const sum = (list: readonly { in: number; out: number }[], k: 'in' | 'out') => list.reduce((s, p) => s + p[k], 0);

describe('air by itself', () => {
  it('is not enough in a tight house, and is with the ducts and inlets that are proposed', () => {
    const bare = report(make('ru', HOUSE));
    expect(bare.drawn).toBe('none');
    expect(bare.ok).toBe(false);
    const aired = report(make('ru', `${HOUSE} ducts({ kind: "natural" });`));
    expect(aired.drawn).toBe('natural');
    expect(aired.ok).toBe(true);
    expect(aired.faults).toEqual([]);
    expect(aired.ducts!.risers).toHaveLength(3);
    // a kilogram that comes in goes out again
    for (const d of aired.days) {
      expect(d.converged).toBe(true);
      const [a, b] = [sum(d.passages, 'in'), sum(d.passages, 'out')];
      expect(Math.abs(a - b)).toBeLessThan(0.5 + a * 0.001);
    }
  });

  it('rises in a duct as fast as a chimney does by hand', () => {
    // a container with one wide-open wall stands for no resistance but that of the duct
    const m = make(
      'ru',
      `container({ size: "20" }); warmth({ inside: 20 });
       ducts({ kind: "natural", outlets: [{ room: "bath", x: 3000, y: 1200, flow: 50, d: 160 }], vents: [
         { side: "front", along: 1000, up: 200, d: 900, d2: 300 }, { side: "front", along: 2500, up: 200, d: 900, d2: 300 },
         { side: "front", along: 4000, up: 200, d: 900, d2: 300 }] });`,
    );
    const r = report(m);
    const [riser] = r.ducts!.risers;
    const { low, high, length, local } = riser!;
    // from the inlets at 0.2 m over the floor to the cowl, 353/T by the gas law
    const inlet = m.items.find((i): i is Part => i.kind === 'part' && i.part === 'grille')!.at.z;
    const rise = (high.z - inlet) / 1000;
    const [cold, warm] = [353 / 278.15, 353 / 293.15];
    const lift = 9.81 * rise * (cold - warm);
    expect(length).toBeCloseTo((high.z - low.z) / 1000, 6);
    // λ of a smooth duct at such a speed is about 0.026
    const speed = Math.sqrt((2 * lift) / (warm * (local + (0.026 * length) / 0.16)));
    const flow = speed * (Math.PI / 4) * 0.16 ** 2 * 3600;
    const out = day(r, 'calm').passages.find((p) => p.by === 'riser')!.out;
    expect(out / flow).toBeGreaterThan(0.94);
    expect(out / flow).toBeLessThan(1.04);
  });

  it('comes through open windows on two sides many times faster than on one', () => {
    const one = WINDOWS.replace('"back"', '"front"').replace('offset: 5000, width: 1200', 'offset: 3200, width: 1200');
    const flows = (openings: string) =>
      run('ru', `${HOUSE.replace(WINDOWS, openings)} airflow("H", { outside: 25, inside: 25, wind: 3, from: 180, windows: "open" }).fresh`)
        .value as number;
    const [across, side] = [flows(WINDOWS), flows(one)];
    expect(side).toBeGreaterThan(0);
    expect(across / side).toBeGreaterThan(3);
  });
});

describe('ducts with a fan', () => {
  const duct = (id: string, a: readonly [number, number, number], b: readonly [number, number, number], material = 'x-duct-125'): Item => ({
    id, kind: 'member', role: 'duct', material, start: vec(...a), end: vec(...b), roll: 0, cutStart: 0, cutEnd: 0,
  }) as unknown as Item; // prettier-ignore
  const part = (id: string, name: Part['part'], at: readonly [number, number, number], more: Partial<Part> = {}): Item => ({
    id,
    kind: 'part',
    part: name,
    at: vec(...at),
    turn: 0,
    d: 125,
    ...more,
  });

  it('lose what a sum by hand does', () => {
    // 5 m of Ø 125 with 100 m³/h: 2.26 m/s, ½ρv² = 3.07 Pa; the valve and the hood take 4 of it each, friction 0.56 Pa/m
    const items = [
      duct('a', [0, 0, 0], [5000, 0, 0]),
      part('v', 'valve-out', [0, 0, 0], { flow: 100 }),
      part('f', 'duct-fan', [4000, 0, 0]),
      part('h', 'air-exhaust', [5000, 0, 0]),
    ];
    const [drive] = ductSetsOf(items, find)!.drives;
    expect(drive!.flow).toBe(100);
    expect(drive!.pressure).toBeGreaterThan(0.93 * (8 * 3.07 + 5 * 0.56));
    expect(drive!.pressure).toBeLessThan(1.07 * (8 * 3.07 + 5 * 0.56));
    // the air it moves by the pressure, over what such a fan makes of its electricity
    expect(drive!.watts).toBeCloseTo(((100 / 3600) * drive!.pressure) / 0.26, 6);
  });

  it('are balanced by the valves of the nearer rooms', () => {
    for (const at of ['ru', 'us'] as const) {
      const r = report(make(at, `${HOUSE} ducts({ kind: "recuperator" });`));
      expect(r.drawn).toBe('recuperator');
      expect(r.ok).toBe(true);
      expect(r.ducts!.loose).toEqual([]);
      expect(r.ducts!.drives.map((d) => d.way).sort()).toEqual(['in', 'out']);
      for (const d of r.ducts!.drives) {
        for (const o of d.outlets) expect(o.loss + o.damper).toBeCloseTo(d.pressure, 6);
        expect(d.flow).toBeCloseTo(r.boost, 0);
      }
    }
  });

  it.each(['ru', 'eu', 'us', 'ca'] as const)('are laid without a word against them: %s', (at) => {
    for (const [kind, route] of [
      ['fans', 'ceiling'],
      ['fans', 'attic'],
      ['recuperator', 'ceiling'],
      ['recuperator', 'attic'],
    ]) {
      const r = report(make(at, `${HOUSE} ducts({ kind: "${kind}", route: "${route}" });`));
      expect(r.ok, `${kind} ${route}`).toBe(true);
      expect(r.faults.map((f) => f.code), `${kind} ${route}`).toEqual([]); // prettier-ignore
    }
  });

  it('say when a valve hangs on nothing and when a fan has no inlets', () => {
    const m = make('ru', `${HOUSE} ducts({ kind: "fans", vents: [] });`);
    expect(report(m).faults.map((f) => f.code)).toContain('sucks');
    const cut = { ...m, items: m.items.filter((i) => i.kind !== 'part' || i.part !== 'air-exhaust') };
    expect(report(cut).faults.map((f) => f.code)).toContain('loose');
  });

  it('tell of a hole that is more than a third of a joist', () => {
    // ø 100 through 50 × 200: 100 > 200 / 3
    const joist = { ...duct('j', [0, 0, 0], [0, 4000, 0]), role: 'joist', material: 'ru-50x200' } as Item;
    const items = [joist, duct('d', [-500, 2000, 0], [500, 2000, 0], 'x-duct-100')];
    const m = { ...make('ru', HOUSE), groups: [] };
    const r = airReportOf({ ...make('ru', `${HOUSE} ducts({ kind: "fans" });`) }, find)!;
    expect(r.holes.every((h) => h.state === 'ok')).toBe(true);
    expect(holesOf({ ...m, items }, items, find)).toEqual([{ id: 'd', stick: 'j', through: 'joist', d: 100, state: 'tooBig' }]);
  });
});

describe('closed spaces', () => {
  const RAISED = 'house({ warm: true, foot: "joists", length: 9000, width: 7000, name: "H", at: [0, 0, 600] }); piles({ under: "H" });';
  const crawl = (m: FramingModel) => report(m).closed.find((c) => c.kind === 'crawl');
  const SKIRT = [
    [0, 0, 9000, 0],
    [9000, 0, 9000, 7000],
    [9000, 7000, 0, 7000],
    [0, 7000, 0, 0],
  ]
    .map(
      ([a, b, c, d]) =>
        `add({ role: "sheathing", material: "ru-osb-9", points: [[${a}, ${b}, 0], [${c}, ${d}, 0], [${c}, ${d}, 600], [${a}, ${b}, 600]] });`,
    ) // prettier-ignore
    .join('\n');

  it('under a floor on piles are open until somebody closes them', () => {
    expect(crawl(make('ru', RAISED))!.state).toBe('open');
  });
  it('take 1/400 of the floor by SP 54, at 0.05 m² each, and a tap adds them', () => {
    const closed = make('ru', RAISED + SKIRT);
    const before = crawl(closed)!;
    expect(before.state).toBe('less');
    // 63 m² / 400
    expect(before.want.free).toBeCloseTo(0.1575, 4);
    const after = crawl(make('ru', `${RAISED} ${SKIRT} crawlVents("H");`))!;
    expect(after.state).toBe('ok');
    expect(after.has).toBeGreaterThanOrEqual(0.1575);
  });
});

describe('a container', () => {
  it('has grilles low on one side and high on the other, and air goes through by itself', () => {
    const r = report(make('eu', 'container({ size: "20" }); ducts();'));
    expect(r.isBox).toBe(true);
    expect(r.want).toBeNull();
    const calm = day(r, 'calm').passages.filter((p) => p.by === 'vent');
    const [low, high] = [calm.filter((p) => p.in > 0), calm.filter((p) => p.out > 0)];
    expect([low.length, high.length]).toEqual([2, 2]);
    // wind at a corner goes in on one side and out on the other
    expect(day(r, 'wind').fresh).toBeGreaterThan(50);
    expect(Math.max(...low.map((p) => p.at.z))).toBeLessThan(Math.min(...high.map((p) => p.at.z)));
  });
});

describe('ducts of a project', () => {
  it('are kept in the file and come back the same', () => {
    const m = make('ru', `${HOUSE} ducts({ kind: "recuperator" });`);
    const back = fromFile(toFile('x', m)).model;
    const airOf = (x: FramingModel) => JSON.stringify(worldOf('x', x).things.filter((t) => t.group?.startsWith('ducts-')));
    expect(airOf(back) === airOf(m)).toBe(true);
    expect(ductGroupOf(back, report(back).key)!.made).toEqual(ductGroupOf(m, report(m).key)!.made);
    expect(back.items.filter((i) => i.group?.startsWith('ducts-')).length).toBeGreaterThan(20);
    expect(report(back).ducts!.metres).toBeCloseTo(report(m).ducts!.metres, 1);
    expect(back.heat).toEqual(m.heat);
  });
  it('follow the house: as proposed for its new size, or where they were along it', () => {
    const usual = make('ru', `${HOUSE} ducts({ kind: "fans" }); remake("H", { length: 12000 });`);
    const direct = make('ru', `${HOUSE.replace('length: 9000', 'length: 12000')} ducts({ kind: "fans" });`);
    const outlets = (m: FramingModel) => (m.groups.find((g) => g.made?.by === 'ducts')!.made!.with.outlets as { x: number; y: number; d?: number }[]); // prettier-ignore
    expect(outlets(usual)).toEqual(outlets(direct));
    expect(usual.items).toHaveLength(direct.items.length);
    const own = `ducts({ kind: "fans", outlets: [{ room: "bath", x: 4500, y: 5000, flow: 170 }] });`;
    const [moved] = outlets(make('ru', `${HOUSE} ${own} remake("H", { length: 12000 });`));
    expect(moved!.x).toBeCloseTo(6000, -1);
    expect(moved!.y).toBe(5000);
  });
  it('go where the house goes', () => {
    const at = (m: FramingModel) => day(report(m), 'calm').fresh;
    const [here, there] = ['', 'move("H", [5000, 3000, 0]); turn("H", 1);'].map((more) => at(make('ru', `${HOUSE} ducts({ kind: "natural" }); ${more}`))); // prettier-ignore
    expect(there).toBeCloseTo(here!, 3);
  });
  it('are one choice with the plan of the house, and are laid anew when that is', () => {
    const m = make('ru', `${HOUSE} ducts({ kind: "fans" }); remake("Ducts", { kind: "recuperator" });`);
    expect(m.heat?.air).toBe('recuperator');
    expect(report(m).drawn).toBe('recuperator');
    expect(typeof heatOf(m, find)).toBe('object');
  });
  it('say what cannot be', () => {
    expect(() => make('ru', `${HOUSE} ducts({ outlets: [{ room: "bath", x: -50, y: 0, flow: 50 }] });`)).toThrow('ductsOutside');
    expect(() => make('ru', 'house({ name: "B" }); ducts({ kind: "fans", route: "attic" });')).toThrow('noAttic');
    expect(() => make('ru', `${HOUSE} ducts({ vents: 5 });`)).toThrow('list');
  });
  it('are told by one question', () => {
    const { value } = run('ru', `${HOUSE} ducts({ kind: "fans" }); airflow("H")`);
    const said = value as Record<string, Json>;
    expect(said.ok).toBe(true);
    expect(said.aired).toBe('fans');
    expect(said.has as number).toBeGreaterThanOrEqual(said.needs as number);
  });
});
