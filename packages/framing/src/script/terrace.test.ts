import { ScriptError, Timeline } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { guideOf } from '../assembly/guide';
import { fromFile, toFile } from '../file/world';
import { countFixings, jointRows, jointsUnder } from '../joints';
import { loose, overlaps } from '../generate/terrace.fixture';
import { PRESETS, type BuiltInId } from '../index';
import { boundsOf, itemPoints } from '../model/geometry';
import { emptyModel, type FramingModel, type Item, type Member, type Role } from '../model/model';
import { protectionOf } from '../protect';
import { judge } from '../strength';
import { offered } from '../model/swap';
import { BUILDING, type Project } from './index';
import { commandNow } from './project';
import { pullsOf } from './pull';
import { finder } from './read';

const EMPTY: Project = { name: 'Test', model: emptyModel('ru') };
const run = (source: string, on = EMPTY, step = 1) => runScript(source, on, BUILDING, { step });
const says = (source: string, on = EMPTY): string => {
  try {
    run(source, on, 9);
  } catch (e) {
    if (e instanceof ScriptError) return e.message;
    throw e;
  }
  return 'nothing wrong';
};
const SITE = 'site({ code: "ru", snow: 1.5, wind: 0.23, soil: "firm", frost: 1.2, cargo: 5 })\n';
const RAISED = 'container({ size: "20", at: [0, 0, 500] })\n';
/** Usual sizes: nothing is worked out, which these are not about. */
const PLAIN = 'safety: null';

const deckIn = (m: FramingModel): readonly Item[] => {
  const g = m.groups.find((x) => x.made?.by === 'terrace')!;
  return m.items.filter((i) => i.group === g.id);
};
const sticks = (m: FramingModel, role: Role) => deckIn(m).filter((i): i is Member => i.kind === 'member' && i.role === role);
/** Everything of the terrace against itself and against all else that is there. */
function right(m: FramingModel): void {
  const deck = deckIn(m);
  expect(overlaps(deck)).toEqual([]);
  expect(loose(deck)).toEqual([]);
  const others = m.items.filter((i): i is Member => i.kind === 'member' && !deck.includes(i));
  const ids = new Set(deck.map((i) => i.id));
  expect(overlaps([...deck, ...others]).filter((o) => o.split(' × ').some((x) => ids.has(x.split(' ')[1]!)))).toEqual([]);
}
const at = (m: FramingModel, x: number, y: number) =>
  sticks(m, 'decking').some((b) => {
    const { min, max } = boundsOf(itemPoints(b, finder(m)))!;
    return x > min.x && x < max.x && y > min.y && y < max.y && !b.notches;
  });

