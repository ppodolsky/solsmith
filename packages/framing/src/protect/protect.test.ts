import { runScript } from '@buildkit/script/run';
import type { CodeId } from '@buildkit/norms';
import { COATINGS } from '@buildkit/physics';
import { describe, expect, it } from 'vitest';
import { guideOf } from '../assembly/guide';
import { modelOf, worldOf } from '../file/world';
import { PRODUCTS } from '../materials/coatings';
import { findMaterial } from '../materials/presets';
import { emptyModel, type FramingModel, type Role } from '../model/model';
import { orderLines } from '../order/order';
import { takeoff, withCoats } from '../order/takeoff';
import { BUILDING } from '../script';
import { asBought, cansFor, protectionOf, type Why } from './index';

const find = (id: string) => findMaterial(id);
const run = (source: string, from: FramingModel = emptyModel('ru')) => runScript(source, { name: '', model: from }, BUILDING, { step: 1 });
const PRESET = { ru: 'ru', eu: 'eu', us: 'us', ca: 'us' } as const;
const PLACE = { ru: 'Москва', eu: 'Lahti, Finland', us: 'Minneapolis, MN', ca: 'Ottawa, ON' } as const;
const inCountry = (code: CodeId, source: string): FramingModel =>
  run(`site({ code: "${code}", place: "${PLACE[code]}", soil: "firm" }); ${source}`, emptyModel(PRESET[code])).state.model;

const CANOPY =
  'container({ size: "40", at: [0, 0, 300] }); container({ size: "40", at: [0, 7000, 300] }); roof({ shape: "gable", pitch: 15 })';
const WARM =
  'house({ warm: true, length: 9000, width: 7000, name: "H", wall: "frame", foot: "joists", at: [0, 0, 400] }); roof({ on: "H", shape: "gable" })';
/** A post in the open, so many mm over the ground. */
const POST = (z: number) => `add({ role: "post", material: "ru-150x150", from: [0, 0, ${z}], to: [0, 0, 2500] })`;

const whyOf = (m: FramingModel, role: Role): readonly Why[] => [
  ...new Set([...protectionOf(m, find).pieces.values()].filter((g) => g.role === role).map((g) => g.place.why)),
];
const order = (m: FramingModel) => run('order()', m).value as { name: string; litres?: number; count: number }[];

describe('where wood stands', () => {
  it('is read off the model', () => {
    const canopy = inCountry('ru', CANOPY);
    // roofing keeps the rain off battens; the gable ends and eaves get it
    expect(whyOf(canopy, 'batten')).toEqual(['roof']);
    expect(whyOf(canopy, 'fascia')).toContain('rain');
    const house = inCountry('eu', WARM);
    expect(whyOf(house, 'stud')).toEqual(['dry']);
    expect(whyOf(house, 'cladding')).toEqual(['rain']);
    expect(whyOf(house, 'lining')).toEqual(['room']);
  });

  it('gets worse towards the ground', () => {
    const post = (z: number) => protectionOf(run(POST(z)).state.model, find).groups.map((g) => [g.why, g.use]);
    expect(post(0)).toEqual([['ground', '4']]);
    expect(post(150)).toEqual([['splash', '3.2']]);
    // nothing covers its top
    expect(post(1000)).toEqual([['stays', '3.2']]);
  });
});

