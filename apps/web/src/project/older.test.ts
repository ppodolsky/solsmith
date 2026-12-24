import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boundsOf, emptyModel, FileError, fromFile, itemPoints, toFile, WORLD_VERSION, type FramingModel } from '@buildkit/framing';
import { MPH, PSF } from '@buildkit/geometry/units';
import { fromEntry, toEntry } from './language';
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
    expect(JSON.parse(text)).toMatchObject({ solsmith: 6, site: { snow: 42.5 * PSF } });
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