describe('a terrace along a part of a side', () => {
  const boardsIn = (m: FramingModel) => {
    const { min, max } = boundsOf(sticks(m, 'decking').flatMap((b) => [...itemPoints(b, finder(m))]))!;
    return [min.x, max.x, min.y, max.y].map(Math.round);
  };
  const of = (choices: string) => run(`${RAISED}terrace({ around: "20′", ${choices}, ${PLAIN} })`).state.model;

  it.each([
    ['the half on the left', 'sides: ["front"], endGap: 3029', 0, 3029],
    ['the half on the right', 'sides: ["front"], startGap: 3029', 3029, 6058],
    ['a piece in the middle', 'sides: ["front"], startGap: 1500, endGap: 1500', 1500, 4558],
    ['past both corners', 'sides: ["front"], startGap: -1000, endGap: -500', -1000, 6558],
    ['the back begins on the right', 'sides: ["back"], startGap: 2000', 0, 4058],
  ])('takes %s', (_, choices, from, to) => {
    const m = of(choices);
    right(m);
    expect(boardsIn(m).slice(0, 2)).toEqual([from, to]);
  });

  it('goes round a corner and stops short of the next ones', () => {
    const m = of('sides: ["front", "left"], width: 1500, startGap: 1000, endGap: 2000');
    right(m);
    const [x0, x1, y0, y1] = boardsIn(m);
    // it begins at the back on the left side, and ends on the front
    expect([x1, y1]).toEqual([4058, 1438]);
    expect(x0).toBeLessThan(-1400);
    expect(y0).toBeLessThan(-1400);
  });

  it('says when too little is left of it', () => {
    expect(says(`${RAISED}terrace({ around: "20′", sides: ["front"], endGap: 5600, ${PLAIN} })`)).toContain('terraceSmall 600');
  });

  it('can be pulled at both ends, and says how long it is', () => {
    const m = of('sides: ["front"], endGap: 3029');
    const pulls = pullsOf(
      m,
      deckIn(m).map((i) => i.id),
    )!.pulls;
    expect(pulls.map((p) => p.name)).toEqual(['width', 'startGap', 'endGap']);
    const end = pulls[2]!;
    expect([end.at.x, end.reads(end.value), end.reads(1029)].map(Math.round)).toEqual([expect.any(Number), 3029, 5029]);
    expect(end.way.x * end.times).toBeLessThan(0);
    expect(end.reads(end.max)).toBeCloseTo(600, 0);
    // pulled out by two metres it is two metres longer there
    const xs = end.outline(1029).flatMap(([a, b]) => [a.x, b.x]);
    expect(Math.max(...xs) - Math.max(...end.outline(3029).flatMap(([a, b]) => [a.x, b.x]))).toBeCloseTo(2000, 0);
  });
});

describe('a terrace where a roof stands on posts', () => {
  const ROOFED = `${SITE}container({ size: "20", at: [0, 0, 0] })\nroof({ on: "20′", shape: "canopy", ${PLAIN} })\n`;
  const DECK = 'terrace({ around: "20′", sides: ["back"], width: 2400, name: "Deck", ';
  const posts = (m: FramingModel) => m.items.filter((i): i is Member => i.kind === 'member' && i.role === 'post' && i.start.z < 600);
  const verdicts = (m: FramingModel) => judge(m, m.site!, finder(m), offered(m)).flatMap(({ v }) => (v ? [v] : []));
  const { state } = run(`${ROOFED}${DECK}safety: 1 })`);

  it('has its outer beam against them, and no piles there', () => {
    right(state.model);
    const row = posts(state.model);
    expect(row.length).toBeGreaterThan(2);
    const [beams, piles] = [sticks(state.model, 'beam'), sticks(state.model, 'pile')];
    const holds = (p: Member, b: Member) => {
      const [along, across] = b.start.x === b.end.x ? (['y', 'x'] as const) : (['x', 'y'] as const);
      const [from, to] = [Math.min(b.start[along], b.end[along]), Math.max(b.start[along], b.end[along])];
      return Math.abs(b.start[across] - p.start[across]) < 160 && from < p.start[along] && to > p.start[along];
    };
    expect(row.filter((p) => beams.some((b) => holds(p, b))).length).toBeGreaterThan(1);
    for (const p of piles) for (const q of row) expect(Math.hypot(q.start.x - p.start.x, q.start.y - p.start.y)).toBeGreaterThan(850);
    // with piles of its own it had no room there at all
    expect(says(`${ROOFED}${DECK}onPosts: false, pilesApart: 0, ${PLAIN} })`)).toContain('terraceBlocked');
  });
  it('is held by the posts and their piles, in every check, and tells what its bolts bear', () => {
    const all = verdicts(state.model);
    expect(all.map((v) => v.state)).not.toContain('no');
    const floor = all.find((v) => v.parts.some((p) => p.kind === 'board'))!;
    expect(floor.doubts).toEqual([]);
    expect(
      floor.parts
        .find((p) => p.kind === 'post')!
        .checks.map((c) => c.kind)
        .sort(),
    ).toEqual(['bending', 'compression']);
    expect(floor.needs.find((n) => n.kind === 'sides')!.down).toBeGreaterThan(1);
  });
  it('comes back from a file of an earlier version as it was: on piles of its own', () => {
    const before = run(ROOFED).state;
    const asked = { do: 'terrace', args: [{ around: '20′', sides: ['back'], width: 2400, safety: null }] };
    const [then, now] = [11, 12].map((v) => commandNow(asked, before.model, v).args[0]);
    expect(then).toMatchObject({ onPosts: false, pilesApart: 0 });
    expect(now).toEqual(asked.args[0]);
    expect(commandNow({ do: 'roof', args: [{ mountBy: 'posts' }] }, before.model, 11).args[0]).toMatchObject({ pilesApart: 0 });
  });
});