describe('what wood needs', () => {
  it('goes by the rules of the country', () => {
    const bases = (code: CodeId) => {
      const p = protectionOf(inCountry(code, CANOPY), find);
      return [...new Set(p.groups.filter((g) => g.why === 'roof').map((g) => g.base))];
    };
    expect(bases('ru')).toEqual(['antiseptic']);
    expect(bases('eu')).toEqual(['antiseptic']);
    expect(bases('us')).toEqual(['none']);
    expect(bases('ca')).toEqual(['none']);
  });

  it('is pressure treatment in the ground, by the name used there', () => {
    const grade = (code: CodeId) => protectionOf(inCountry(code, POST(0)), find).groups.map((g) => [g.base, g.grade.en])[0];
    expect(grade('ru')).toEqual(['pressure', 'class 4.1 of SP 28']);
    expect(grade('eu')).toEqual(['pressure', 'UC4, NP5']);
    expect(grade('us')).toEqual(['pressure', 'UC4A']);
    expect(grade('ca')).toEqual(['pressure', 'UC4.1']);
  });

  it('is pressure treatment for the plate on a slab, not for the battens that end there', () => {
    const p = protectionOf(inCountry('us', WARM.replace('joists', 'swedish')), find);
    const on = (role: Role) =>
      new Set([...p.pieces.values()].filter((g) => g.role === role && g.place.why === 'concrete').map((g) => g.base));
    expect([...on('plate')]).toEqual(['pressure']);
    expect([...on('furring')]).toEqual(['none']);
  });

  it('follows the look that is chosen', () => {
    const coats = (says: string) => protectionOf(run(`protect(${says})`, inCountry('eu', WARM)).state.model, find).coats.map((c) => c.id);
    expect(coats('{ outside: "visible", inside: "bare" }')).toContain('stain');
    expect(coats('{ outside: "colour", inside: "white" }')).toEqual(expect.arrayContaining(['primer', 'paint', 'floorOil']));
    expect(coats('{ outside: "grey" }').filter((c) => ['stain', 'paint', 'primer'].includes(c))).toEqual([]);
    expect(coats('{ fire: true }')).toContain('fire');
  });

  it('never puts what is made for rooms outside, nor the other way round', () => {
    for (const code of ['ru', 'eu', 'us', 'ca'] as const) {
      const p = protectionOf(
        run('protect({ inside: "clear" })', inCountry(code, `${WARM}; ${CANOPY.replaceAll('0, 0, 300', '20000, 0, 300')}`)).state.model,
        find,
      );
      for (const g of p.pieces.values()) {
        if (g.out) expect(COATINGS[g.out].value.upTo).not.toBe('1');
        if (g.in) expect(COATINGS[g.in].value.from).toBe('1');
        if (g.place.use === '1') expect(g.base).toBe('none');
      }
    }
  });
});

describe('how much of it', () => {
  it('covers every side of a stick once', () => {
    const p = protectionOf(run(`protect({}); ${POST(1000)}`).state.model, find);
    const [antiseptic] = p.coats;
    // four sides of 1.5 m and two ends of 150×150
    expect(antiseptic).toMatchObject({ id: 'antiseptic' });
    expect(antiseptic!.area).toBeCloseTo(4 * 0.15 * 1.5 + 2 * 0.15 ** 2, 5);
    // 400 g/m² with a tenth to spare
    expect(antiseptic!.volume * 1000).toBeCloseTo(antiseptic!.area * 0.4 * 1.1, 5);
  });

  it('is bought in cans that hold it without a shelf of leftovers', () => {
    expect(cansFor(0.5, [0.9, 2.7, 9])).toEqual([{ litres: 0.9, count: 1 }]);
    expect(cansFor(8.5, [0.9, 2.7, 9])).toEqual([{ litres: 9, count: 1 }]);
    expect(cansFor(9.5, [0.9, 2.7, 9])).toEqual([
      { litres: 9, count: 1 },
      { litres: 0.9, count: 1 },
    ]);
    for (let litres = 0.1; litres < 80; litres += 0.7)
      for (const { cans } of Object.values(PRODUCTS)) expect(cansFor(litres, cans).reduce((s, c) => s + c.litres * c.count, 0)).toBeGreaterThanOrEqual(litres - 1e-6); // prettier-ignore
  });
});

