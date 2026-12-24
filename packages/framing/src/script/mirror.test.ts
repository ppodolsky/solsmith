import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { FITTING } from '../materials/iso-container';
import { boundsOf, itemPoints } from '../model/geometry';
import { emptyModel, type FramingModel, type Item } from '../model/model';
import { modelOf } from '../file/world';
import { heatOf } from '../heat';
import { findMaterial } from '../materials/presets';
import { BUILDING } from './index';

const SITE = 'site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm", frost: 1.4 });';
const ROOF = 'sides: 200, right: 700, name: "Roof", safety: null';
/** The same from the front and from the back, so that it matters nothing which walls a roof bears on. */
const HOUSE = 'house({ name: "House", length: 5000, openings: [], safety: null });';
const ON: Readonly<Record<string, string>> = {
  'on top of a container': `container({ size: "20", at: [1000, 500, 300], clamps: "top" }); roof({ mountBy: "top", ${ROOF} });`,
  'beside a container': `container({ size: "20", at: [1000, 500, 300] }); roof({ mountBy: "posts", ${ROOF} });`,
  'on a house': `${HOUSE} roof({ on: "House", ${ROOF} });`,
};
const FRONT_BACK = 'mirror("Roof", "frontBack");';
const LEFT_RIGHT = 'mirror("Roof", "leftRight");';
const run = (source: string): FramingModel => runScript(source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model;
const isOfRoof = (i: Item) => !!i.group?.startsWith('roof');
const bounds = (items: readonly Item[]) => boundsOf(items.flatMap((i) => [...itemPoints(i, findMaterial)]))!;
const baseOf = ({ items }: FramingModel) => bounds(items.filter((i) => !isOfRoof(i) && i.kind !== 'part'));
const choiceOf = (m: FramingModel, name: string) => m.groups.find((g) => g.name === name)!.made?.with;

/** What there is and where, whatever the ids and the end a stick is drawn from. */
const seen = ({ items }: FramingModel) =>
  items
    .map((i) => {
      const { min, max } = bounds([i]);
      const what = i.kind === 'member' || i.kind === 'panel' ? [i.role, i.material] : [i.kind];
      return [...what, ...[min, max].flatMap((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 10) + 0))].join(' ');
    })
    .sort();
/** What the project says about itself. */
function answers(model: FramingModel) {
  const source = '[check().map((s) => s.state), check().flatMap((s) => s.parts.map((p) => [p.role, p.count, p.use])), cost().total]';
  const [states, uses, cost] = runScript(source, { name: '', model }, BUILDING, { step: 9 }).value as [string[], unknown[][], number];
  return { states, uses: uses.map((r) => r.join(' ')).sort(), cost };
}

describe.each(Object.entries(ON))('a roof %s', (_, source) => {
  const made = run(SITE + source);
  const [base, b] = [baseOf(made), bounds(made.items.filter(isOfRoof))];

  it('comes to the other side of it, and is as strong and costs as much', () => {
    const now = run(SITE + source + FRONT_BACK);
    const f = bounds(now.items.filter(isOfRoof));
    // as far past the front now as it was past the back; left stays left
    expect(base.min.y - f.min.y).toBeCloseTo(b.max.y - base.max.y, 3);
    expect(f.max.y - base.max.y).toBeCloseTo(base.min.y - b.min.y, 3);
    expect([f.min.x, f.max.x, f.min.z, f.max.z].map(Math.round)).toEqual([b.min.x, b.max.x, b.min.z, b.max.z].map(Math.round));
    expect(answers(now)).toEqual(answers(made));
  });

  it('has its left on its right in the other mirror', () => {
    const f = bounds(run(SITE + source + LEFT_RIGHT).items.filter(isOfRoof));
    expect(base.min.x - f.min.x).toBeCloseTo(b.max.x - base.max.x, 3);
    expect([f.min.y, f.max.y].map(Math.round)).toEqual([b.min.y, b.max.y].map(Math.round));
  });

  it('is the same again in a mirror of a mirror, with nothing said of its place', () => {
    for (const way of [FRONT_BACK, LEFT_RIGHT]) {
      const twice = run(SITE + source + way + way);
      expect(seen(twice)).toEqual(seen(made));
      expect(choiceOf(twice, 'Roof')).toEqual(choiceOf(made, 'Roof'));
    }
  });

  it.each(['frontBack', 'leftRight'])('stays where it was put when it is made again: %s', (way) => {
    for (const change of [
      `mirror("Roof", "${way}");`,
      'move("Roof", [120, 0, 0]);',
      'turn("Roof", 2);',
      `mirror("Roof", "${way}"); move("Roof", [0, 90, 0]); turn("Roof");`,
    ]) {
      const put = run(SITE + source + change);
      expect(seen(run(SITE + source + change + 'remake("Roof", {});')), change).toEqual(seen(put));
    }
    const back = run(SITE + source + 'move("Roof", [120, 0, 0]); turn("Roof"); remake("Roof", { place: null });');
    expect(seen(back)).toEqual(seen(made));
  });

  it('goes wherever that goes, and is made again there', () => {
    const what = made.items.some((i) => i.kind === 'box') ? '20′' : 'House';
    for (const way of ['move(W, [500, -300, 200]);', 'turn(W);', 'turn(W, 3);', 'mirror(W, "frontBack");', 'mirror(W, "leftRight");']) {
      const put = run(SITE + source + way.replace('W', JSON.stringify(what)));
      const [was, is] = [made, put].map((m) => bounds(m.items.filter(isOfRoof)));
      expect(Math.round(is!.max.z - is!.min.z), way).toBe(Math.round(was!.max.z - was!.min.z));
      expect(seen(run(SITE + source + way.replace('W', JSON.stringify(what)) + 'remake("Roof", {});')), way).toEqual(seen(put));
      expect(answers(put).states, way).toEqual(answers(made).states);
    }
  });
});