describe('piles that would be too close to others', () => {
  const near = (m: FramingModel) =>
    judge(m, m.site!, finder(m), offered(m)).flatMap(({ v }) => v?.parts.flatMap((p) => (p.apart ? [p] : [])) ?? []);
  const PILED = `${SITE}${RAISED}piles({ under: "20′", ${PLAIN} })\n`;
  const roof = (more: string) => `roof({ on: "20′", shape: "gable", mountBy: "posts", ${more} })`;

  it('are a no, with the two that are and how far apart they have to be', () => {
    const { model } = run(`${PILED}${roof(`pilesApart: 0, ${PLAIN}`)}`).state;
    const [part] = near(model);
    expect(part!.checks.find((c) => c.kind === 'apart')).toMatchObject({ value: 184, allowed: 900, ref: { doc: 'sp24', clause: '8.13' } });
    expect(part!.apart!.least).toBe(900);
    const [a, b] = [part!.id, part!.apart!.id].map((id) => model.items.find((i): i is Member => i.id === id && i.kind === 'member')!);
    expect(a!.group).not.toBe(b!.group);
    // more of them would only be closer still
    expect(part!.more).toBeUndefined();
  });
  it.each(['20', '40'])('are not made: posts beside a container of %s ft stand between its piles', (size) => {
    const m = run(`${PILED.replace('"20"', `"${size}"`).replaceAll('20′', `${size}′`)}${roof(PLAIN).replace('20′', `${size}′`)}`).state
      .model;
    expect(near(m)).toEqual([]);
    const clamps = m.items.filter((i) => i.kind === 'part' && i.part === 'corner-clamp');
    expect(clamps).toEqual([]);
  });
  it('are not made at the corner of a deck: one beam hangs on the other there', () => {
    const m = run(`${SITE}house({ name: "House", length: 6000, width: 4000, ${PLAIN} })\nterrace({ around: "House", sides: ["front", "right"], width: 2400, ${PLAIN} })`).state.model; // prettier-ignore
    right(m);
    expect(near(m)).toEqual([]);
  });
});