describe('protect()', () => {
  it('changes nothing in the order or the guide until it is said', () => {
    const plain = inCountry('ru', CANOPY);
    const p = protectionOf(plain, find);
    expect(p.on).toBe(false);
    expect(p.coats.length).toBeGreaterThan(0);
    expect(withCoats(takeoff(plain, find), p)).toEqual(takeoff(plain, find));
    expect(asBought(plain, find, p).model).toBe(plain);
    expect(order(plain).some((l) => l.litres)).toBe(false);
    expect(worldOf('', plain)).not.toHaveProperty('protect');

    const treated = run('protect({ outside: "visible" })', plain).state.model;
    // the same sticks, and cans besides
    expect(order(treated).filter((l) => !l.litres)).toEqual(order(plain));
    expect(order(treated).filter((l) => l.litres).length).toBeGreaterThan(1);
    expect(run('protect(null)', treated).state.model).toEqual(plain);
  });

  it('orders what comes treated apart, and never two kinds from one stick', () => {
    const m = run(
      'protect({})',
      inCountry(
        'us',
        `${POST(0).replace('ru-150x150', 'na-6x6')}; ${POST(400).replace('ru-150x150', 'na-6x6').replaceAll('[0, 0', '[3000, 0')}`,
      ),
    ).state.model;
    const b = asBought(m, find, protectionOf(m, find));
    const names = orderLines(takeoff(b.model, b.find), 'en', { fastener: {} as never }).map((l) => l.name);
    expect(
      names
        .filter((n) => n.includes('pressure-treated'))
        .map((n) => n.match(/UC\w+/)![0])
        .sort(),
    ).toEqual(['UC3B', 'UC4A']);
  });

  it('gives some pieces something else, and the usual again', () => {
    const m = run('protect({ of: "fascia", with: "paint" })', inCountry('ru', CANOPY)).state.model;
    const finish = (model: FramingModel) =>
      new Set([...protectionOf(model, find).pieces.values()].filter((g) => g.role === 'fascia').map((g) => g.out));
    expect([...finish(m)]).toEqual(['paint']);
    const back = run('protect({ of: "fascia", with: null })', m).state.model;
    expect(back.protect).toEqual({ outside: 'visible', inside: 'bare' });
    // what is gone is forgotten
    expect(run('remove("fascia")', m).state.model.protect).not.toHaveProperty('own');
  });

  it('refuses what it cannot do', () => {
    for (const says of ['{ outside: "pink" }', '{ of: "fascia" }', '{ of: "container", with: "paint" }', '{ of: "fascia", with: "glue" }'])
      expect(() => run(`protect(${says})`, inCountry('ru', CANOPY))).toThrow();
  });

  it('is saved with the project', () => {
    const { model } = run('protect({ outside: "grey", fire: true }); protect({ of: "ridge", with: "tar" })', inCountry('ru', CANOPY)).state;
    expect(modelOf(JSON.parse(JSON.stringify(worldOf('', model)))).model.protect).toEqual(model.protect);
    expect(() => modelOf({ ...worldOf('', model), protect: { outside: 'pink' } })).toThrow();
  });
});

describe('what is wrong', () => {
  const kinds = (m: FramingModel) => protectionOf(m, find).problems.map((x) => [x.kind, x.why]);

  it('is untreated wood where the code wants it treated, until it is', () => {
    const m = run(POST(0)).state.model;
    expect(kinds(m)).toEqual([['bare', 'ground']]);
    expect(kinds(run('protect({})', m).state.model)).toEqual([]);
    expect(kinds(run('protect({ of: "post", with: "none" })', m).state.model)).toEqual([['bare', 'ground']]);
  });

  it('is a finish that does not last where it was put', () => {
    const m = run(`${POST(0)}; protect({ of: "post", with: "modified" })`).state.model;
    expect(kinds(m)).toEqual([['unsuited', 'ground']]);
    expect(kinds(run('protect({ of: "cladding", with: "varnish" })', inCountry('eu', WARM)).state.model)).toContainEqual([
      'unsuited',
      'rain',
    ]);
  });
});

describe('the guide', () => {
  const steps = (m: FramingModel) => guideOf(m, find, []);

  it('treats wood before it goes up, and paints it after', () => {
    const plain = inCountry('eu', WARM);
    const kinds = steps(plain).map((s) => s.kind);
    const treated = steps(run('protect({ inside: "clear" })', plain).state.model);
    expect(treated.map((s) => s.kind).filter((k) => !['treat', 'coatOut', 'coatIn'].includes(k))).toEqual(kinds);
    const at = (k: string) => treated.findIndex((s) => s.kind === k);
    expect(at('treat')).toBeLessThan(at('walls'));
    expect(at('coatOut')).toBeGreaterThan(at('outer'));
    expect(at('coatIn')).toBeGreaterThan(at('lining'));
    expect(treated[at('coatOut')]!.facts).toMatchObject({ coats: 2, sun: 3, shade: 7 });
    expect(treated[at('treat')]!.pieces.every((p) => p.coat && p.litres)).toBe(true);
  });

  it('says which wood to take treated', () => {
    const [treat, posts] = steps(run(`${POST(0)}; protect({})`).state.model);
    expect(treat).toMatchObject({ kind: 'treat', facts: { yard: 1, sealed: 2 } });
    expect(posts!.pieces[0]!.yard?.en).toBe('pressure-treated, class 4.1 of SP 28');
  });
});
