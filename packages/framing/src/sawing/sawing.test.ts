import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { commonArea, rect, signedArea, without, type Flat } from '@buildkit/geometry';
import { vec } from '@buildkit/geometry/vec3';
import type { Cutout, Cutouts } from '../joints/cutout';
import { ownCutouts } from '../joints/cutout';
import type { StickMaterial } from '../materials/materials';
import { findMaterial, presetOf } from '../materials/presets';
import { feetInches } from '../materials/units';
import { cutLength, memberLength, wideOutline } from '../model/geometry';
import { DEFAULT_SETTINGS, emptyModel, type FramingModel, type Item, type Member } from '../model/model';
import { takeoff } from '../order/takeoff';
import { BUILDING } from '../script';
import { finder } from '../script/read';
import { markOf } from './blank';
import type { PieceKind } from './kinds';
import { folded, inTwelve, marksOf, pieceFacts, placedOutline, sawPlans, workOf, type SawPlan } from './index';

const RAD = Math.PI / 180;
const stick = (id: string, material: string, length: number, more: Partial<Member> = {}): Member => ({
  id, kind: 'member', role: 'stick', material, start: vec(0, 0, 0), end: vec(length, 0, 0), roll: 0, cutStart: 0, cutEnd: 0, ...more,
}); // prettier-ignore
type Model = Pick<FramingModel, 'items' | 'settings' | 'preset'>;
const modelOf = (items: readonly Item[], settings = {}, preset: 'ru' | 'us' = 'ru'): Model => ({
  preset,
  items,
  settings: { ...DEFAULT_SETTINGS, ...settings },
});
const plansOf = (m: Model, asked: Cutouts = new Map()): SawPlan[] => {
  const find = finder({ customMaterials: [], ...m });
  return sawPlans(m, find, takeoff(m, find).sticks, asked);
};
const area = (rings: readonly (readonly Flat[])[]) => rings.reduce((s, r) => s + signedArea(r), 0);
const seeded = (from: number) => {
  let seed = from;
  return (a = 0, b = 1) => a + ((b - a) * (seed = (seed * 16_807) % 2_147_483_647)) / 2_147_483_647;
};

/** Checks a map with polygons: nothing overlaps, no blade goes through a piece, nothing leaves its stick. */
function checkMap(plans: readonly SawPlan[], m: Model): void {
  const { kerf } = m.settings;
  for (const { material, sticks, kinds } of plans) {
    const h = material.height;
    for (const s of sticks) {
      const name = `${material.id} ${s.key}`;
      const outlines = s.pieces.map((p) => placedOutline(p, h));
      for (const [i, a] of outlines.entries()) {
        const xs = a.map((p) => p[0]);
        expect(Math.min(...xs), name).toBeGreaterThanOrEqual(-1e-6);
        expect(Math.max(...xs), name).toBeLessThanOrEqual(s.stock + 1e-6);
        // as long as it is drawn, or up to a mark longer
        expect(s.pieces[i]!.length, name).toBeGreaterThanOrEqual(s.pieces[i]!.kind.blank.length - 1e-6);
        expect(s.pieces[i]!.length, name).toBeLessThanOrEqual(s.pieces[i]!.kind.blank.length + markOf(presetOf(m.preset).units) + 1e-6);
        for (const b of outlines.slice(i + 1)) expect(commonArea([a], [b]), name).toBeLessThan(1e-3);
      }
      // square cuts first; once a piece is off, the blade cannot spoil it
      const lines = [...s.lines].sort((a, b) => Math.abs(a.angle) - Math.abs(b.angle));
      const off = new Set<number>();
      for (const l of lines) {
        const t = Math.tan(l.angle * RAD);
        const wide = (kerf / Math.cos(l.angle * RAD)) * (l.side === 'beyond' ? 1 : -1);
        const x = (u: number) => l.at + t * (u + h / 2);
        const band: Flat[] = [[x(-h / 2), -h / 2], [x(-h / 2) + wide, -h / 2], [x(h / 2) + wide, h / 2], [x(h / 2), h / 2]]; // prettier-ignore
        outlines.forEach((o, i) => {
          if (off.has(i)) return;
          expect(commonArea([o], [band]), `${name} at ${l.at}`).toBeLessThan(0.5);
        });
        // what lies wholly on one side of a line and next to it is off when its other line is sawn too; here only neighbours matter
        const side = outlines.findIndex(
          (o) => Math.max(...o.map((p) => p[0] - x(p[1]))) < 0.5 && Math.max(...o.map((p) => p[0] - x(p[1]))) > -0.5,
        );
        if (side >= 0 && l.side === 'beyond') off.add(side);
      }
    }
    // every stick of the model is on the map once
    const ids = sticks.flatMap((s) => s.ids.flat());
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sticks) for (const one of s.ids) one.forEach((id, i) => expect(s.pieces[i]!.kind.ids).toContain(id));
    expect(kinds.reduce((n, k) => n + k.ids.length, 0)).toBe(m.items.filter((i) => i.kind === 'member' && i.material === material.id).length); // prettier-ignore
  }
}

