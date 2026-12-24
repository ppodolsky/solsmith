import { EN1995, EN338 } from '@buildkit/norms';
import { describe, expect, it } from 'vitest';
import { vec, type Item, type Panel } from '../index';
import { warmHouse } from '../generate/pies';
import { usualHouse } from '../generate/start';
import { generateHouse } from '../generate/walls';
import { emptyModel, type LoadSite } from '../model/model';
import { airsOf } from './damp';
import { check, cover, finder, judgeAll, siteOf, stick } from './fixture';

const beam = (z: number) => stick('beam', 'eu-c24-45x195', vec(0, 0, z), vec(3000, 0, z));
const lid = cover([vec(-9000, -9000, 2500), vec(12_000, -9000, 2500), vec(12_000, 9000, 2500), vec(-9000, 9000, 2500)]);

describe('how damp wood gets', () => {
  const air = (items: readonly Item[], id: string, on: Partial<LoadSite> = {}) =>
    airsOf({ items }, finder('eu'), { ...siteOf('eu'), ...on })(id);

  it('goes by where it stands', () => {
    const [high, low, post] = [beam(1500), beam(97.5), stick('post', 'eu-kvh-100x100', vec(0, 0, 0), vec(0, 0, 1400))];
    expect(air([high], high.id)).toBe('rain');
    expect(air([high, lid], high.id)).toBe('sheltered');
    expect(air([post, high, lid], post.id)).toBe('ground');
    // piles or a foundation keep it off the ground, however low it is drawn
    expect(air([low, lid], low.id)).toBe('sheltered');
    expect(air([low], low.id)).toBe('rain');
  });

  it('is asked of the town in Russia only', () => {
    const b = beam(1500);
    expect(air([b], b.id, { code: 'ru', place: 'Санкт-Петербург' })).toBe('humid');
    expect(air([b], b.id, { code: 'ru', place: 'Москва' })).toBe('rain');
    expect(air([b], b.id, { code: 'eu', place: 'Санкт-Петербург' })).toBe('rain');
  });

  it('leaves the joists and studs of a warm house dry, and those of a cold one not', () => {
    const model = emptyModel('eu');
    const find = finder('eu');
    const airs = (warm: boolean) => {
      const spec = { ...usualHouse(model), ...(warm ? warmHouse(model, find) : { insulation: null, inside: [] }), origin: vec(0, 0, 600) };
      const { items, group } = generateHouse(spec, find, 'h', 'House');
      const of = airsOf({ items, groups: [group] }, find, siteOf('eu'));
      return new Set(items.flatMap((i) => (i.kind === 'member' && i.role === 'stud' ? [of(i.id)] : [])));
    };
    expect([...airs(true)]).toEqual(['inside']);
    expect([...airs(false)]).not.toContain('inside');
  });
});

describe('a terrace in the rain', () => {
  // joists 45 × 220 every 400 mm over 2.9 m between rims on piles, boards on top that rain comes through, nothing over it
  const boards: Panel = {
    id: 'boards',
    kind: 'panel',
    role: 'sheathing',
    material: 'eu-osb-22',
    points: [vec(0, 0, 820), vec(4800, 0, 820), vec(4800, 3000, 820), vec(0, 3000, 820)],
    holes: [],
  };
  const items: Item[] = [
    ...[22.5, 2977.5].map((y) => stick('joist', 'eu-c24-45x220', vec(0, y, 710), vec(4800, y, 710))),
    ...Array.from({ length: 13 }, (_, i) => 22.5 + (i * 4755) / 12).map((x) => stick('joist', 'eu-c24-45x220', vec(x, 45, 710), vec(x, 2955, 710))), // prettier-ignore
    boards,
    ...[75, 2600, 4725].flatMap((x) => [75, 2925].map((y) => ({ ...stick('pile', 'ru-pile-screw-108x4', vec(x, y, 600), vec(x, y, -1900)), cap: 250 }))), // prettier-ignore
  ];
  const judged = (all: readonly Item[]) => judgeAll('eu', all, { soil: 'gravel' }).find((x) => x.r.subject === 'floor')!;

  it('is held to service class 3: kmod 0.65 for 0.8, kdef 2 for 0.8', () => {
    const [wet, dry] = [judged(items), judged([...items, lid])];
    const [open, under] = [wet, dry].map(({ v }) => check(v, 'joist', 'bending')) as [ReturnType<typeof check>, ReturnType<typeof check>];
    expect(open.damp).toEqual({ air: 'rain', is: 0.65, dry: 0.8 });
    expect(open.allowed / under.allowed).toBeCloseTo(0.65 / 0.8, 6);
    // EN 1995-1-1, 2.2.3: w = w(G) (1 + kdef) + w(Q) (1 + 0.3 kdef), 5 q l⁴ / 384 E I
    const EI = (EN338.grades.value.C24.e * 45 * 220 ** 3) / 12;
    const w = wet.r.surface.weight;
    const [own, people] = [w.steel + w.wood + w.other, wet.report.loads.find((l) => l.kind === 'live')!.value];
    const sag = check(wet.v, 'joist', 'sag');
    const q = own * (1 + EN1995.creepInRain.value) + people * 1.6;
    const strip = (4755 / 12 / 1000) * (3000 / 2910);
    expect(sag.damp).toEqual({ air: 'rain', is: 2, dry: 0.8 });
    expect(sag.value / (2910 / ((5 * q * strip * 2910 ** 4) / 384 / EI))).toBeCloseTo(1, 1);
    expect(check(dry.v, 'joist', 'sag').value).toBeGreaterThan(1.2 * sag.value);
  });
});