describe('a mirror', () => {
  it('leaves the clamps of a roof in the corner fittings', () => {
    const { items } = run(ON['on top of a container']!.replace(', clamps: "top"', '') + FRONT_BACK);
    const clamps = items.flatMap((i) => (i.kind === 'part' && i.part === 'corner-clamp' ? [i.at] : []));
    const { origin: o, size } = items.find((i) => i.kind === 'box')!;
    expect(clamps).toHaveLength(4);
    for (const c of clamps) {
      expect(Math.min(c.x - o.x, o.x + size.x - c.x)).toBeCloseTo(FITTING.x, 3);
      expect(Math.min(Math.abs(c.y - o.y), Math.abs(o.y + size.y - c.y))).toBeLessThan(1);
    }
  });

  it('is there for one thing and for things that were not made together', () => {
    const three = 'const a = [0, 100, 400].map((x) => add({ role: "post", material: "50x150", from: [x, 0, 0], to: [x, 0, 2000] }));';
    const at = (m: FramingModel) => m.items.map((i) => (i.kind === 'member' ? Math.round(i.start.x) + 0 : null));
    expect(at(run(three + 'mirror("post", "leftRight")'))).toEqual([400, 300, 0]);
    expect(at(run(three + 'mirror(a[1], "leftRight")'))).toEqual([0, 100, 400]);
    expect(() => run(three + 'mirror("post", "up")')).toThrow('the mirror');
  });
});

describe('a house that was turned', () => {
  const PLACE = 'site({ place: "Москва" });';
  const WARM = 'house({ name: "House", warm: true, safety: null, length: 8000, width: 6000 });';
  const heat = (m: FramingModel) => {
    const r = heatOf(m, findMaterial);
    if (typeof r === 'string') throw new Error(r);
    return r;
  };

  it.each(['turn("House");', 'mirror("House", "frontBack");', 'mirror("House", "leftRight"); turn("House", 3);'])(
    'is still that house: %s',
    (way) => {
      const [was, put, again] = ['', way, `${way} remake("House", {});`].map((s) => run(SITE + WARM + s)) as [FramingModel, FramingModel, FramingModel]; // prettier-ignore
      expect(seen(again)).toEqual(seen(put));
      expect(choiceOf(put, 'House')).toMatchObject({ length: 8000, width: 6000 });
      expect(put.items).toHaveLength(was.items.length);
    },
  );
  it('puts new piles under it and a new roof on it as it stands', () => {
    const rest = 'piles({ under: "House", name: "Piles", safety: null }); roof({ on: "House", name: "Roof", safety: null });';
    const bare = 'house({ name: "House", safety: null, length: 7000, width: 8400, middle: true, joist: "50x200" });';
    const [first, last] = [run(bare + rest + 'turn("House");'), run(bare + 'turn("House");' + rest)];
    expect(seen(last)).toEqual(seen(first));
  });
  it('loses as much heat through each of its own walls, but for the sun', () => {
    const sides = (m: FramingModel) => heat(m).faces.map((f) => [f.face.id, Math.round(f.face.area * 100)].join(' ')).sort(); // prettier-ignore
    const [was, now] = ['', 'mirror("House", "leftRight"); turn("House");'].map((s) => run(SITE + PLACE + WARM + s));
    expect(sides(now!)).toEqual(sides(was!));
  });
  it('is copied with its roof and its piles, and all of the copy can be made again', () => {
    const source = `${SITE} ${HOUSE} piles({ under: "House", name: "Piles" }); roof({ on: "House", name: "Roof", safety: null }); copy(["House", "Piles", "Roof"], [20000, 0, 0]);`;
    const { groups } = run(source);
    expect(groups).toHaveLength(6);
    const [, , , house, ...others] = groups.map((g) => g.made?.with ?? {});
    const copy = groups[3]!;
    expect(house).toBeDefined();
    expect(others.map((w) => w.on ?? w.under)).toEqual([copy.id, copy.id]);
  });
});

describe('projects of version 8 and before', () => {
  it('had canopies with a side: the same roof with a place', () => {
    const choice = { shape: 'canopy', sides: 200, right: 700 };
    const opened = (made: object) =>
      modelOf({ solsmith: 8, sizes: 'ru', things: [], groups: { r: { name: 'Roof', made: { by: 'roof', with: made } } } }).model.groups[0]!
        .made!.with;
    expect(opened({ ...choice, canopySide: 'front' })).toEqual({ shape: 'canopy', sides: 700, right: 200, place: { turn: 2 } });
    expect(opened({ ...choice, right: null, canopySide: 'front' })).toEqual({ ...choice, right: null, place: { turn: 2 } });
    expect(opened({ ...choice, canopySide: 'back' })).toEqual(choice);
    expect(opened({ shape: 'gable', canopySide: 'front' })).toEqual({ shape: 'gable' });
  });
});