/** The drawing of a piece laid over the stick of the model: what is in one and not in the other, mm². */
function offBy(k: PieceKind, m: Member, asked: readonly Cutout[]): number {
  const flip = k.flips.get(m.id)!;
  const [w, h] = [k.material.width, k.material.height];
  const lean = (h / 2) * Math.abs(Math.tan(m.cutStart * RAD));
  const exact = cutLength(m, k.material);
  const all = [...ownCutouts(m, k.material), ...asked];
  const from = (face: Cutout['face']): Flat[][] => {
    const isWide = face === 'wide';
    const cut = all.filter((c) => c.face === face).map((c) => c.outline);
    return without(isWide ? wideOutline(m, k.material) : rect(-lean, exact - lean, -w / 2, w / 2), cut);
  };
  const drawn = (rings: readonly (readonly Flat[])[], isUpsideDown: boolean) =>
    rings.map((r) => r.map(([x, y]): Flat => [flip.along ? exact - x - lean : x - lean, isUpsideDown ? -y : y]));
  const differ = (a: Flat[][], b: Flat[][]) => {
    const [p, q] = [a, b].map((r) => Math.abs(area(r))) as [number, number];
    // holes run the other way round, so what is shared is counted ring by ring
    const shared = a.reduce(
      (s, r) => s + b.reduce((t, o) => t + Math.sign(signedArea(r)) * Math.sign(signedArea(o)) * commonArea([r], [o]), 0),
      0,
    );
    return p + q - 2 * Math.abs(shared);
  };
  if (flip.isRolled) return differ(drawn(k.outline, flip.up), from('narrow'));
  const narrow = k.narrow ? differ(drawn(k.narrow, flip.side), from('narrow')) : 0;
  return differ(drawn(k.outline, flip.up), from('wide')) + narrow;
}
function checkBodies(plans: readonly SawPlan[], m: Model, asked: Cutouts = new Map()): void {
  const mark = markOf(presetOf(m.preset).units);
  const by = new Map(m.items.map((i) => [i.id, i]));
  for (const { kinds } of plans)
    for (const k of kinds)
      for (const id of k.ids) {
        const rim = k.cutouts.reduce((s, c) => s + c.outline.length * k.material.height, 0);
        // a mark at the end, half a mark at every side that is sawn, and a twentieth of a degree
        const most = mark * k.material.height * 1.1 + mark * rim + 2 * (k.material.height ** 2 * 0.001 * (1 + Math.max(...k.blank.slants.map(Math.abs)) ** 2)); // prettier-ignore
        expect(offBy(k, by.get(id) as Member, asked.get(id) ?? []), `${k.key} ${id}`).toBeLessThan(most);
      }
}

