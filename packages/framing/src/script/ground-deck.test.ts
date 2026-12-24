import { emptySite, onGround, type CodeId } from '@buildkit/norms';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { guideOf } from '../assembly/guide';
import { fromFile, toFile } from '../file/world';
import { overlaps } from '../generate/terrace.fixture';
import { jointsUnder } from '../joints';
import { PRESETS, usualCode, usualPad, type BuiltInId } from '../materials/presets';
import { isPad } from '../materials/materials';
import { memberLength } from '../model/geometry';
import { emptyModel, type FramingModel, type LoadSite, type Member } from '../model/model';
import { offered } from '../model/swap';
import { orderLines } from '../order/order';
import { takeoff } from '../order/takeoff';
import { NO_WORDS, withPrices, workLines } from '../prices';
import { judge, type Verdict } from '../strength';
import { BUILDING, type Project } from './index';
import { finder } from './read';

/* A terrace that stands on slabs on the ground, from the command to the verdict, the order and the guide. */

const siteOf = (code: CodeId, more: Partial<LoadSite> = {}): LoadSite => ({ ...emptySite(code), code, snow: 1.5, wind: code === 'eu' ? 25 : 0.3, soil: 'firm', frost: 1.2, ...more }); // prettier-ignore
const made = (source: string, region: BuiltInId = 'ru', site: Partial<LoadSite> = {}): FramingModel => {
  const model = { ...emptyModel(region), site: siteOf(usualCode(region), site) };
  return runScript(source, { name: 'T', model } satisfies Project, BUILDING, { step: 9 }).state.model;
};
const onPads = (region: BuiltInId = 'ru', more = '') => `terrace({ piles: { material: "${usualPad(region)}" }, ${more} })`;
const padsIn = (m: FramingModel) => m.items.filter((i): i is Member => i.kind === 'member' && isPad(finder(m)(i.material)));
const verdictOf = (m: FramingModel): Verdict => judge(m, m.site!, finder(m), offered(m)).find((j) => j.v)!.v!;
const padIn = (v: Verdict) => v.parts.find((p) => p.kind === 'pad');

describe('a terrace on slabs', () => {
  it.each(Object.keys(PRESETS) as BuiltInId[])('is worked out and holds with the sizes of %s, and shares no room', (region) => {
    const m = made(onPads(region, 'safety: 1'), region);
    const v = verdictOf(m);
    expect(v.state).toBe('go');
    expect(padIn(v)!.count).toBe(padsIn(m).length);
    expect(v.asks).toEqual([]);
    expect(v.needs.map((n) => n.kind)).toContain('loose');
    expect(overlaps(m.items.filter((i) => i.kind === 'member'))).toEqual([]);
  });

  it('holds nothing down and is held to nothing', () => {
    const m = made(onPads());
    const ids = new Set(padsIn(m).map((p) => p.id));
    const joints = jointsUnder(m, finder(m));
    expect(joints.filter(({ joint: j }) => ids.has(j.first.id) || ids.has(j.second?.id ?? ''))).toEqual([]);
  });

  it('asks for the soil, and for no frost: nothing of it is in the ground', () => {
    const v = (site: Partial<LoadSite>) => verdictOf(made(onPads(), 'ru', site));
    expect(v({ soil: undefined })).toMatchObject({ wants: ['soil'], asks: [{ kind: 'pad' }] });
    expect(v({ frost: undefined, place: undefined }).wants).toEqual([]);
    expect(v({ soil: 'bad' }).state).toBe('unclear');
    // coarse sand does not heave
    expect(v({ soil: 'gravel' }).needs.map((n) => n.kind)).not.toContain('loose');
  });

  it('sinks into soft soil under few of them, and says what would do', () => {
    const v = verdictOf(
      made(onPads('ru', 'width: 4000, bay: 4000, plies: 4, beam: "ru-50x250", height: 600, safety: null'), 'ru', { soil: 'soft', snow: 4 }),
    );
    const pad = padIn(v)!;
    expect(v.state).toBe('no');
    expect(pad.use).toBeGreaterThan(1);
    expect(pad.more).toBeGreaterThan(pad.count);
  });

  it('is no larger and no higher than codes let a deck without footings be', () => {
    const limits = (region: BuiltInId, more: string) =>
      padIn(verdictOf(made(onPads(region, more), region)))!.checks.filter((c) => c.kind === 'over' || c.kind === 'plan');
    expect(limits('ru', '')).toEqual([]);
    const small = limits('us', 'length: 4000, width: 3000');
    expect(small.map((c) => c.kind)).toEqual(['over', 'plan']);
    expect(small.every((c) => c.use <= 1 && c.ref.doc === 'ircDeck')).toBe(true);
    const [, large] = limits('us', 'length: 8000, width: 3600');
    expect(large!.use).toBeGreaterThan(1);
    expect(onGround('eu')).toBeNull();
    // there the code speaks only of joists that lie on the blocks themselves, and that is said
    const needs = (region: BuiltInId) => verdictOf(made(onPads(region), region)).needs.map((n) => n.kind);
    expect(needs('us')).toContain('office');
    expect(needs('ca')).not.toContain('office');
  });

  it('is bought slab by slab, with the stone under them and the work of laying them', () => {
    const m = made(onPads());
    const find = finder(m);
    const pads = padsIn(m);
    const slabs = pads.reduce((s, p) => s + Math.round(memberLength(p) / 50), 0);
    const t = takeoff(m, find);
    expect(t.piles).toBe(0);
    const lines = withPrices([...orderLines(t, 'en', NO_WORDS), ...workLines(t, { stick: 's', pile: 'p', pad: 'laid' }, 'en')], m, find);
    expect(lines.find((l) => l.id === 'ru-pad-400x50')).toMatchObject({ count: slabs, unit: 'pcs', total: slabs * 64 });
    expect(lines.find((l) => l.id === 'work-ru-pad-400x50')).toMatchObject({ count: pads.length });
    expect(lines.find((l) => l.id === 'x-gravel')!.volume).toBeCloseTo(pads.length * 0.5 * 0.5 * 0.2 * 1.05, 2); // and the usual waste
  });

  it('has a step of its own in the guide, before the frame', () => {
    const m = made(onPads());
    const steps = guideOf(m, finder(m), []);
    const at = steps.findIndex((s) => s.kind === 'pads');
    expect(steps.map((s) => s.kind)).not.toContain('piles');
    expect(steps[at + 1]!.kind).toBe('deckFrame');
    expect(steps[at]!.facts).toMatchObject({ count: padsIn(m).length, side: 500, thick: 200 });
  });

  it('comes back from a file as it was, and is made again on piles', () => {
    const m = made(onPads());
    const file = toFile('T', m);
    const back = fromFile(file).model;
    expect(JSON.parse(toFile('T', back))).toEqual(JSON.parse(file)); // sizes in a file are rounded
    expect(padsIn(back).length).toBe(padsIn(m).length);
    const again = made(`${onPads()}\nremake("Terrace", { piles: { material: "ru-pile-screw-108x4", length: 2500 } })`);
    expect(padsIn(again)).toEqual([]);
    expect(again.items.some((i) => i.kind === 'panel' && i.role === 'cushion')).toBe(false);
  });

  it('says when it would be too high for them', () => {
    expect(() => made(onPads('ru', 'height: 900'))).toThrow('terraceHigh');
  });
});
