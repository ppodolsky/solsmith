import { describe, expect, it } from 'vitest';
import { emptyModel, piecesOf, v3, type Item, type Member } from '@buildkit/framing';
import type { Log } from '@buildkit/script';
import { joined, newHistory, readFile, readHistory, readWhole, writeProject, type Whole } from '../language';
import { tryScript } from './run';

const blank = (): Whole => joined({ name: '', model: emptyModel('eu') }, null);

/** A project that scripts are run on one after another, as the app does. */
class Site {
  readonly history = newHistory();
  log: Log<Whole> = this.history.begin(blank());
  answer: unknown = null;
  get now(): Whole {
    return this.history.at(this.log);
  }
  async run(source: string): Promise<this> {
    const trial = await tryScript(source, this.now, { step: this.log.first + this.log.at });
    if (trial.error) throw trial.error;
    ({ log: this.log } = this.history.do(this.log, trial.commands));
    this.answer = trial.answer;
    return this;
  }
  get recipe() {
    return this.now.model.recipes![0]!;
  }
  pieces(k = 0): readonly Item[] {
    return piecesOf(this.now.model, this.now.model.recipes![k]!);
  }
}
const site = async (...scripts: string[]) => {
  const s = new Site();
  for (const x of scripts) await s.run(x);
  return s;
};
const says = async (...scripts: string[]) => site(...scripts).then(() => '', (e: unknown) => (e as Error).message); // prettier-ignore
const beams = (items: readonly Item[]) => items.filter((i): i is Member => i.kind === 'member' && i.role === 'beam');
const lowest = (items: readonly Item[], k: 'x' | 'y') =>
  Math.min(...items.flatMap((i) => (i.kind === 'member' ? [i.start[k], i.end[k]] : [])));
const longest = (items: readonly Item[]) => Math.max(...beams(items).map((b) => v3.dist(b.start, b.end)));

const FENCE = `
const n = ask("Posts", 3, { whole: true, min: 2, max: 20 });
const step = ask("Step", 2000, { unit: "mm" });
const [x, y, z] = freeSpot();
for (let i = 0; i < n; i++) add({ role: "post", material: usual().post, from: [x + i * step, y, z], to: [x + i * step, y, z + 1200] });
add({ role: "beam", material: usual().stud, from: [x, y, z + 1300], to: [x + (n - 1) * step, y, z + 1300] });`;
const fence = (answers: object, name = 'Fence') => `make("${name}", ${JSON.stringify(answers)}, { script: ${JSON.stringify(FENCE)} })`;

describe('what a generator made', () => {
  it('is made again with other answers, where it stands, under the same names', async () => {
    const s = await site('make("Workbench", { Length: 1600 })', 'container({ size: "20" })');
    const before = s.pieces();
    await s.run('remake("Workbench", { Length: 2400 })');
    expect(longest(s.pieces())).toBe(2400);
    expect(s.pieces().map((i) => i.id)).toEqual(before.map((i) => i.id));
    expect(lowest(s.pieces(), 'x')).toBe(lowest(before, 'x'));
    expect(s.recipe.answers).toMatchObject({ Length: 2400, Width: 600 });
    expect(s.now.model.recipes).toHaveLength(1);
  });
  it('keeps the place it was moved, turned or mirrored to', async () => {
    const s = await site(fence({}), 'move("Fence", [0, 5000, 0])'.replace('"Fence"', 'find("all")'), 'turn("all")');
    const [a] = beams(s.pieces());
    await s.run('remake("Fence", { Posts: 4 })');
    const [b] = beams(s.pieces());
    expect(v3.dist(a!.start, b!.start)).toBeLessThan(0.01);
    expect(b!.end.y - b!.start.y).toBeCloseTo(6000);
    expect(s.pieces()).toHaveLength(5);
  });
  it('keeps what was changed by hand in it, until somebody drops that', async () => {
    const s = await site(fence({ Posts: 4 }), 'set("post", { material: "100x100" })', 'remove(find("post")[1].id)');
    await s.run('remake("Fence", { Step: 2500 })');
    const posts = (items: readonly Item[]) => items.filter((i): i is Member => i.kind === 'member' && i.role === 'post');
    expect(posts(s.pieces())).toHaveLength(3);
    expect(posts(s.pieces()).every((p) => p.material.endsWith('100x100'))).toBe(true);
    await s.run('remake("Fence", { Step: 3000 }, { edits: "drop" })');
    expect(posts(s.pieces())).toHaveLength(4);
  });
  it('is asked for by a name; what it asks is said when an answer fits no question', async () => {
    expect(await says('make("Nothing")')).toContain('presets()');
    expect(await says('make("Workbench", { Lenght: 2000 })')).toContain('it asks "Length"');
    expect(await says(fence({}), 'remake("Fence", { Colour: 1 })')).toContain('it asks "Posts"');
    expect(await says(fence({ Posts: 1 }))).toContain('is at least 2');
    expect(await says(fence({}), 'remake("Fence", { Posts: 1 })')).toContain('is at least 2');
    // of the drawing or of a project: not one thing on its own
    expect((await site('make("Car")')).now.model.recipes).toBeUndefined();
    expect((await site(`make("Site", {}, { script: 'site({ code: "eu", snow: 1 }); container({})' })`)).now.model.recipes).toBeUndefined();
  });
  it('is part of what another one makes, when that uses it', async () => {
    const two = 'const n = ask("Fences", 2, { whole: true }); for (let i = 0; i < n; i++) make("Workbench", { Length: 1000 });';
    const s = await site(`make("Two", {}, { script: ${JSON.stringify(two)} })`);
    const each = s.pieces().length / 2;
    expect(s.now.model.recipes).toHaveLength(1);
    await s.run('remake("Two", { Fences: 3 })');
    expect(s.pieces()).toHaveLength(each * 3);
    expect(await says(`make("Loop", {}, { script: 'make("Loop", {}, { script: "make(1)" })' })`)).not.toBe('');
  });
  it('is copied with its script, and the two are changed apart', async () => {
    const s = await site(fence({}), 'copy(find("all"), [0, 3000, 0])', 'set(find("post")[3].id, { material: "100x100" })');
    const [first, copy] = s.now.model.recipes!;
    await s.run(`remake("${copy!.id}", { Posts: 5 })`);
    expect(piecesOf(s.now.model, first!)).toHaveLength(4);
    expect(s.pieces(1)).toHaveLength(6);
    expect(lowest(s.pieces(1), 'y')).toBe(3000);
  });
  it('is gone when all of it is', async () => {
    const s = await site(fence({}), 'remove("all")');
    expect(s.now.model.recipes).toBeUndefined();
  });
});