describe('pieces worked out by hand', () => {
  // a level seat 90 wide in a rafter at 30°, the wall under it from x = 500 along its middle line
  const mat = findMaterial('ru-50x200') as StickMaterial;
  const rise = 30 * RAD;
  const rafter = stick('r', mat.id, 0, {
    role: 'rafter',
    end: vec(4000 * Math.cos(rise), 0, 4000 * Math.sin(rise)),
    cutStart: 30,
    cutEnd: 30,
  });
  // level: 90 · cos 30° = 77.94 down the slope and 45 into the wood; plumb: from there 25.98 further down to the edge
  const seat: Cutout = { kind: 'seat', face: 'wide', outline: [[500, -100], [525.98, -100 + 45], [603.92, -100]] }; // prettier-ignore
  const [plan] = plansOf(modelOf([rafter]), new Map([['r', [seat]]]));
  const kind = plan!.kinds[0]!;

  it('a rafter at 30°: 4000 + 200 · tan 30° = 4115.47, sawn at 4116, and 4000 along each edge', () => {
    expect(kind).toMatchObject({ mark: 'A1', angles: [30, 30], up: 'far', roles: ['rafter'] });
    expect(kind.blank.length).toBe(4116);
    const facts = pieceFacts(kind);
    // the hair that it is longer is at its end
    expect(facts.near).toBeCloseTo(4000.53, 2);
    expect(facts.far).toBeCloseTo(4000.53, 2);
    expect(plan!.sticks).toHaveLength(1);
    expect(plan!.sticks[0]!.stock).toBe(6000);
  });

  it('its seat: 45 deep, a level side of 90 and a plumb one of 52, measured from the corner of the near edge', () => {
    const [s] = pieceFacts(kind).cutouts;
    // the near edge begins at the tip: the middle line starts 100 · tan 30° = 57.74 further on
    expect(s).toMatchObject({ edge: 'near', from: 558, to: 662, deep: 45, isSquare: false, corners: [{ along: 584, deep: 45 }] });
    expect(s!.sides.map((x) => [x.way, Math.round(x.length), Math.round(x.angle)])).toEqual(
      expect.arrayContaining([['level', 90, 30], ['plumb', 52, 60]]), // prettier-ignore
    );
  });

  it('the rafter of the other slope is the same piece, whichever end it was drawn from', () => {
    const [x, z] = [4000 * Math.cos(rise), 4000 * Math.sin(rise)];
    const other = { ...rafter, id: 'o', start: vec(x, 0, z), end: vec(2 * x, 0, 0), cutStart: -30, cutEnd: -30 };
    const seen: Cutout = { ...seat, outline: seat.outline.map(([along, up]) => [4000 - along, up] as const).reverse() };
    const plans = plansOf(modelOf([rafter, other]), new Map([['r', [seat]], ['o', [seen]]])); // prettier-ignore
    expect(plans[0]!.kinds.map((k) => [k.mark, k.ids, k.up])).toEqual([['A1', ['r', 'o'], 'far']]);
    checkBodies(plans, modelOf([rafter, other]), new Map([['r', [seat]], ['o', [seen]]])); // prettier-ignore
  });

  it('a pair of mitred pieces shares a cut: both on 3 m with 21 mm to spare', () => {
    // 1550 tip to tip and 100 high at 45°: 3100 − 100 + 4 / cos 45° = 3005.66 needs a longer stick, 1540 does not
    const braces = [1, 2].map((n) => stick(`b${n}`, 'ru-50x100', 1540 - 100, { cutStart: 45, cutEnd: -45 }));
    const [p] = plansOf(modelOf(braces));
    const [s, ...more] = p!.sticks;
    expect(more).toEqual([]);
    expect(p!.kinds).toHaveLength(1);
    expect(p!.kinds[0]!.blank.length).toBe(1540);
    expect(s!.stock).toBe(3000);
    expect(s!.pieces.map((x) => x.flip.up)).toEqual([false, true]);
    // near edge: tip at 0, its end at 1540, and the next one starts after a cut 5.66 wide and ends 1340 + 100 further
    expect(s!.lines).toEqual([
      { at: 0, angle: 45, side: 'before' },
      { at: 1540, angle: -45, side: 'beyond' },
      { at: 2886, angle: 45, side: 'beyond' },
    ]);
    expect(s!.isTrimmed).toBe(true);
  });

  it('a deck board with a notch at a post is another kind than a plain one, and its mirror is not the same', () => {
    const deck = (id: string, notches: Member['notches']) => stick(id, 'ru-deck-pine-28x140', 2000, { role: 'decking', roll: 90, notches });
    const [p] = plansOf(
      modelOf([
        deck('plain', undefined),
        deck('a', [{ from: 300, to: 410, deep: 45 }]),
        // the same board end for end: from the other end and the other edge
        deck('b', [{ from: 1590, to: 1700, deep: -45 }]),
        // to have this one it would have to lie on its face
        deck('mirror', [{ from: 300, to: 410, deep: -45 }]),
      ]),
    );
    expect(p!.kinds.map((k) => [k.mark, k.ids])).toEqual([
      ['A1', ['plain']],
      ['A2', expect.any(Array)],
      ['A3', expect.any(Array)],
    ]);
    expect(p!.kinds.slice(1).map((k) => k.ids.join()).sort()).toEqual(['a,b', 'mirror']); // prettier-ignore
    const facts = p!.kinds.map((k) => pieceFacts(k).cutouts.map((c) => [c.edge, c.from, c.to, c.deep, c.isSquare]));
    expect(facts[0]).toEqual([]);
    expect(facts.slice(1)).toEqual(expect.arrayContaining([[['near', 300, 410, 45, true]], [['near', 1590, 1700, 45, true]]]));
    // plain boards have two good faces
    const plain = (id: string, deep: number) => stick(id, 'ru-50x150', 2000, { notches: [{ from: 300, to: 410, deep }] });
    expect(plansOf(modelOf([plain('a', 45), plain('b', -45)]))[0]!.kinds).toHaveLength(1);
  });

  it('a square post is the same on either face', () => {
    const post = (id: string, more: Partial<Member> = {}) => stick(id, 'ru-100x100', 2400, { role: 'post', end: vec(0, 0, 2400), ...more });
    const lap = (face: Cutout['face'], a: number, b: number): Cutout => ({ kind: 'lap', face, outline: rect(2300, 2400, a, b) });
    const m = modelOf([post('a'), post('b'), post('c')]);
    const asked = new Map([['a', [lap('wide', 0, 50)]], ['b', [lap('narrow', -50, 0)]], ['c', [lap('narrow', 0, 50)]]]); // prettier-ignore
    const plans = plansOf(m, asked);
    expect(plans[0]!.kinds).toHaveLength(1);
    expect(pieceFacts(plans[0]!.kinds[0]!).cutouts[0]).toMatchObject({ edge: 'near', deep: 50, isSquare: true });
    checkBodies(plans, m, asked);
  });
});