describe('a terrace beside what is there', () => {
  it('has its boards just under the doorstep of a container, and nothing where its doors swing', () => {
    const { state } = run(`${RAISED}terrace({ around: "20′", sides: ["front", "right"], ${PLAIN} })`);
    right(state.model);
    const box = state.model.items.find((i) => i.kind === 'box')!;
    const top = Math.max(...sticks(state.model, 'decking').map((b) => b.start.z)) + 15;
    // the doors open over it, clear of their lower edge
    expect(top).toBeGreaterThan(500);
    expect(top).toBeLessThan(500 + 160);
    expect(at(state.model, 7000, 1200)).toBe(true);
    expect(box).toBeDefined();
    // on the ground they could not
    expect(says('container({ size: "20" })\nterrace({ around: "20′", sides: ["right"], safety: null })')).toMatch(/terraceRoom/);
  });

  it('goes round a house by the same words, and round anything else by its id', () => {
    const house = run(
      `house({ length: 6000, width: 4000, name: "House" })\nterrace({ around: "House", sides: ["front", "left", "back"], ${PLAIN} })`,
    );
    right(house.state.model);
    // something it has never heard of: a group of sticks that somebody drew
    const bench = `const a = add({ role: "post", material: "200x200", from: [0, 0, 0], to: [0, 0, 900] });
      const b = add({ role: "post", material: "200x200", from: [1500, 300, 0], to: [1500, 300, 900] });
      group([a, b], "Bench");
      terrace({ around: "Bench", sides: ["front", "right", "back", "left"], height: 500, ${PLAIN} })`;
    const { state } = run(bench);
    right(state.model);
    expect(at(state.model, 700, 1200)).toBe(true);
    expect(at(state.model, 700, 150)).toBe(false);
  });

  it('steps aside for the piles under a container and the posts of a roof over it', () => {
    const all = `${RAISED}piles({ under: "20′" })\nroof({ on: "20′", ${PLAIN} })\nterrace({ around: "20′", sides: ["front", "right", "back", "left"], width: 3000, ${PLAIN} })`;
    const { model } = run(all).state;
    right(model);
    const posts = model.items.filter((i): i is Member => i.kind === 'member' && i.role === 'post');
    expect(posts.length).toBeGreaterThan(0);
    for (const p of posts) expect(at(model, p.start.x, p.start.y)).toBe(false);
  });

  it('is framed anew when something is put in its place, moved, or taken away', () => {
    const plain = run(`terrace({ length: 5000, width: 3000, height: 700, at: [0, 0, 0], name: "Deck", ${PLAIN} })`).state;
    const again = (source: string, on: Project, step: number) => run(`${source}\nremake("Deck")`, on, step).state;
    const tank = again('add({ role: "container", name: "Tank", id: "tank", at: [2000, 1000, 0], size: [900, 900, 1500] })', plain, 20);
    right(tank.model);
    expect([at(tank.model, 2450, 1450), at(tank.model, 4000, 1450)]).toEqual([false, true]);
    const moved = again('move("tank", [1600, 0, 0])', tank, 40);
    right(moved.model);
    expect([at(moved.model, 2450, 1450), at(moved.model, 4050, 1450)]).toEqual([true, false]);
    const gone = again('remove("tank")', moved, 60);
    const shape = (p: Project) => deckIn(p.model).map((i) => i.kind === 'member' && [i.role, i.material, i.start, i.end, i.notches]);
    expect(shape(gone)).toEqual(shape(plain));
    // what cannot be framed says why
    expect(says('add({ role: "container", name: "Rock", id: "rock", at: [-100, -100, 0], size: [5200, 3200, 1500] })\nremake("Deck")', plain)).toMatch(/terraceBlocked.*"rock"/); // prettier-ignore
  });

  it('gives way by itself to whatever comes later: a tree, a roof on posts, piles, or its own move', () => {
    const deck = `terrace({ length: 5000, width: 3000, height: 700, at: [0, 0, 0], name: "Deck", ${PLAIN} })\n`;
    const plain = run(deck).state;
    const tree = run(
      'add({ role: "post", id: "tree", material: "200x200", from: [2450, 1450, 0], to: [2450, 1450, 4000] })',
      plain,
      20,
    ).state;
    right(tree.model);
    expect([at(plain.model, 2450, 1450), at(tree.model, 2450, 1450)]).toEqual([true, false]);
    const gone = run('remove("tree")', tree, 30).state;
    const shape = (p: Project) => deckIn(p.model).map((i) => i.kind === 'member' && [i.role, i.start, i.end, i.notches]);
    expect(shape(gone)).toEqual(shape(plain));
    const off = run('move("Deck", [0, 6000, 0])', tree, 40).state;
    right(off.model);
    expect(at(off.model, 2450, 7450)).toBe(true);
    right(run('move("Deck", [0, -6000, 0])', off, 50).state.model);

    const around = `${RAISED}terrace({ around: "20′", sides: ["front", "back"], width: 3000, ${PLAIN} })\n`;
    const { model } = run(`${around}piles({ under: "20′", ${PLAIN} })\nroof({ on: "20′", shape: "canopy", ${PLAIN} })`).state;
    expect(model.items.some((i) => i.kind === 'member' && i.role === 'post')).toBe(true);
    right(model);
  });

  it('is left alone by what is far from it, and keeps what was changed in it by hand', () => {
    const start = run(`terrace({ length: 5000, width: 3000, height: 700, at: [0, 0, 0], name: "Deck", ${PLAIN} })`).state;
    const far = run('add({ role: "post", material: "100x100", from: [20000, 0, 0], to: [20000, 0, 2000] })', start, 20).state;
    expect(deckIn(far.model)).toEqual(deckIn(start.model));
    const last = sticks(start.model, 'decking').at(-1)!;
    const less = run(`remove("${last.id}")`, start, 30).state;
    const boards = sticks(less.model, 'decking').length;
    expect(boards).toBe(sticks(start.model, 'decking').length - 1);
    const post = run('add({ role: "post", material: "50x50", from: [6000, 1000, 0], to: [6000, 1000, 2000] })', less, 40).state;
    expect(sticks(post.model, 'decking')).toHaveLength(boards);
  });

  it('follows the ground: level over a slope, on piles that hold where it is lowest', () => {
    const land = { name: 'Plot', step: 2000, columns: 4, rows: 4, levels: Array.from({ length: 16 }, (_, i) => -200 * (i % 4)), at: { x: 0, y: 0 }, turn: 0, zero: 0 }; // prettier-ignore
    const on = { ...EMPTY, model: { ...EMPTY.model, land } } as Project;
    const { model } = run(`${SITE}terrace({ length: 5000, width: 3000, height: 500, at: [0, 0, 0] })`, on).state;
    right(model);
    // its boards are 500 over the highest ground, and somebody could fall further at the low end only
    expect(new Set(sticks(model, 'decking').map((b) => Math.round(b.start.z + 15)))).toEqual(new Set([500]));
    expect(judge(model, model.site!, finder(model), offered(model)).map((j) => j.v?.state)).toEqual(['go']);
    const posts = sticks(model, 'rail').map((r) => Math.min(r.start.x, r.end.x));
    expect(posts.length).toBeGreaterThan(0);
  });

  it('moves, turns and is mirrored as a whole, and is made again where it is then', () => {
    const start = run(`terrace({ length: 4000, width: 2500, height: 700, at: [0, 0, 0], name: "Deck", ${PLAIN} })`).state;
    const next = run('move("Deck", [500, 9000, 0]); turn("Deck", 90); mirror("Deck")', start, 9).state;
    right(next.model);
    const seen = (p: Project) => {
      const { min, max } = boundsOf(sticks(p.model, 'decking').flatMap((b) => itemPoints(b, finder(p.model))))!;
      return [min.x, min.y, max.x, max.y].map((v) => Math.round(v / 2));
    };
    const again = run('remake("Deck", { joistSpacing: 350 })', next, 20).state;
    right(again.model);
    expect(seen(again)).toEqual(seen(next));
  });
});

