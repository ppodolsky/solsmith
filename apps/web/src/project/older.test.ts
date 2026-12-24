import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boundsOf, emptyModel, FileError, fromFile, itemPoints, toFile, WORLD_VERSION, type FramingModel } from '@buildkit/framing';
import { MPH, PSF } from '@buildkit/geometry/units';
import type { Json } from '@buildkit/script';
import { act, fromEntry, toEntry } from './language';
import { find, history, kept, restored } from './store';

/**
 * Projects from before everything was in SI units, written by the versions themselves: a small house
 * in the USA whose snow and wind are in psf and mph, and whose lumber was rounded to 0.1 mm. `states`
 * tells what that version had at every place of its history.
 */
interface Before {
  readonly file: { readonly site: FramingModel['site'] };
  readonly session: { readonly model: FramingModel; readonly log: { readonly steps: readonly unknown[]; readonly at: number } };
  readonly states: readonly { readonly things: number; readonly size: readonly number[] | null; readonly site: FramingModel['site'] }[];
}
const again = (x: unknown): unknown => JSON.parse(JSON.stringify(x));
/** As the site has to be now. */
const inSi = (site: FramingModel['site'] | null) =>
  site?.code === 'us'
    ? { ...site, snow: site.snow === null ? null : site.snow * PSF, wind: site.wind === null ? null : site.wind * MPH }
    : (site ?? null);
const sizeOf = (m: FramingModel) => {
  const b = boundsOf(m.items.flatMap((i) => [...itemPoints(i, find)]));
  return b && [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
};

describe.each([
  // 376b062
  ['roofs, piles and codes', 'us-before-si'],
  // 1d86fe8
  ['a warm house', 'us-heat-before-si'],
])('from before SI units, %s:', (_, name) => {
  const before = JSON.parse(readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), 'utf8')) as Before;
  const now = restored(again(before.session))!;
  const placesOf = (log: Parameters<typeof history.at>[0]) => before.states.map((_, i) => history.at(history.go(log, i)).model);
  const { model } = fromFile(JSON.stringify(before.file));

  it('the open project is as it was, its site in SI units', () => {
    const { site, ...rest } = now.model!;
    const { site: old, ...was } = before.session.model;
    expect(rest).toEqual(was);
    expect(site).toEqual(inSi(old!));
    // so is one stored without its history
    const { log: _, ...plain } = before.session;
    expect(restored(again(plain))!.model).toEqual(now.model);
  });

  it('it can be undone and redone step by step to what it was then', () => {
    expect([now.log!.steps.length, now.log!.at]).toEqual([before.session.log.steps.length, before.session.log.at]);
    placesOf(now.log!).forEach((m, i) => {
      const was = before.states[i]!;
      expect(m.site ?? null, `site at ${i}`).toEqual(inSi(was.site));
      expect(m.items, `things at ${i}`).toHaveLength(was.things);
      sizeOf(m)?.forEach((v, k) => expect(Math.abs(v - was.size![k]!), `size at ${i}`).toBeLessThan(0.2));
    });
  });

  it('it is not converted twice', () => {
    const stored = again(kept(now as never));
    expect(stored).toMatchObject({ solsmith: WORLD_VERSION });
    const next = restored(stored)!;
    expect(next.model).toEqual(now.model);
    expect(placesOf(next.log!)).toEqual(placesOf(now.log!));
  });

  it('its file opens in SI units, and is written and read in them', () => {
    expect(model.site).toEqual(inSi(before.states.at(-1)!.site));
    const text = toFile('Cabin', model);
    expect(JSON.parse(text)).toMatchObject({ solsmith: WORLD_VERSION, site: { snow: 42.5 * PSF } });
    expect(fromFile(text).model).toEqual(model);
    // the kind of files before that had the fields of the model
    const old = { kind: 'buildkit.framing', version: 4, name: 'Cabin', model: before.session.model };
    expect(fromFile(JSON.stringify(old)).model.site).toEqual(now.model!.site);
    expect(() => fromFile(JSON.stringify({ ...before.file, solsmith: WORLD_VERSION + 1 }))).toThrow(FileError);
  });

  it('its file, opened by a command of a history, is read by its own version', () => {
    const { log } = history.do(now.log!, [{ do: 'load', args: [before.file as never] }]);
    const next = restored(again(kept({ ...now, ...history.at(log), log } as never)))!;
    expect(next.log!.steps).toHaveLength(log.steps.length);
    expect(next.model!.site).toEqual(model.site);
  });

  it('its entry in the library comes in SI units, and one of this version stays', () => {
    const { log: _, model: old, ...rest } = before.session;
    const entry = fromEntry('Cabin', { ...old, ...rest }, emptyModel('us'), () => null)!;
    expect(entry.model).toEqual(now.model);
    expect(fromEntry('Cabin', again(toEntry(entry)), emptyModel('us'), () => null)!.model).toEqual(entry.model);
  });
});

