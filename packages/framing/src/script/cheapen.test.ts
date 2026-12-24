import { ScriptError, Timeline } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { finished, refitted } from '../design';
import { SpecError } from '../generate/builder';
import { jointsOf } from '../joints';
import { emptyModel, type FramingModel, type Item, type Member } from '../model/model';
import { changedByHand } from './build';
import { cheaper, wholeOf } from './cheapen';
import { BUILDING, type Project } from './index';
import { finder } from './read';

const EMPTY: Project = { name: 'Test', model: emptyModel('ru') };
const run = (source: string, on = EMPTY, step = 1) => runScript(source, on, BUILDING, { step });
const SITE = 'site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1 })\n';
/** A shed roof on two beams, as somebody draws it. */
const frame = (beam: string, snow: number, high = Number(beam.split('x')[1])) => `${SITE.replace('1.8', String(snow))}
for (const y of [0, 3000]) {
  const under = 2400 + y / 10;
  for (const x of [0, 2000, 4000, 6000]) add({ role: "post", material: "150x150", from: [x, y, 0], to: [x, y, under + ${200 - high}] });
  add({ role: "beam", material: "${beam}", from: [0, y, under + ${200 - high / 2}], to: [6000, y, under + ${200 - high / 2}] });
}
for (let x = 0; x <= 6000; x += 600) add({ role: "rafter", material: "50x200", from: [x, -300, 2670], to: [x, 3300, 3030] });
add({ role: "covering", material: "ru-c21", points: [[-100, -300, 2772], [6100, -300, 2772], [6100, 3300, 3132], [-100, 3300, 3132]] });
`;
const all = ({ model }: Project) => model.items.map((i) => i.id);
const look = (p: Project, ids: readonly string[] = all(p), safety?: number) => finished(cheaper(p.model, ids, { safety }))!;
const sticks = (items: readonly Item[], role: string) => items.filter((i): i is Member => i.kind === 'member' && i.role === role);
const made = (items: readonly Item[], role: string) => [...new Set(sticks(items, role).map((m) => m.material))];
const states = (p: Project) => (run('check()', p).value as unknown as { readonly state: string }[]).map((c) => c.state);
const top = (m: Member, height: number) => m.start.z + height / 2;

describe('the cheapest sizes for what is drawn by hand', () => {
  const drawn = run(frame('200x200', 0.5)).state;

  it('takes thinner sticks wherever they hold', () => {
    const c = look(drawn);
    expect([c.held, c.holds]).toEqual([true, true]);
    expect(c.after.cost.total).toBeLessThan(c.before.cost.total);
    expect(made(c.model.items, 'beam')).toEqual(['ru-50x100']);
    expect(c.swaps).toContainEqual({ role: 'beam', from: { material: 'ru-200x200' }, to: { material: 'ru-50x100' }, was: 2, count: 2 });
    expect(states({ ...drawn, model: c.model })).toEqual(['go']);
  });

  it('goes only for what it was asked about, with what carries that', () => {
    const beams = sticks(drawn.model.items, 'beam').map((m) => m.id);
    const c = look(drawn, beams);
    expect(made(c.model.items, 'beam')).not.toEqual(['ru-200x200']);
    // their upper face stays, and the posts come up to them
    const [was, now] = [drawn.model.items, c.model.items].map((items) => sticks(items, 'beam'));
    now!.forEach((m, i) => expect(top(m, 100)).toBeCloseTo(top(was![i]!, 200)));
    expect(sticks(c.model.items, 'post').map((m) => m.end.z)).toEqual([...Array<number>(4).fill(2500), ...Array<number>(4).fill(2800)]);
    expect(made(c.model.items, 'post')).toEqual(['ru-150x150']);
    expect(made(c.model.items, 'rafter')).toEqual(['ru-50x200']);
    expect(c.ids).toEqual(beams);
  });

  it('asks for more wood when it is to be stronger, and mends what does not hold', () => {
    const strong = look(drawn, all(drawn), 2);
    expect(strong.holds).toBe(true);
    expect(strong.after.cost.total).toBeGreaterThan(look(drawn).after.cost.total);
    const weak = run(frame('50x100', 2.5)).state;
    const c = look(weak, sticks(weak.model.items, 'beam').map((m) => m.id)); // prettier-ignore
    expect([c.held, c.holds]).toEqual([false, true]);
    expect(c.after.cost.total).toBeGreaterThan(c.before.cost.total);
  });

  it('leaves alone what nothing loads, and says so', () => {
    const p = run('add({ role: "beam", material: "200x200", from: [0, 9000, 100], to: [3000, 9000, 100], id: "loose" })', drawn, 9).state;
    const c = look(p);
    expect(c.left).toEqual({ unloaded: ['loose'], long: [], pile: [], slight: [] });
    expect(c.model.items.find((i) => i.id === 'loose')).toBe(p.model.items.find((i) => i.id === 'loose'));
    const only = look(p, ['loose']);
    expect([only.commands, only.swaps, only.model]).toEqual([[], [], p.model]);
  });

  it('is done when it is the cheapest, and cannot begin before the snow and the wind are known', () => {
    const c = look(drawn);
    const again = look({ ...drawn, model: c.model }, c.ids);
    expect([again.commands, again.after]).toEqual([[], again.before]);
    const { site: _, ...nowhere } = drawn.model;
    expect(finished(cheaper(nowhere, all(drawn)))).toBeNull();
  });

  it('keeps the height of beams that lie on containers', () => {
    const p = run(`${SITE.replace('1.8', '0.5')}
container({ size: "20", at: [0, 0, 0] }); container({ size: "20", at: [9058, 0, 0] })
for (const y of [200, 2200]) add({ role: "beam", material: "200x200", from: [5980, y, 2691], to: [9140, y, 2691] });
for (let x = 6100; x <= 9000; x += 580) add({ role: "rafter", material: "50x200", from: [x, 0, 2891], to: [x, 2400, 2891] });
add({ role: "covering", material: "ru-c21", points: [[6050, 0, 2991], [9050, 0, 2991], [9050, 2400, 2991], [6050, 2400, 2991]] });`).state;
    const c = look(p);
    expect(c.holds).toBe(true);
    expect(made(c.model.items, 'beam')).toEqual(['ru-50x200']);
    expect(sticks(c.model.items, 'beam').map((m) => m.start.z)).toEqual([2691, 2691]);
  });
});