describe('houses, roofs and piles in what a generator made', () => {
  const SHELTER = 'make("Container on piles, with a roof")';
  it('are made again with it, with the choices somebody made since', async () => {
    const s = await site('site({ code: "eu", snow: 1, wind: 24, soil: "sand" })', SHELTER);
    const roof = () => s.now.model.groups.find((g) => g.made?.by === 'roof')!.made!.with;
    const box = () => s.now.model.items.find((i) => i.kind === 'box')!;
    expect(box().size.x).toBeCloseTo(6058, -1);
    await s.run('remake("Roof on 20′", { pitch: 40 })');
    await s.run('move("container", [1000, 0, 0])');
    const { x } = box().origin;
    await s.run('remake("Container on piles, with a roof", { Container: "40" })');
    expect(box().size.x).toBeCloseTo(12192, -1);
    expect(box().origin.x).toBeCloseTo(x);
    expect(roof().pitch).toBe(40);
    const piles = s.now.model.items.filter((i): i is Member => i.kind === 'member' && i.role === 'pile');
    expect(Math.max(...piles.map((p) => p.start.x))).toBeGreaterThan(x + 11000);
    expect(s.now.model.groups.filter((g) => g.made)).toHaveLength(2);
    // the drawing has the same
    expect(s.now.design.doc.elements.length).toBe(piles.length);
  }, 60_000);
  it('that were put on it later follow it', async () => {
    const box = 'const size = ask("Size", "20", { of: ["20", "40"] }); container({ size });';
    const s = await site(`make("Box", {}, { script: ${JSON.stringify(box)} })`, 'roof({ safety: null })');
    await s.run('remake("Box", { Size: "40" })');
    const roof = s.now.model.items.filter((i): i is Member => i.kind === 'member');
    expect(Math.max(...roof.map((m) => Math.max(m.start.x, m.end.x)))).toBeGreaterThan(12000);
  });
  it('and rows of containers on piles are', async () => {
    const s = await site('make("Container", { "How many in a row": 1 })');
    await s.run('remake("Container", { "How many in a row": 2 })');
    expect(s.now.model.items.filter((i) => i.kind === 'box')).toHaveLength(2);
    // as if there had been two from the start
    const two = await site('make("Container", { "How many in a row": 2 })');
    const drawn = ({ design: { doc, backgrounds } }: Whole) =>
      [doc.points, doc.lines, doc.elements, doc.constraints, backgrounds].map((l) => l.length);
    expect(drawn(s.now)).toEqual(drawn(two.now));
    expect(new Set(s.now.design.doc.elements.map((e) => e.id)).size).toBe(s.now.design.doc.elements.length);
  });
});

describe('what a generator made is kept', () => {
  const steps = () =>
    site('make("Workbench")', 'turn("all")', 'set("post", { material: "100x100" })', 'remake("Workbench", { Height: 1000 })');
  it('in a history that does the same again without the script', async () => {
    const { log, now } = await steps();
    const kept = JSON.parse(JSON.stringify({ log, now })) as { log: unknown; now: Whole };
    const fresh = newHistory();
    const again = readHistory(fresh, kept.log, readWhole(kept.now), 11);
    expect(again.steps).toHaveLength(4);
    for (let k = 0; k <= 4; k++) {
      const s = newHistory();
      expect(fresh.at(again, k)).toEqual(k ? s.at({ ...log, steps: log.steps.slice(0, k), at: k }) : blank());
    }
  });
  it('in a file', async () => {
    const { now } = await steps();
    const back = readFile(writeProject(now), emptyModel('eu'));
    expect(back.model.recipes).toEqual(now.model.recipes);
  });
});
