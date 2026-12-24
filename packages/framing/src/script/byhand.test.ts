import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import type { FramingModel, Member } from '../model/model';
import { emptyModel } from '../model/model';
import { BUILDING, changedByHand } from './index';

const ON =
  'house({ name: "House", length: 6000, openings: [], safety: null }); roof({ on: "House", shape: "mono", name: "Roof", safety: null });';
const run = (source: string) => {
  const { state, outcome } = { outcome: null, ...runScript(ON + source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }) };
  return { model: state.model, outcome };
};
const model = (source: string) => run(source).model;
const roleIn = (m: FramingModel, role: string) => m.items.filter((i): i is Member => i.kind === 'member' && i.role === role);
const rafters = (m: FramingModel) => roleIn(m, 'rafter').sort((a, b) => a.start.x - b.start.x);
/** Everything there is, whatever it is called and in which order. */
const all = (m: FramingModel) => m.items.map(({ id: _, ...i }) => JSON.stringify(tidy(i))).sort();
const tidy = (v: unknown): unknown => {
  if (typeof v === 'number') return Math.round(v * 100) / 100 + 0;
  if (Array.isArray(v)) return v.map(tidy);
  if (typeof v !== 'object' || v === null) return v;
  const fields = Object.entries(v).filter(([, x]) => x !== undefined);
  return Object.fromEntries(fields.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, tidy(x)]));
};

/** The rafter that stands third. */
const THIRD = 'const third = find("rafter").sort((a, b) => a.from[0] - b.from[0])[2];';

describe('what was changed by hand', () => {
  it('is nothing in what was just made, wherever it was put since', () => {
    const count = (m: FramingModel) => m.groups.map((g) => changedByHand(m, g.id));
    for (const way of ['', 'move("House", [100, 200, 0]);', 'turn("House");', 'mirror("House"); move("Roof", [50, 0, 0]);'])
      expect(count(model(way)), way).toEqual([0, 0]);
    expect(count(model(`${THIRD} set(third.id, { material: "50x250" }); remove("fascia");`))[1]).toBeGreaterThan(1);
  });

  it('is there again when it is made again as it was', () => {
    for (const edit of [
      'set(third.id, { material: "50x250" });',
      'remove(third.id);',
      'move(third.id, [80, 0, 0]);',
      'split(third.id);',
      'set("rafter", { material: "50x250" });',
      'remove("fascia");',
      'set("covering", { countsAs: "canopy" });',
    ])
      for (const way of ['', 'turn("House");', 'mirror("House", "leftRight"); turn("House", 3);']) {
        const put = model(THIRD + edit + way);
        expect(all(model(`${THIRD}${edit}${way}remake("Roof", {});`)), edit + way).toEqual(all(put));
        expect(all(model(`${THIRD}${edit}${way}remake("House", {});`)), edit + way).toEqual(all(put));
      }
  });

  it('is done to the pieces that come in place of those', () => {
    const steeper = (edit: string) => rafters(model(`${THIRD}${edit} remake("Roof", { pitch: 20 });`));
    const plain = steeper('');
    expect(steeper('set(third.id, { material: "50x250" });').map((r) => r.material === plain[0]!.material)).toEqual(plain.map((_, i) => i !== 2)); // prettier-ignore
    expect(steeper('remove(third.id);').map((r) => Math.round(r.start.x))).toEqual(plain.filter((_, i) => i !== 2).map((r) => Math.round(r.start.x))); // prettier-ignore
    const moved = steeper('move(third.id, [80, 0, 0]);')[2]!;
    expect(moved.start.x - plain[2]!.start.x).toBeCloseTo(80, 3);
    expect(moved.end.z).toBeCloseTo(plain[2]!.end.z, 3);
  });

  it('that was done to all of them is done to all there are now', () => {
    const closer = rafters(model('set("rafter", { material: "50x250" }); remake("Roof", { rafterSpacing: 300 });'));
    expect(closer.length).toBeGreaterThan(18);
    expect(new Set(closer.map((r) => r.material))).toEqual(new Set(['ru-50x250']));
    // what is said about them later counts
    const said = rafters(model('set("rafter", { material: "50x250" }); remake("Roof", { rafter: "50x150" });'));
    expect(new Set(said.map((r) => r.material))).toEqual(new Set(['ru-50x150']));
  });

  it('is found by its place when there are more or fewer', () => {
    const now = rafters(model(`${THIRD} remove(third.id); remake("Roof", { rafterSpacing: 300 });`));
    const plain = rafters(model('remake("Roof", { rafterSpacing: 300 });'));
    expect(now).toHaveLength(plain.length - 1);
    const gone = plain.find((r) => !now.some((n) => Math.abs(n.start.x - r.start.x) < 1))!;
    expect(Math.abs(gone.start.x - rafters(model(''))[2]!.start.x)).toBeLessThan(160);
  });

  it('goes when somebody says so, and it is said when it has no place any more', () => {
    const edit = `${THIRD} remove(third.id); remove("fascia");`;
    expect(all(model(`${edit} remake("Roof", { edits: "drop" });`))).toEqual(all(model('')));
    const { value } = runScript(`${ON} ${THIRD} move(third.id, [80, 0, 0]); remake("Roof", { shape: "canopy", canopySpan: 1500, rafterSpacing: 900 }).notes`, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }); // prettier-ignore
    expect(Array.isArray(value)).toBe(true);
    expect(() => model('remake("Roof", { edits: "keep" });')).toThrow('edits');
  });
});