/**
 * Projects from before sizes were worked out for the loads, written by the versions themselves: roofs,
 * piles and a house in the usual sizes, though snow, wind, soil and cargo were known, one step undone.
 */
interface Usual {
  readonly session: Before['session'];
  readonly states: readonly { readonly things: number; readonly size: readonly number[] | null; readonly made: readonly Json[] }[];
}
describe.each([
  // 9ffa1b9
  ['roofs, piles and a house', 'usual-before-safety'],
  // e9e6263
  ['piles under a container too', 'usual-presets-before-safety'],
])('from before sizes were worked out, %s:', (_, name) => {
  const { session, states } = JSON.parse(readFileSync(new URL(`./__fixtures__/${name}.json`, import.meta.url), 'utf8')) as Usual;
  const now = restored(again(session))!;
  const { log } = now;
  const placesOf = (l: NonNullable<typeof log>) => states.map((_, i) => history.at(history.go(l, i)).model);

  it('it is as it was at every step, in the usual sizes', () => {
    expect([log!.steps.length, log!.at]).toEqual([states.length - 1, session.log.at]);
    expect(now.model).toEqual(session.model);
    placesOf(log!).forEach((m, i) => {
      const was = states[i]!;
      expect(m.items, `things at ${i}`).toHaveLength(was.things);
      expect(again(m.groups.map((g) => g.made)), `sizes at ${i}`).toEqual(was.made);
      sizeOf(m)?.forEach((v, k) => expect(v, `size at ${i}`).toBeCloseTo(was.size![k]!, 6));
    });
    expect(history.at(log!).model.items).toEqual(session.model.items);
  });

  it('it is kept as this version says it, and is the same when it is read again', () => {
    const stored = again(kept(now as never)) as Before['session'] & { readonly solsmith: number };
    expect(stored.solsmith).toBe(WORLD_VERSION);
    expect(JSON.stringify(stored.log)).toContain('"safety":null');
    const next = restored(stored)!;
    expect(next.log).toEqual(log);
    expect(placesOf(next.log!)).toEqual(placesOf(log!));
  });

  it('what is made in it from now on is worked out, and the rest stays until somebody asks', () => {
    const roof = now.model!.groups.find((g) => g.name === 'Top')!;
    const steeper = history.do(log!, [act('remake', roof.id, { pitch: 12 })]);
    const sizes = (m: FramingModel) => m.groups.find((g) => g.id === roof.id)!.made!.with;
    expect(sizes(steeper.state.model)).toEqual({ ...sizes(now.model!), pitch: 12 });
    const asked = history.do(log!, [act('remake', roof.id, { safety: 1 })]);
    expect(sizes(asked.state.model).auto).toContain('rafter');
  });

  it('its entry in the library is as it was', () => {
    const { log: _, model, ...rest } = session;
    const entry = fromEntry('Yard', { solsmith: 6, ...model, ...rest }, emptyModel('ru'), () => null)!;
    expect(entry.model).toEqual(session.model);
  });
});
