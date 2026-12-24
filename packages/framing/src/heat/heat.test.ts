import { runScript } from '@buildkit/script/run';
import { frostPlaces, weatherAt, type Weather } from '@buildkit/norms';
import { describe, expect, it } from 'vitest';
import { fromFile, toFile } from '../file/world';
import { emptyModel, type FramingModel } from '../model/model';
import { findMaterial, type BuiltInId } from '../materials/presets';
import { BUILDING } from '../script';
import { heatOf, type HeatReport } from './report';
import { plainLayers } from './layers';

/** Whole houses, made the way people make them, against what can be told by hand. */
const find = (id: string) => findMaterial(id);
const PLACES = { ru: '"Москва"', eu: '"Lahti, Finland"', us: '"Minneapolis, MN"', ca: '"Winnipeg, MB"' } as const;
type Where = keyof typeof PLACES;
const make = (at: Where, source: string): FramingModel =>
  runScript(`site({ code: "${at}", place: ${PLACES[at]}, soil: "firm" }); ${source}`, { name: '', model: emptyModel(at as BuiltInId) }, BUILDING, { step: 1 }).state.model; // prettier-ignore
const report = (m: FramingModel): HeatReport => {
  const r = heatOf(m, find);
  if (typeof r === 'string') throw new Error(r);
  return r;
};
const HOUSE = (more = '') => `house({ warm: true, length: 9000, width: 7000, name: "H"${more} });`;
const BUILT = [
  ['frame', 'swedish'],
  ['timber', 'joists'],
  ['masonry', 'finnish'],
] as const;
const ROOF = 'roof({ on: "H", shape: "gable", pitch: 35 });';
const face = (r: HeatReport, kind: string) => r.faces.find((f) => f.face.kind === kind)!;
const layers = (r: HeatReport, kind: string) => plainLayers(face(r, kind).pie.layers).map((l) => l.material ?? 'air');