describe('its sizes', () => {
  it('are the cheapest that hold where it stands; what somebody says stays', () => {
    const made = run(`${SITE}${RAISED}terrace({ around: "20′", sides: ["front"], joist: "50x150", name: "Deck" })`);
    const { design } = made.value as unknown as { design: { holds: boolean; cost: number } };
    expect(design.holds).toBe(true);
    const own = () => made.state.model.groups.find((g) => g.name === 'Deck')!.made!.with;
    expect(own()).toMatchObject({ joist: 'ru-50x150' });
    expect(own().auto).not.toContain('joist');
    expect(own().auto).toContain('beam');
    const strong = run('remake("Deck", { safety: 2 })', made.state, 9).value as unknown as { design: { holds: boolean; cost: number } };
    expect(strong.design.holds).toBe(true);
    expect(strong.design.cost).toBeGreaterThan(design.cost);
  }, 30_000);

  it.each(['ru', 'eu', 'uk', 'us', 'ca', 'au'] as const)(
    '%s: a deck of what is sold there holds, all of it',
    (id: BuiltInId) => {
      const code = id === 'uk' || id === 'au' ? 'eu' : id;
      const wind = code === 'us' ? 51 : 0.4;
      const on = { ...EMPTY, model: emptyModel(id) } as Project;
      const { state, value } = run(
        `site({ code: "${code}", snow: 1, wind: ${wind}, soil: "sand", frost: 0.8 })\nterrace({ height: 1100 })`,
        on,
      );
      expect((value as unknown as { design: { holds: boolean } }).design.holds).toBe(true);
      right(state.model);
      const m = state.model;
      expect(judge(m, m.site!, finder(m), offered(m)).map((j) => j.v?.state)).toEqual(['go']);
      expect(sticks(m, 'rail').length).toBeGreaterThan(0);
      expect(sticks(m, 'step').length).toBeGreaterThan(0);
      const decking = finder(m)(sticks(m, 'decking')[0]!.material);
      expect(PRESETS[id].materials.map((x) => x.id)).toContain(decking!.id);
    },
    30_000,
  );

  it('are written down with the choice, so that the history gives the same deck when prices change', () => {
    const made = run(`${SITE}terrace({ height: 600 })`);
    const t = new Timeline(BUILDING);
    const again = t.do(t.begin(run(SITE).state), [made.commands.at(-1)!]).state;
    expect(again.model.items.map((i) => ({ ...i, id: '', group: '' }))).toEqual(
      made.state.model.items.map((i) => ({ ...i, id: '', group: '' })),
    );
  });
});