describe('marks', () => {
  it('do not depend on the order things were drawn in, nor on their names', () => {
    const list = [2400, 1200, 3000, 1200].map((l, i) => stick(`s${i}`, i % 2 ? 'ru-50x100' : 'ru-50x150', l));
    const marks = (items: readonly Member[]) => {
      const m = marksOf(plansOf(modelOf(items)));
      return items.map((i) => `${m.get(i.id)} ${memberLength(i)}`).sort();
    };
    expect(marks(list)).toEqual(['A1 3000', 'A2 2400', 'B1 1200', 'B1 1200']);
    expect(marks([...list].reverse().map((m, i) => ({ ...m, id: `x${i}` })))).toEqual(marks(list));
  });
});

describe('the lines on a stick', () => {
  it('are measured from one end with the cuts counted: 1900, 3804, 5708 for three of 1900', () => {
    const three = [1, 2, 3].map((n) => stick(`s${n}`, 'ru-50x150', 1900));
    const [s] = plansOf(modelOf(three))[0]!.sticks;
    expect(s!.lines).toEqual([1900, 3804, 5708].map((at) => ({ at, angle: 0, side: 'beyond' })));
    // 6000 − 10 for the crooked end − 5708 − 4
    expect(s).toMatchObject({ stock: 6000, rest: 278, isTrimmed: true });
  });

  it('stay on sixteenths with a cut of 4 mm, and a full stick gets finer marks instead of short pieces', () => {
    const inch = 25.4;
    const loose = plansOf(
      modelOf(
        [1, 2, 3].map((n) => stick(`s${n}`, 'na-2x6', 30 * inch)),
        {},
        'us',
      ),
    )[0]!.sticks[0]!;
    expect(loose.lines.map((l) => feetInches(l.at))).toEqual([`2' 6"`, `5' 3/16"`, `7' 6 3/8"`]);
    // 8 ft less two cuts of 4 mm in three: 810.13 each, or 31 14.3/16"
    const third = (8 * 12 * inch - 8) / 3;
    const tight = plansOf(modelOf([1, 2, 3].map((n) => stick(`t${n}`, 'na-2x6', Math.floor(third / (inch / 16)) * (inch / 16))), {}, 'us'))[0]!.sticks; // prettier-ignore
    expect(tight).toHaveLength(1);
    expect(tight[0]!.stock).toBeCloseTo(8 * 12 * inch, 6);
    for (const p of tight[0]!.pieces) expect(p.length).toBeGreaterThanOrEqual(p.kind.blank.length - 1e-6);
  });

  it('leave a piece as long as its stick alone, and say that nothing can be taken off its end', () => {
    const [s] = plansOf(modelOf([stick('a', 'ru-50x150', 6000)]))[0]!.sticks;
    expect(s).toMatchObject({ lines: [], rest: 0, isTrimmed: false });
  });

  it('count a crooked end in what is bought only when asked', () => {
    const two = [stick('a', 'ru-50x150', 2998), stick('b', 'ru-50x150', 2998)];
    expect(plansOf(modelOf(two))[0]!.sticks.map((s) => [s.ids.length, s.isTrimmed])).toEqual([[1, false]]);
    expect(plansOf(modelOf(two, { trim: 10 }))[0]!.sticks.reduce((n, s) => n + s.ids.length, 0)).toBe(2);
  });
});

