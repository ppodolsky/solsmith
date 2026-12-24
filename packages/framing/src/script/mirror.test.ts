import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { FITTING } from '../materials/iso-container';
import { boundsOf, itemPoints } from '../model/geometry';
import { emptyModel, type FramingModel, type Item } from '../model/model';
import { otherSide } from '../generate/start';
import { findMaterial } from '../materials/presets';
import { BUILDING } from './index';

const SITE = 'site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm", frost: 1.4 });';
const ON = {
  'on top of a container':
    'container({ size: "20", at: [1000, 500, 300] }); roof({ sides: 200, right: 700, mountBy: "top", name: "Roof" });',
  'beside a container':
    'container({ size: "20", at: [1000, 500, 300] }); roof({ sides: 200, right: 700, mountBy: "posts", name: "Roof" });',
  'on a house': 'house({ name: "House" }); roof({ on: "House", sides: 200, right: 700, name: "Roof" });',
};
const MIRROR = 'remake("Roof", { canopySide: "front" });';
const run = (source: string) => runScript(source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 });
const roofIn = (items: readonly Item[]) => items.filter((i) => i.group?.startsWith('roof'));
const bounds = (items: readonly Item[]) => boundsOf(items.flatMap((i) => [...itemPoints(i, findMaterial)]))!;

/** What the project says about itself. */
function answers(model: FramingModel) {
  const source = '[check().map((s) => s.state), check().flatMap((s) => s.parts.map((p) => [p.role, p.count, p.use])), cost().total]';
  const { value } = runScript(source, { name: '', model }, BUILDING, { step: 9 });
  const [states, uses, cost] = value as [string[], [string, number, number][], number];
  const sorted = (rows: readonly (readonly unknown[])[]) => rows.map((r) => r.join(' ')).sort();
  return { states, uses: sorted(uses), counts: sorted(uses.map(([role, count]) => [role, count])), cost };
}
type Answers = ReturnType<typeof answers>;

describe('a canopy on the other side', () => {
  for (const [where, source] of Object.entries(ON))
    it(`is the same roof, turned about: ${where}`, () => {
      const [back, front] = [run(SITE + source), run(SITE + source + MIRROR)].map((r) => r.state.model) as [FramingModel, FramingModel];
      const base = bounds(back.items.filter((i) => !roofIn(back.items).includes(i)));
      const [b, f] = [bounds(roofIn(back.items)), bounds(roofIn(front.items))];
      // as far past the front now as it was past the back, and as high
      expect(base.min.y - f.min.y).toBeCloseTo(b.max.y - base.max.y, 3);
      expect(f.max.y - base.max.y).toBeCloseTo(base.min.y - b.min.y, 3);
      expect([f.min.z, f.max.z]).toEqual([expect.closeTo(b.min.z, 3), expect.closeTo(b.max.z, 3)]);
      // left stays left
      expect(base.min.x - f.min.x).toBeCloseTo(base.min.x - b.min.x, 3);
      expect(f.max.x - base.max.x).toBeCloseTo(b.max.x - base.max.x, 3);
      // long beams are joined from the other end, which makes a little difference
      const [x, y] = [back, front].map(answers) as [Answers, Answers];
      expect(y.states).toEqual(x.states);
      expect(y.counts).toEqual(x.counts);
      expect(Math.abs(y.cost / x.cost - 1)).toBeLessThan(0.01);
      expect(run(SITE + source + MIRROR + 'remake("Roof", { canopySide: "back" })').state.model.items).toEqual(back.items);
    });

  it('bears and costs exactly as much where nothing has to be joined', () => {
    const source = 'house({ name: "House", length: 5000, openings: [] }); roof({ on: "House", name: "Roof" });';
    const [back, front] = [run(SITE + source), run(SITE + source + MIRROR)].map((r) => answers(r.state.model));
    expect(back!.states).not.toEqual([]);
    expect(front).toEqual(back);
  });

  it('keeps its clamps in the corner fittings of the container', () => {
    const { items } = run(ON['on top of a container'] + MIRROR).state.model;
    const clamps = items.flatMap((i) => (i.kind === 'part' && i.part === 'corner-clamp' ? [i.at] : []));
    const { origin: o, size } = items.find((i) => i.kind === 'box')!;
    expect(clamps).toHaveLength(4);
    for (const c of clamps) {
      expect(Math.min(c.x - o.x, o.x + size.x - c.x)).toBeCloseTo(FITTING.x, 3);
      expect(Math.min(Math.abs(c.y - o.y), Math.abs(o.y + size.y - c.y))).toBeLessThan(1);
    }
  });

  it('has a script say which side, and nothing else', () => {
    expect(() => run('container({ size: "20" }); roof({ canopySide: "left" })')).toThrow('canopySide');
  });

  it('is there for a single slope as well, and not for a gable', () => {
    expect(otherSide({ by: 'roof', with: { shape: 'mono', fall: 'back' } })).toEqual({ fall: 'front' });
    expect(otherSide({ by: 'roof', with: { shape: 'canopy' } })).toEqual({ canopySide: 'front' });
    expect(otherSide({ by: 'roof', with: { shape: 'canopy', canopySide: 'front' } })).toEqual({ canopySide: 'back' });
    expect(otherSide({ by: 'roof', with: { shape: 'gable' } })).toBeNull();
    expect(otherSide({ by: 'house', with: {} })).toBeNull();
  });
});
