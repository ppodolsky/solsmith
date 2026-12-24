import { emptySite, type CodeId } from '@buildkit/norms';
import { describe, expect, it } from 'vitest';
import { MPH, PSF } from '@buildkit/geometry/units';
import { vec } from '@buildkit/geometry/vec3';
import { containerBox } from '../generate/container';
import { roofBases } from '../generate/bases';
import { usualHouse, usualRoof } from '../generate/start';
import { generateHouse } from '../generate/walls';
import type { BuiltInId } from '../materials/presets';
import { offered } from '../model/swap';
import { emptyModel, type FramingModel, type LoadSite } from '../model/model';
import { finder } from '../script/read';
import { better, choices, finished, Measure, roofPlan, search, worked, ROOF_FREE, type Design, type Plan, type RoofWish } from './index';

const onBox = (preset: BuiltInId, site: Partial<LoadSite> & { readonly code: CodeId }, size: '20' | '40' = '20'): FramingModel => ({
  ...emptyModel(preset),
  items: [containerBox('box', size, 'standard', vec(0, 0, 0))],
  site: { ...emptySite(site.code), soil: 'firm', ...site },
});
function planOn(model: FramingModel, said: Partial<RoofWish> = {}, fixed: readonly string[] = []) {
  const find = finder(model);
  const start: RoofWish = { ...usualRoof(model, find), ...said };
  return { find, start, plan: roofPlan({ model, find, fixed: new Set(fixed) }, roofBases(model)[0]!, start) };
}
const PLACES: readonly [string, FramingModel][] = [
  ['middle of Russia', onBox('ru', { code: 'ru', snow: 1.8, wind: 0.23, frost: 1.4 })],
  ['much wind, 40 ft', onBox('ru', { code: 'ru', snow: 0.5, wind: 0.6, frost: 0.8 }, '40')],
  ['south of Germany', onBox('eu', { code: 'eu', snow: 0.65, wind: 25, frost: 0.8 })],
  ['much snow in the Alps', onBox('eu', { code: 'eu', snow: 4, wind: 25, frost: 1.2, soil: 'sand' })],
  ['south of England', onBox('uk', { code: 'eu', snow: 0.5, wind: 24, frost: 0.45 })],
  ['snow of 40 psf', onBox('us', { code: 'us', snow: 40 * PSF, wind: 115 * MPH, frost: 1 })],
  ['a hurricane coast', onBox('us', { code: 'us', snow: 0, wind: 140 * MPH, frost: 0 })],
  ['Canada', onBox('ca', { code: 'ca', snow: 2.5, rain: 0.4, wind: 0.4, frost: 1.2 })],
];

