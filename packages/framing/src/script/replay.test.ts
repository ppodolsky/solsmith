import { createHash } from 'node:crypto';
import { Timeline, type Command } from '@buildkit/script';
import { emptySite, type CodeId } from '@buildkit/norms';
import { describe, expect, it } from 'vitest';
import { emptyModel, type FramingModel, type LoadSite } from '../model/model';
import type { BuiltInId } from '../materials/presets';
import { BUILDING, commandNow, type Project } from './index';
import of7 from './recorded-7.json';
import of8 from './recorded-8.json';
import of9 from './recorded-9.json';

/**
 * Histories as versions 7, 8 and 9 kept them (the published commits 55be9aa, 3dc9f5a and 169f5c6), with
 * how many things there were after each command and a digest of all of them: they have to come out the
 * same for ever. Those of 8 and 9 are about moving, turning, mirroring and changes by hand; what their
 * choices are called is not in the digest.
 */
interface Recorded {
  readonly name: string;
  readonly sizes: BuiltInId;
  readonly site: Partial<LoadSite> & { readonly code: CodeId };
  readonly steps: readonly (Command & { readonly items: number; readonly digest: string })[];
}

/**
 * The same for the same numbers to a thousandth of a millimetre, whatever the order of fields. Sizes in
 * inches often end right between two thousandths, so that is not where it rounds.
 */
const tidy = (v: unknown): unknown => {
  if (typeof v === 'number') return Math.round(v * 1e3 + 0.237);
  if (Array.isArray(v)) return v.map(tidy);
  if (typeof v !== 'object' || !v) return v;
  const fields = Object.entries(v).filter(([, x]) => x !== undefined);
  return Object.fromEntries(fields.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, tidy(x)]));
};
const digest = (what: Pick<FramingModel, 'items'> & { readonly groups: readonly object[] }) =>
  createHash('sha256')
    .update(JSON.stringify(tidy(what)))
    .digest('hex')
    .slice(0, 16);

const whole = ({ items, groups }: FramingModel) => ({ items, groups });
const stood = ({ items, groups }: FramingModel) => ({
  items,
  groups: groups.map(({ id, name, footprint = null }) => ({ id, name, footprint })),
});

describe.each([
  [7, of7, whole],
  [8, of8, stood],
  [9, of9, stood],
])('histories of version %i', (version, recorded, seen) => {
  it.each(recorded as unknown as readonly Recorded[])('come out the same: $name', ({ sizes, site, steps }) => {
    const timeline = new Timeline(BUILDING);
    const start: Project = { name: 'Old', model: { ...emptyModel(sizes), site: { ...emptySite(site.code), ...site } } };
    let log = timeline.begin(start);
    steps.forEach(({ do: verb, args, items, digest: was }, i) => {
      const said = commandNow({ do: verb, args }, timeline.at(log).model, version);
      const done = timeline.do(log, [said]);
      log = done.log;
      expect(done.state.model.items, `${i + 1}: ${verb}`).toHaveLength(items);
      expect(digest(seen(done.state.model)), `${i + 1}: ${verb}`).toBe(was);
    });
  });
});