describe('sticks of other sizes in their places', () => {
  const crossed = run(`for (const x of [0, 4000]) add({ role: "post", material: "100x100", from: [x, 0, 0], to: [x, 0, 2000] });
add({ role: "beam", material: "100x200", from: [0, 0, 2100], to: [4000, 0, 2100], id: "low" });
for (const x of [1000, 3000]) add({ role: "beam", material: "50x200", from: [x, -500, 2300], to: [x, 500, 2300], id: "over" + x });`).state
    .model;
  const swapped = (of: Readonly<Record<string, string>>) => refitted(crossed, finder(crossed), new Map(Object.entries(of)));

  it('moves what carries them, and refuses what would leave a gap', () => {
    const { items } = swapped({ over1000: 'ru-50x150', over3000: 'ru-50x150' });
    expect(sticks(items, 'beam').map((m) => m.start.z)).toEqual([2150, 2325, 2325]);
    expect(sticks(items, 'post').map((m) => m.end.z)).toEqual([2050, 2050]);
    expect(() => swapped({ over1000: 'ru-50x150' })).toThrow(SpecError);
    // the lower one keeps its upper face, whatever lies on it
    expect(sticks(swapped({ low: 'ru-50x150' }).items, 'beam').map((m) => m.start.z)).toEqual([2125, 2300, 2300]);
  });
});

describe('the cheapest sizes for what was made', () => {
  const ROOF = 'roof({ on: "new:20-standard", name: "Roof", beam: "200x200" })';
  it('makes a roof again with everything open, for any piece of it', () => {
    const p = run(SITE + ROOF).state;
    const [beam] = sticks(p.model.items, 'beam');
    const c = look(p, [beam!.id]);
    expect(wholeOf(p.model, [beam!.id]).size).toBe(p.model.items.filter((i) => i.group === beam!.group).length);
    expect(c.after.cost.total).toBeLessThan(c.before.cost.total);
    expect(made(c.model.items, 'beam')).not.toContain('ru-200x200');
    const best = run(`${SITE}${ROOF.replace(', beam: "200x200"', '')}`).value as unknown as { design: { cost: number } };
    expect(Math.round(c.after.cost.total)).toBeLessThanOrEqual(best.design.cost);
  });

  it('keeps what somebody has changed in it by hand where it is, but for the sizes', () => {
    const p = run(`${SITE}${ROOF.replace(', beam: "200x200"', '')}\nset({ group: "Roof", role: "beam" }, { material: "200x200" })`).state;
    // nobody expects the battens and the fascia to be worked out
    expect(look(p).left.unloaded).toEqual([]);
    const id = p.model.groups.find((g) => g.name === 'Roof')!.id;
    expect(changedByHand(p.model, id)).toBeGreaterThan(0);
    const c = look(p);
    expect(c.holds).toBe(true);
    expect(c.after.cost.total).toBeLessThan(c.before.cost.total);
    expect(made(c.model.items, 'beam')).not.toContain('ru-200x200');
    expect(c.left.pile.length).toBe(sticks(p.model.items, 'pile').length);
    // it is still held by all that held it
    const kinds = (m: FramingModel) => jointsOf(m, finder(m)).map((j) => j.kind).sort(); // prettier-ignore
    expect(kinds(c.model)).toEqual(kinds(p.model));
  });

  it('does a container on piles with a roof, and what is drawn beside it, in one go that a history repeats', () => {
    const p = run(
      `${frame('200x200', 0.5)}site({ cargo: 2 })
const c = container({ size: "20", at: [0, 12000, 500] }); piles({ under: c, safety: null }); roof({ on: c, name: "Roof", safety: null })`,
    ).state;
    const r = run('cheapen("all")', p, 5);
    expect(r.value).toMatchObject({ holds: true });
    expect(r.commands).toHaveLength(1);
    const [done] = r.commands;
    expect((done!.args[1] as { sizes: object[] }).sizes.length).toBeGreaterThan(1);
    const t = new Timeline(BUILDING);
    // other prices change nothing about what was found then
    const dear = run('price({ "ru-50x100": { value: 999999, per: "m3" } })', p, 5).state;
    const again = t.do(t.begin(dear), [done!]).state;
    expect(again.model.items).toEqual(r.state.model.items);
    expect(again.model.groups).toEqual(r.state.model.groups);
  });

  it('says what it cannot read', () => {
    const p = run(SITE + ROOF).state;
    expect(() => run('cheapen("all", { sizes: 1 })', p)).toThrow(ScriptError);
    expect(() => run('cheapen("all", { sizes: [{ sticks: { "50x150": "beam" } }] })', p)).toThrow(/sticks go in/);
    expect(() => run('cheapen("all", { safety: 0.5 })', p)).toThrow(/below 1/);
    expect(run('cheapen("all")', run('container({ size: "20" })').state).value).toEqual({
      holds: false,
      wants: ['site({ code, snow, wind })'],
    });
  });
});