describe('the cheapest roof', () => {
  it.each(PLACES)('holds, and costs no more than the usual one where that holds: %s', (_, model) => {
    const { find, start, plan } = planOn(model);
    const measure = new Measure(plan.around, find, offered(model));
    const { best } = finished(search(plan, measure));
    expect(best?.problems).toEqual([]);
    expect(best!.cost.missing).toEqual([]);
    expect(best!.use).toBeLessThanOrEqual(1.000001);
    const { items } = plan.build(start);
    const usual = measure.design(start, items, measure.tried(items));
    if (!usual.problems.length) expect(best!.cost.total).toBeLessThanOrEqual(usual.cost.total);
  });

  /** The best roof on a container that starts with beams of 200×200, with some of it said. */
  const under = (snow: number, size: '20' | '40', said: Partial<RoofWish>, fixed: readonly string[] = []) => {
    const model = onBox('ru', { code: 'ru', snow, wind: 0.23, frost: 1.4 }, size);
    const { find, plan } = planOn(model, { beam: 'ru-200x200', ...said }, fixed);
    return finished(search(plan, new Measure(plan.around, find, offered(model)))).best!;
  };
  it('takes a board on edge for a beam where that does, and keeps a square timber that somebody has chosen', () => {
    const open = under(1.5, '40', { shape: 'mono' });
    const square = under(1.5, '40', { shape: 'mono' }, ['beam']);
    expect(open.problems).toEqual([]);
    expect(open.choice.beam).toBe('ru-50x200');
    expect(square.choice.beam).toBe('ru-200x200');
    expect(open.cost.total).toBeLessThan(square.cost.total);
  });
  it('goes back to thin rafters once the beam is wide enough for them', () => {
    const said = under(2.5, '20', { beam: 'ru-150x150' }, ['beam']);
    expect(under(2.5, '20', {}).cost.total).toBeLessThanOrEqual(said.cost.total + 1e-6);
  });

  it('finds piles for a light roof that the frost of Moscow does not lift, and longer ones where it is wetter', () => {
    const pilesIn = (site: Partial<LoadSite>) => {
      const model = onBox('ru', { code: 'ru', snow: 1.5, wind: 0.23, place: 'Москва', ...site });
      const { find, plan } = planOn(model);
      const { best } = finished(search(plan, new Measure(plan.around, find, offered(model))));
      return { problems: best!.problems, length: best!.choice.piles!.length };
    };
    const [dry, usual, sand] = [pilesIn({ water: 'dry' }), pilesIn({}), pilesIn({ soil: 'sand' })];
    expect([dry, usual, sand].flatMap((d) => d.problems)).toEqual([]);
    expect(dry.length).toBeLessThanOrEqual(usual.length);
    // the pile everybody drives there holds, and soft clay full of water takes far longer ones
    expect(usual.length).toBeLessThanOrEqual(2500);
    expect(pilesIn({ soil: 'soft' }).length).toBeGreaterThan(4500);
  });

  it('gives up usual sizes only for cheaper ones, also where the search by itself stops a little short', () => {
    // little snow: rain reaches the beam at the front, and usual ones hold no more than this there
    const model = onBox('uk', { code: 'eu', snow: 0.4, wind: 28, frost: 0.45, soil: 'sand' });
    const { find, start, plan } = planOn(model, { shape: 'mono', pitch: 10 });
    const measure = new Measure(plan.around, find, offered(model));
    const { items } = plan.build(start);
    const usual = measure.design(start, items, measure.tried(items));
    expect(usual.problems).toEqual([]);
    expect(finished(search(plan, measure)).best!.cost.total).toBeLessThanOrEqual(usual.cost.total);
  });

  it('does not rest beams on nothing: what no verdict can follow does not win for being cheap', () => {
    const start = onBox('us', { code: 'us', snow: 0, wind: 76, frost: 0 });
    const find = finder(start);
    const house = generateHouse({ ...usualHouse(start), origin: vec(0, 0, 0) }, find, 'h', 'House');
    const model: FramingModel = { ...start, items: house.items, groups: [house.group] };
    const choice: RoofWish = { ...usualRoof(model, find), shape: 'mono', pitch: 12 };
    const plan = roofPlan({ model, find, fixed: new Set() }, roofBases(model)[0]!, choice);
    const { best } = finished(search(plan, new Measure(plan.around, find, offered(model))));
    // the front wall is too short for such a wind, whatever roof is on it
    expect(best!.problems).toEqual([expect.objectContaining({ code: 'part', kind: 'wall', isOwn: false })]);
  });

  it('comes near the best of all combinations of a few sizes', async () => {
    for (const [, model] of [PLACES[0]!, PLACES[2]!]) {
      const { find, start, plan } = planOn(model, { batten: null });
      // every third size, and the strongest one, on two spacings of each
      const few: Plan<RoofWish> = {
        ...plan,
        steps: plan.steps.map((s) => ({ ...s, values: [s.values[0]!, s.values.at(-2)!] })),
        parts: plan.parts.map((p) => {
          const names = p.options(start).map((o) => `${o.material.id}@${o.length}`);
          const some = new Set(names.filter((_, i) => i % (p.field === 'piles' ? 9 : 3) === 1 || i === names.length - 1));
          return { ...p, options: (c) => p.options(c).filter((o) => some.has(`${o.material.id}@${o.length}`)) };
        }),
      };
      const measure = new Measure(few.around, find, offered(model));
      const { best } = finished(search(few, measure));
      let all: RoofWish[] = [start];
      for (const s of few.steps) all = all.flatMap((c) => s.values.map((v) => ({ ...c, [s.field]: v })));
      for (const p of few.parts) all = all.flatMap((c) => (p.options(c).length ? p.options(c).map((o) => o.take(c)) : [c]));
      let least: Design<RoofWish> | null = null;
      for (const c of all) {
        await new Promise(setImmediate); // a long test has to let the runner hear that it is alive
        let items;
        try {
          ({ items } = few.build(c));
        } catch {
          continue;
        }
        if (least && !least.problems.length && measure.price(items).total >= least.cost.total) continue;
        const d = measure.design(c, items, measure.tried(items));
        if (!least || better(d, least) < 0) least = d;
      }
      expect(least!.problems).toEqual([]);
      expect(best!.cost.total).toBeLessThanOrEqual(least!.cost.total * 1.05);
    }
  }, 60_000);

  it('comes out the same every time, and leaves alone what is said', () => {
    const model = PLACES[0]![1];
    const said = { beam: 'ru-150x150', rafterSpacing: 600 };
    const once = () => {
      const { find, plan } = planOn(model, said, ['beam', 'rafterSpacing']);
      return finished(search(plan, new Measure(plan.around, find, offered(model)))).best!;
    };
    const first = once();
    expect(first.choice).toMatchObject(said);
    expect(once().choice).toEqual(first.choice);
  });

  it('says what stands in the way when nothing holds', () => {
    const model = onBox('ru', { code: 'ru', snow: 4, wind: 0.38, frost: 1.8, soil: 'soft' });
    const { find, plan } = planOn(model);
    const { best } = finished(search(plan, new Measure(plan.around, find, offered(model))));
    expect(best!.problems[0]).toMatchObject({ code: 'part', kind: 'pile', isOwn: true });
  });

  it('is not looked for without loads, and leaves piles alone in ground nobody knows', () => {
    const { site, ...bare } = PLACES[0]![1];
    const base = roofBases(bare)[0]!;
    const wish = (m: FramingModel) => ({ by: 'roof', choice: { ...usualRoof(m, finder(m)) }, auto: ROOF_FREE, base }) as const;
    expect(finished(worked(wish(bare), bare, finder(bare)))).toBeNull();
    const { soil: _, ...rest } = site!;
    const unknown = { ...bare, site: rest };
    const { best } = finished(worked(wish(unknown), unknown, finder(unknown)))!;
    expect(best!.choice.piles).toEqual(wish(unknown).choice.piles);
  });

  it('tells the cheapest, the one with the fewest pieces and the lightest', () => {
    const model = PLACES[0]![1];
    const { find, plan } = planOn(model);
    const { all, best } = finished(search(plan, new Measure(plan.around, find, offered(model)), { all: true }));
    const few = choices(all);
    const by = (m: string) => few.find((x) => (x.merits as readonly string[]).includes(m))!.design;
    expect(by('cheapest')).toBe(best);
    for (const d of all.filter((x) => !x.problems.length)) {
      expect(by('fewest').pieces).toBeLessThanOrEqual(d.pieces);
      expect(Math.round(by('lightest').mass)).toBeLessThanOrEqual(Math.round(d.mass));
    }
  });
});