describe('what comes after it', () => {
  const post = 'add({ role: "post", material: "100x100", from: [1000, 1000, 0], to: [1000, 1000, 2500] })\n';
  const { model } = run(`${SITE}${post}terrace({ length: 4000, width: 3000, height: 800, at: [0, 0, 0], ${PLAIN} })`).state;
  const find = finder(model);

  it('a file keeps it, with the notches in its boards', () => {
    expect(sticks(model, 'decking').some((b) => b.notches?.length)).toBe(true);
    const back = fromFile(toFile('T', model)).model;
    expect(deckIn(back).map((i) => i.kind === 'member' && i.notches)).toEqual(deckIn(model).map((i) => i.kind === 'member' && i.notches));
  });

  it('two screws hold a board on each joist, and clips one of composite', () => {
    const rows = jointRows(jointsUnder(model, find));
    const deck = rows.filter((r) => r.kind === 'deck');
    expect(deck.length).toBeGreaterThan(0);
    for (const r of deck) expect(r.fixing).toMatchObject({ by: 'screws', count: 2 });
    for (const kind of ['guard', 'rail', 'step']) expect(rows.some((r) => r.kind === kind), kind).toBe(true); // prettier-ignore

    const wpc = run(`terrace({ length: 3000, width: 2000, height: 400, decking: "ru-deck-wpc-27x139", ${PLAIN} })`).state.model;
    const joints = jointsUnder(wpc, finder(wpc));
    const crossings = jointRows(joints).filter((r) => r.kind === 'deck').reduce((s, r) => s + r.joints.length, 0); // prettier-ignore
    expect(countFixings(joints).find((f) => f.what === 'clip')?.count).toBe(crossings);
  });

  it('is put together from the ground up: piles, frame, boards, stairs, railing', () => {
    const steps = guideOf(model, find, jointsUnder(model, find)).map((s) => s.kind as string);
    const order = ['deckFrame', 'decking', 'stairs', 'railing'].map((k) => steps.indexOf(k));
    expect(order.every((k) => k > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('its larch gets oil where people walk, and the frame under it a preservative', () => {
    const pieces = [...protectionOf(model, find).pieces.values()];
    const of = (role: Role) => pieces.filter((p) => p.role === role);
    expect(of('decking').every((p) => p.out === 'oil')).toBe(true);
    expect(of('joist').length).toBeGreaterThan(0);
    expect(of('joist').every((p) => p.base !== 'none')).toBe(true);
  });
});