describe('the order of work', () => {
  it('sets the saw once to every angle, square first, and stops a block for what comes often', () => {
    const slanted = { cutStart: 30, cutEnd: 30 };
    const items = [
      ...[1, 2, 3, 4, 5].map((n) => stick(`s${n}`, 'ru-50x150', 1200)),
      stick('r1', 'ru-50x150', 2500, slanted),
      stick('r2', 'ru-50x150', 2500, slanted),
    ];
    const work = workOf(plansOf(modelOf(items))[0]!);
    expect(work.settings.map((s) => [s.angle, s.marks])).toEqual([[0, ['A2']], [30, ['A1']]]); // prettier-ignore
    expect(work.blocks).toEqual([{ marks: ['A2'], length: 1200, count: 5 }]);
  });
  it('knows slopes as builders say them', () => {
    expect([26.565, 45, 18.43].map(inTwelve)).toEqual([6, 12, 4]);
  });
});

describe('whole projects', () => {
  const build = (source: string, sizes: 'ru' | 'us') =>
    runScript(source, { name: '', model: emptyModel(sizes) }, BUILDING, { step: 1 }).state.model;
  it.each([
    ['ru', 'house({ length: 6000, width: 4000, name: "House" })\nroof({ on: "House", pitch: 30, shape: "gable" })\nterrace({ around: "House", sides: ["front", "right"], width: 2000 })'],
    ['us', 'house({ length: 7315.2, width: 4876.8, name: "House" })\nroof({ on: "House", shape: "gable", pitch: 26.6 })\nterrace({ around: "House", sides: ["front"], width: 2400 })'],
    ['ru', 'container()\nroof({ pitch: 10 })'],
  ] as const)('of our generators in %s can be sawn: %s', (sizes, source) => {
    const m = build(source, sizes);
    const plans = plansOf(m);
    expect(plans.length).toBeGreaterThan(2);
    checkMap(plans, m);
    checkBodies(plans, m);
  }); // prettier-ignore

  it('of random sticks with random pieces sawn out can be sawn too', () => {
    const next = seeded(3);
    for (let n = 0; n < 40; n++) {
      const sizes = n % 2 ? 'us' : 'ru';
      const mat = findMaterial(['ru-50x200', 'na-2x6', 'ru-150x150', 'na-2x10'][n % 4]!) as StickMaterial;
      const some = () => (next() < 0.4 ? 0 : [10, 22.5, 30, 45][Math.floor(next(0, 4))]! * (next() < 0.5 ? -1 : 1));
      const items = Array.from({ length: 14 }, (_, i) =>
        stick(`s${i}`, mat.id, next() < 0.5 ? 1200 : next(450, 2900), {
          cutStart: some(), cutEnd: some(), roll: next(0, 360),
          ...(next() < 0.3 && { notches: [{ from: 300, to: 400, deep: next() < 0.5 ? 40 : -40 }] }),
        }),
      ); // prettier-ignore
      const asked = new Map(
        items.slice(0, 6).map((m, i): [string, Cutout[]] => {
          const [half, x] = [(i % 2 ? mat.width : mat.height) / 2, next(150, 300)];
          return [m.id, [{ kind: 'lap', face: i % 2 ? 'narrow' : 'wide', outline: rect(x - 100, x, -half, next(-0.5, 0) * half) }]];
        }),
      );
      const m = modelOf(items, { kerf: [2.4, 4, 3.175][n % 3] }, sizes);
      const plans = plansOf(m, asked);
      checkMap(plans, m);
      checkBodies(plans, m, asked);
    }
  });
});

describe('a drawing', () => {
  it('keeps ends and cutouts as they are and leaves out what is plain between them', () => {
    const [p] = plansOf(modelOf([stick('a', 'ru-50x200', 5000, { notches: [{ from: 2000, to: 2100, deep: 50 }] })]));
    const f = folded(p!.kinds[0]!);
    expect(f.breaks).toHaveLength(2);
    expect(f.at(2100) - f.at(2000)).toBeCloseTo(100, 6);
    expect(f.width).toBeLessThan(1200);
    const short = folded(plansOf(modelOf([stick('a', 'ru-50x200', 400)]))[0]!.kinds[0]!);
    expect(short).toMatchObject({ width: 400, breaks: [] });
  });
});