describe('a warm house', () => {
  it.each(['ru', 'eu', 'us', 'ca'] as const)('holds by the code of the place as it is made: %s', (at) => {
    for (const [wall, foot] of BUILT) {
      // prettier-ignore
      const r = report(make(at, `${HOUSE(`, wall: "${wall}", foot: "${foot}"`)} ${ROOF}`));
      const bad = r.faces.filter((f) => !f.holds || f.damp?.state === 'wet' || (f.skin?.spare ?? 0) < 0);
      expect(bad.map((f) => f.face.id), `${wall} on ${foot}`).toEqual([]); // prettier-ignore
      expect(r.verdict).toBe('ok');
      expect(r.envelope.missing).toEqual([]);
      // no more insulation than asked for: two boards or so
      for (const f of r.faces) if (f.want && f.face.kind !== 'slab') expect(f.r / f.want.r).toBeLessThan(1.5);
    }
  });

  // where it is coldest, hottest and dampest
  it.each(['ru', 'eu', 'us', 'ca'] as const)(
    'holds and stays dry at the ends of the climate: %s',
    (code) => {
      const all = frostPlaces(code).flatMap(({ id }) => weatherAt(code, id) ?? []);
      const top = (of: (w: Weather) => number) => all.reduce((a, b) => (of(b) > of(a) ? b : a)).place;
      const ends = new Set([top((w) => -w.design), top((w) => Math.min(...w.monthly)), top((w) => Math.max(...w.vapour))]);
      for (const place of ends)
        for (const [wall, foot] of BUILT) {
          const source = `site({ code: "${code}", place: ${JSON.stringify(place)}, soil: "firm" }); ${HOUSE(`, wall: "${wall}", foot: "${foot}"`)} ${ROOF}`;
          const r = report(runScript(source, { name: '', model: emptyModel(code) }, BUILDING, { step: 1 }).state.model);
          expect(r.verdict, `${place}: ${wall}`).toBe('ok');
        }
    },
    30_000,
  );

  it('gets cladding over a gap where render would keep the water in', () => {
    const at = (place: string) =>
      runScript(`site({ code: "ru", place: "${place}", soil: "firm" }); ${HOUSE(', wall: "masonry"')}`, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model; // prettier-ignore
    expect(layers(report(at('Барнаул')), 'wall').at(-1)).toBe('x-windproof');
    expect(layers(report(at('Краснодар')), 'wall').at(-1)).toBe('x-render');
  });

  it('has its layers in the order builders put them', () => {
    const r = report(make('ru', `${HOUSE()} ${ROOF}`));
    expect(layers(r, 'wall')).toEqual(['x-gypsum-12.5', 'air', 'x-vapour', 'ru-wool-150', 'ru-osb-12', 'x-facade-50', 'x-windproof']);
    expect(face(r, 'wall').pie.isVented).toBe(true);
    expect(layers(r, 'ceiling')).toEqual(['x-gypsum-12.5', 'air', 'x-vapour', 'x-cellulose']);
  });

  it('loses what its surfaces and its air take, worked out by hand', () => {
    const r = report(make('ru', `${HOUSE(', fit: false')} ${ROOF}`));
    const cold = r.inside - r.weather.design;
    // outer sizes for the ceiling and the walls less their openings
    expect(face(r, 'ceiling').face.area).toBeCloseTo(63, 1);
    const walls = r.faces.filter((f) => f.face.kind === 'wall').reduce((s, f) => s + f.face.area, 0);
    const openings = r.units.reduce((s, x) => s + x.unit.area, 0);
    const high = (r.envelope.volume / r.envelope.floor) * 32;
    expect(walls + openings).toBeCloseTo(high, 0);
    const own = r.faces.filter((f) => f.damp).reduce((s, f) => s + (f.face.area / f.r) * cold, 0);
    expect(r.peaks.surfaces).toBeGreaterThan(own);
    expect(r.peaks.surfaces - own).toBeLessThan(0.35 * r.peaks.surfaces); // the ground
    expect(r.peak).toBeCloseTo(r.peaks.surfaces + r.peaks.units + r.peaks.air, 6);
    expect(r.year).toBeCloseTo(r.months.reduce((s, m) => s + m.heating, 0), 6); // prettier-ignore
    expect(r.months[0]!.heating).toBeGreaterThan(r.months[3]!.heating);
    expect(r.months[6]!.heating).toBeLessThan(0.02 * r.year);
  });

  it('counts what was changed by hand, not what it was made from', () => {
    const m = make('ru', `${HOUSE()} ${ROOF}`);
    const before = report(m);
    const cut = { ...m, items: m.items.filter((i) => !(i.kind === 'panel' && i.material === 'ru-wool-150')) };
    const after = report(cut);
    expect(face(after, 'wall').r).toBeLessThan(face(before, 'wall').r - 2);
    expect(after.verdict).toBe('bad');
  });

  it('gets wet inside when the film is on the cold side', () => {
    const good = `${HOUSE(', fit: false')} ${ROOF}`;
    const bad = good.replace(
      'warm: true',
      'warm: true, inside: [{ material: "x-gypsum-12.5" }], outside: [{ material: "x-vapour" }, { material: null, batten: "ru-50x50" }, { material: "x-boards-20" }]',
    );
    expect(face(report(make('ru', good)), 'wall').damp!.state).toBe('dry');
    expect(face(report(make('ru', bad)), 'wall').damp!.state).toBe('wet');
  });

  it('comes of a bare one that is there, whose size and frame stay', () => {
    const bare = 'house({ length: 8000, width: 6000, stud: "50x200", plate: "50x200", name: "H" });';
    expect(report(make('ru', bare)).verdict).toBe('open');
    const warm = make('ru', `${bare} remake("H", { warm: true })`);
    const { spec } = report(warm).envelope;
    expect([spec.length, spec.stud, spec.base?.kind]).toEqual([8000, 'ru-50x200', 'swedish']);
    expect(report(warm).verdict).toBe('ok');
  });

  it('can have warm rafters instead of a ceiling', () => {
    const r = report(make('ru', `${HOUSE(', ceiling: null')} roof({ on: "H", shape: "gable", pitch: 35, warm: true });`));
    expect(r.verdict).toBe('ok');
    const slopes = r.faces.filter((f) => f.face.kind === 'roof');
    expect(slopes).toHaveLength(2);
    // both together are the plan of the house over the cosine of the slope
    expect(slopes.reduce((s, f) => s + f.face.area, 0)).toBeCloseTo(63 / Math.cos((35 * Math.PI) / 180), -0.3);
    expect(layers(r, 'roof')).toEqual(['x-gypsum-12.5', 'air', 'x-vapour', 'x-pir-50', 'ru-wool-150']);
  });

  it.each([
    ['Бердск', 'masonry'], // half a board too few, and wet under its render
    ['Томск', 'frame'], // a board under the slab too few or too many
    ['Петрозаводск', 'frame'],
  ])('comes to rest where every surface holds: %s, %s', (place, wall) => {
    const source = `site({ code: "ru", place: "${place}" }); house({ warm: true, wall: "${wall}", name: "H" })`;
    const r = report(runScript(source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model);
    expect(r.verdict).toBe('ok');
  });

  it('says what is missing instead of a number that is not true', () => {
    expect(heatOf(emptyModel('ru'), find)).toBe('noHouse');
    const m = make('ru', 'house({ length: 6000, width: 4000, name: "H" })');
    expect(heatOf({ ...m, site: { ...m.site!, place: 'Nowhere' } }, find)).toBe('noPlace');
    const r = report(m);
    expect(r.verdict).toBe('open');
    expect(r.envelope.missing).toContain('lid');
  });
});

describe('air', () => {
  const at = (plan: string) => report(make('ru', `warmth(${plan}); ${HOUSE()} ${ROOF}`)).air;

  it('takes less heat with a recuperator, by the share it gives back', () => {
    const [open, back] = [at('{ air: "natural", leak: 0 }'), at('{ air: "recuperator", back: 0.8, leak: 0 }')];
    expect(back.perKelvin / open.perKelvin).toBeCloseTo((back.always / open.always) * 0.2, 5);
    expect(back.fans).toBeGreaterThan(0);
    expect(open.fans).toBe(0);
  });

  it('needs its heater against ice later when it gives moisture back too', () => {
    const [dry, moist] = [at('{ recuperator: "counter" }'), at('{ recuperator: "membrane" }')];
    expect(moist.ice!).toBeLessThan(dry.ice!);
    expect(moist.preheat).toBeLessThan(dry.preheat);
  });

  it('pays for its ice and its fans before it saves anything', () => {
    const { kinds, winter, back, electricity } = at('{ recuperator: "counter" }');
    expect(kinds.map((k) => k.kind)).toEqual(['cross', 'counter', 'membrane', 'wheel']);
    expect(winter!.net).toBeLessThan(back - 0.05);
    expect(winter!.net).toBeGreaterThan(back - 0.25);
    expect(winter!.factor).toBeGreaterThan(3);
    // what passes moisture freezes later, and keeps the rooms from getting dry
    const [counter, wheel] = [kinds[1]!, kinds[3]!];
    expect(wheel.heater).toBeLessThan(counter.heater / 5);
    expect(wheel.humidity).toBeGreaterThan(counter.humidity + 0.05);
    expect(electricity[0]!).toBeGreaterThan(electricity[6]! * 1.5);
  });

  it('goes by the data sheet of a recuperator until another kind is taken', () => {
    const plan = (script: string) => make('ru', script).heat!;
    expect(at('{ back: 0.9, power: 0.3 }').winter).toMatchObject({ kind: 'counter', back: 0.9 });
    const other = plan('warmth({ back: 0.9, power: 0.3 }); warmth({ recuperator: "wheel" })');
    expect(other.recuperator).toBe('wheel');
    expect(other.back).toBeUndefined();
    expect(at('{ air: "fans" }').winter).toBeNull();
  });

  it('comes in where people sleep and goes out where it is damp, as much one way as the other', () => {
    const { outlets, boost } = at('{ air: "recuperator", bedrooms: 3 }');
    const sum = (way: 'in' | 'out') => outlets.reduce((s, o) => s + (o.way === way ? o.flow * o.count : 0), 0);
    expect(sum('in')).toBeCloseTo(boost, 5);
    expect(sum('out')).toBeLessThanOrEqual(boost + 1e-6);
    expect(outlets.find((o) => o.room === 'bedroom')).toMatchObject({ way: 'in', count: 3 });
  });
});

describe('sun', () => {
  const sun = (north: number) => report(make('ru', `warmth({ north: ${north} }); ${HOUSE()} ${ROOF}`)).units.filter((x) => x.unit.kind === 'window').map((x) => x.sun!); // prettier-ignore

  it('turns with the house', () => {
    // the only window is on the right-hand side
    const [a, b] = [sun(0)[0]!, sun(90)[0]!];
    const turned = (((b.looks - a.looks) % 360) + 360) % 360;
    expect([90, 270]).toContain(Math.round(turned));
    expect(a.gains.reduce((s, g) => s + g, 0)).not.toBeCloseTo(b.gains.reduce((s, g) => s + g, 0), 0); // prettier-ignore
  });
});

describe('windows', () => {
  const at = (window: string) => report(make('ru', `${HOUSE(`, window: "${window}", fit: false`)} ${ROOF}`));
  const first = (window: string) => at(window).units.find((x) => x.unit.kind === 'window')!;

  it('are judged by what is declared, and lose heat by their size', () => {
    const x = first('x-window-3');
    expect(x.holds).toBe(1 / x.unit.material.u >= x.want!.r * 0.995);
    expect(x.u).not.toBe(x.unit.material.u);
    expect(x.loss).toBeGreaterThan(x.u * x.unit.area * 40);
  });

  it('mist over with plain glass, and stay clear with warm glass', () => {
    const [plain, best] = [first('x-window-plain'), first('x-window-best')];
    expect(plain.glass!.mists).toBe(true);
    expect(best.glass!.mists).toBe(false);
    expect(best.glass!.inside).toBeGreaterThan(plain.glass!.inside + 8);
    expect(plain.winter.lost).toBeGreaterThan(2 * best.winter.lost);
    expect(plain.winter.sun).toBeGreaterThan(best.winter.sun);
  });

  it('are swapped for better ones of the same frame when the house is fitted', () => {
    const r = report(make('ru', `${HOUSE(', window: "x-window-alu", fit: true')} ${ROOF}`));
    const { unit, holds } = r.units.find((x) => x.unit.kind === 'window')!;
    expect(holds).toBe(true);
    expect(unit.material.u).toBeLessThan(1.6);
  });
});

describe('heat from the ground', () => {
  const with_ = (loop: string) => report(make('ru', `${HOUSE()} ${ROOF} ${loop}`));

  it('sizes the loop so that the ground does not freeze through over the years', () => {
    const r = with_('loop({ kind: "holes" })');
    const g = r.ground!;
    expect(g.ok).toBe(true);
    expect(g.last.whole).toBeLessThanOrEqual(g.first.whole);
    expect(g.last.whole).toBeGreaterThan(3);
    // Moscow: 25 to 45 W from every metre of a hole
    expect(g.perMetre).toBeGreaterThan(15);
    expect(g.perMetre).toBeLessThan(45);
  });

  it('takes a field of a few hundred square metres, under the frost, and gives up where the ground never thaws', () => {
    const at = (place: string) =>
      runScript(`site({ code: "ru", place: "${place}" }); ${HOUSE()} loop({ kind: "field" })`, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model; // prettier-ignore
    const moscow = report(at('Москва'));
    const { loop, ok } = moscow.ground!;
    expect(ok).toBe(true);
    expect((loop.length * loop.width) / 1e6).toBeGreaterThan(100);
    expect((loop.length * loop.width) / 1e6).toBeLessThan(500);
    expect(loop.depth / 1000).toBeGreaterThan(moscow.frost!);
    const yakutsk = report(at('Якутск')).ground!;
    expect(yakutsk.ok).toBe(false);
    expect(yakutsk.metres).toBeLessThan(2000);
  });

  it('says so when a loop is too short, and puts one loop in place of another', () => {
    const r = with_('loop({ kind: "holes", holes: 1, deep: 40000 })');
    expect(r.ground!.ok).toBe(false);
    expect(r.verdict).toBe('bad');
    const m = make('ru', `${HOUSE()} ${ROOF} loop({ kind: "holes" }); loop({ kind: "field" })`);
    expect(m.groups.filter((g) => g.made?.by === 'loop')).toHaveLength(1);
    expect(m.items.some((i) => i.kind === 'member' && i.role === 'probe')).toBe(false);
  });
});

it('keeps who lives there in the file', () => {
  const m = make('ru', 'warmth({ people: 5, air: "recuperator", back: 0.75, north: 20 })');
  expect(fromFile(toFile('x', m)).model.heat).toEqual(m.heat);
  expect(m.heat).toMatchObject({ people: 5, air: 'recuperator', back: 0.75, north: 20 });
});
