import { ScriptError, Timeline, type Json } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { emptyModel } from '../model/model';
import { finished } from '../design';
import { offered } from '../model/swap';
import { judge } from '../strength';
import { act, BUILDING, type Project } from './index';
import { isMended, mended, settled } from './mend';
import { finder } from './read';

const EMPTY: Project = { name: 'Test', model: emptyModel('ru') };
const run = (source: string, on = EMPTY, step = 1) => runScript(source, on, BUILDING, { step });
const SITE = 'site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1 })\n';
const BOX = 'container({ size: "20" })\n';
const withOf = (p: Project) => p.model.groups[0]!.made!.with;
interface Told {
  readonly design: { readonly holds: boolean; readonly cost: number; readonly about?: boolean };
}

describe('sizes worked out for a margin of safety', () => {
  const made = run(`${SITE}${BOX}roof({ name: "Roof", beam: "150x150" })`);

  it('works out what is not said, and says what it comes to', () => {
    const { design } = made.value as unknown as Told;
    expect(design).toMatchObject({ holds: true, about: true });
    expect(design.cost).toBeGreaterThan(0);
    expect(withOf(made.state)).toMatchObject({ beam: 'ru-150x150' });
    expect(withOf(made.state).auto).not.toContain('beam');
    expect(withOf(made.state).auto).toContain('rafter');
    expect((run('check()', made.state).value as { state: string }[]).map((c) => c.state)).toEqual(['go']);
  });

  it('goes into the history with what came out, so that it stays when prices change', () => {
    const last = made.commands.at(-1)!;
    const [said] = last.args as [Record<string, Json>];
    expect(said).toMatchObject({ beam: '150x150', rafter: withOf(made.state).rafter, auto: withOf(made.state).auto });
    const dear = run(`${SITE}${BOX}price({ "ru-40x150@6000": { value: 99999, per: "pcs" } })`).state;
    const t = new Timeline(BUILDING);
    const again = t.do(t.begin(dear), [last]).state;
    expect(withOf(again)).toEqual(withOf(made.state));
    // and the ridge, which is cut from the same sticks as the rafters
    expect(withOf(again).ridge).toBe(withOf(made.state).rafter);
  });

  it('is worked out again with every change, but for what was said since', () => {
    const steep = run('remake("Roof", { pitch: 25, rafter: "50x200" })', made.state, 9);
    expect(withOf(steep.state)).toMatchObject({ pitch: 25, rafter: 'ru-50x200', beam: 'ru-150x150' });
    expect(withOf(steep.state).auto).not.toContain('rafter');
    const free = run('remake("Roof", { beam: "auto" })', steep.state, 10);
    expect(withOf(free.state).auto).toContain('beam');
    expect(withOf(free.state).auto).not.toContain('rafter');
    const still = run('remake("Roof", { safety: null, pitch: 5 })', made.state, 9);
    expect(withOf(still.state)).not.toHaveProperty('auto');
    expect(withOf(still.state).rafter).toBe(withOf(made.state).rafter);
  });

  it('keeps usual sizes until the loads are said, and takes them up then', () => {
    const early = run(`${BOX}roof({ name: "Roof" })`);
    expect((early.value as unknown as { design: Json }).design).toEqual({ holds: false, wants: ['site({ code, snow, wind })'] });
    const plain = run(`${BOX}roof({ name: "Roof", safety: null })`);
    expect(withOf(plain.state)).not.toHaveProperty('auto');
    expect(plain.value).not.toHaveProperty('design');
    expect(early.state.model.items).toEqual(plain.state.model.items);
    const later = run(`${SITE}remake("Roof", {})`, early.state, 2);
    expect(withOf(later.state).rafterSpacing).not.toBe(withOf(plain.state).rafterSpacing);
  });

  it('compares a few ways, each of which can be had', () => {
    const list = run('designs("Roof")', made.state).value as unknown as { cost: number; best: string[]; choice: Json }[];
    expect(list.flatMap((d) => d.best).sort()).toEqual(['cheapest', 'fewest', 'lightest']);
    const other = list.at(-1)!;
    const taken = run(`remake("Roof", { ...${JSON.stringify(other.choice)} })`, made.state, 9).state;
    expect(withOf(taken)).toMatchObject(other.choice as object);
  });

  it('says what cannot be worked out', () => {
    const wrong = (source: string) => {
      try {
        run(source, made.state);
      } catch (e) {
        return e instanceof ScriptError ? e.message : 'another error';
      }
      return 'nothing wrong';
    };
    expect(wrong('remake("Roof", { safety: "yes" })')).toBe('safety is a number from 1 to 3, or null for the usual sizes');
    expect(wrong('roof({ safety: 0.9 })')).toBe('safety cannot be below 1: that is what the code asks');
    expect(wrong('site({ safety: 0.5 })')).toMatch(/below 1/);
    expect(wrong('roof({ safety: 4 })')).toBe('safety goes up to 3');
    expect(wrong('roof({ cheapest: true })')).toMatch(/there is no "cheapest" here/);
    expect(wrong('remake("Roof", { pitch: "auto" })')).toMatch(/what can be worked out/);
    expect(act('roof', { safety: 1.5 }).args).toEqual([{ safety: 1.5 }]);
  });

  it('works out piles for what a container weighs, and asks for that', () => {
    const under = `container({ size: "20", at: [0, 0, 300] })\n`;
    const piles = 'piles({ name: "Piles", under: "20′" })';
    const early = run(`${SITE}${under}${piles}`).value as unknown as { design: { wants: string[] } };
    expect(early.design.wants[0]).toMatch(/cargo/);
    const { state, value } = run(`${SITE}site({ cargo: 6 })\n${under}${piles}`);
    expect((value as unknown as Told).design.holds).toBe(true);
    const ofPiles = state.model.groups.find((g) => g.name === 'Piles')!.made!.with;
    expect(ofPiles).toMatchObject({ columns: 2, rows: 2, auto: ['material', 'length', 'columns'] });
    const kept = run('remake("Piles", { columns: 3 })', state, 9).state;
    expect(kept.model.groups.find((g) => g.name === 'Piles')!.made!.with).toMatchObject({ columns: 3, auto: ['material', 'length'] });
  });

  it('works out the frame of a house under its roof, and leaves alone what no verdict looks at', () => {
    const { state, value } = run(`${SITE}house({ name: "House" })`);
    expect((value as unknown as Told).design.holds).toBe(true);
    const plain = withOf(run(`${SITE}house({ name: "House", safety: null })`).state);
    const { auto, stud, studSpacing, plate, header, ...rest } = withOf(state);
    expect(auto).toEqual(['stud', 'studSpacing', 'header', 'nailing']);
    expect(plate).toBe(stud);
    expect(plain).toMatchObject(rest);
    // boards and wool are made for one distance between studs
    expect(studSpacing).toBe(plain.studSpacing);
    const both = run(`roof({ on: "House", name: "Roof" })\ncheck()`, state, 9);
    expect((both.value as { state?: string }[]).flatMap((c) => c.state ?? [])).toEqual(['go']);
    expect(header).toEqual(expect.any(String));
  });

  it('has nothing to say about walls of blocks', () => {
    const { value } = run(`${SITE}house({ warm: true, wall: "masonry" })`);
    expect((value as unknown as { design: { wants: string[] } }).design.wants).toHaveLength(1);
  });

  it('mends a roof that is weak because of what was changed by hand by leaving that behind, and keeps what does no harm', () => {
    const mendedAfter = (edit: string) => {
      const p = run(`${SITE}container({ size: "20" }); roof({ name: "Roof" }); const r = find("rafter").sort((a, b) => a.from[0] - b.from[0]); ${edit}`).state; // prettier-ignore
      return finished(mended(p, [p.model.groups[0]!.id])).commands[0]!.args[1] as { edits?: string };
    };
    expect(mendedAfter('remove(r[3].id)').edits).toBe('drop');
    expect(mendedAfter('set(r[3].id, { material: "50x250" })').edits).toBeUndefined();
  });

  it('mends a roof that does not hold and the piles under it, as remake does, in small steps', () => {
    const weak = run(`${SITE}site({ cargo: 4, snow: 0.5 })
container({ size: "20", at: [0, 0, 300] })
piles({ name: "Piles", under: "20′", material: "ru-pile-screw-76x3.5", safety: null })
roof({ name: "Roof", safety: null, rafter: "40x100", rafterSpacing: 900, pitch: 5 })`).state;
    const states = (p: Project) => (run('check()', p).value as { state?: string }[]).flatMap((c) => c.state ?? []);
    expect(states(weak)).toEqual(['no']);
    const mending = finished(
      mended(
        weak,
        weak.model.groups.map((g) => g.id),
      ),
    );
    expect(isMended(mending)).toBe(true);
    // the piles last: they carry the roof
    expect(mending.made.map((m) => m.id.split('-')[0])).toEqual(['roof', 'piles']);
    const t = new Timeline(BUILDING);
    const { state } = t.do(t.begin(weak), mending.commands);
    expect(states(state)).toEqual(['go']);
    expect(state.model.items).toEqual(run('remake("Roof", { safety: 1 }); remake("Piles", { safety: 1 })', weak, 9).state.model.items);
  });

  it('makes a roof stronger that a terrace leans on too much', () => {
    const p = run(`site({ code: "ru", place: "Москва", snow: 1.5, wind: 0.23, soil: "firm", cargo: 5 })
container({ size: "20" })
roof({ name: "Roof", shape: "canopy", rafter: "40x150", rafterSpacing: 900, beam: "100x150", post: "100x100", postSpacing: 2000, batten: "50x50" })`).state; // prettier-ignore
    const terrace = run(`terrace({ around: "20′", sides: ["back"], width: 2400, joist: "40x100", joistSpacing: 400, beam: "40x100", plies: 1, beams: 2, bay: 1200, trimmers: 1,
  piles: { material: "ru-pile-screw-76x3.5", length: 2500, cap: 250 } })`, p, 2); // prettier-ignore
    const states = (q: Project) => new Set((run('check()', q, 9).value as { state?: string }[]).flatMap((c) => c.state ?? []));
    expect(states(p)).toEqual(new Set(['go']));
    expect(states(terrace.state)).toEqual(new Set(['no']));
    const out = finished(settled(p, terrace.commands));
    expect(out.isSound).toBe(true);
    expect(out.made.map(({ id }) => id)).toEqual([p.model.groups.find((g) => g.name === 'Roof')!.id]);
    const t = new Timeline(BUILDING);
    expect(states(t.do(t.begin(p), out.commands).state)).toEqual(new Set(['go']));
  });

  // many whole roofs are worked out in each
  describe('of more than the code asks', { timeout: 60_000 }, () => {
    interface Safe {
      readonly design: { readonly holds: boolean; readonly cost: number; readonly safety: number };
    }
    const roof = (safety: string, site = '') => run(`${SITE}${site}${BOX}roof({ name: "Roof", ${safety} })`);
    /** The largest share of what the code allows that any part of the roof uses. */
    const useOf = ({ model }: Project) => {
      const own = new Set(model.items.flatMap((i) => (i.group ? [i.id] : [])));
      // held to the code alone, whatever was asked for
      const bare = { ...model, groups: [], site: { ...model.site!, margin: 0 } };
      const parts = judge(bare, bare.site, finder(model), offered(model)).flatMap((j) => j.v?.parts ?? []);
      // how deep the code and frost want a pile, and how far from the next one, are measures and not strengths
      const checks = parts
        .filter((x) => own.has(x.id))
        .flatMap((x) => x.checks.filter((c) => !['frost', 'depth', 'apart'].includes(c.kind)));
      return Math.max(...checks.map((c) => c.use));
    };
    const safe = (x: { readonly value: Json }) => (x.value as unknown as Safe).design;

    it('uses no more than its share of what the code allows, and costs no less', () => {
      let before = 0;
      for (const s of [1, 1.25, 1.5, 2]) {
        const made = roof(`safety: ${s}`);
        expect(safe(made)).toMatchObject({ holds: true, safety: s });
        expect(useOf(made.state), `at ${s}`).toBeLessThanOrEqual(1 / s + 1e-9);
        // the search is exact within a few percent
        expect(safe(made).cost, `at ${s}`).toBeGreaterThan(before * 0.97);
        before = safe(made).cost;
      }
    });

    it('is the higher one of the project and its own, not both', () => {
      const [own, project] = [roof('safety: 1.5'), roof('', 'site({ safety: 1.5 })\n')];
      expect(project.state.model.site!.margin).toBe(0.5);
      const items = (x: { readonly state: Project }) => x.state.model.items;
      expect(items(project)).toEqual(items(own));
      expect(items(roof('safety: 1.25', 'site({ safety: 1.5 })\n'))).toEqual(items(own));
      expect(items(roof('safety: 1.5', 'site({ safety: 1.25 })\n'))).toEqual(items(own));
      expect(withOf(project.state)).not.toHaveProperty('safety');
      // the word of earlier versions
      expect(run('site({ margin: 0.5 })', roof('').state).state.model.site).toEqual(project.state.model.site);
    });

    it('of the project goes for everything when that is said', () => {
      const own = roof('safety: 1.5');
      const all = run('site({ safety: 1.25, forAll: true })', own.state, 9).state;
      expect(all.model.site!.margin).toBe(0.25);
      expect(withOf(all)).not.toHaveProperty('safety');
      // nothing is made again by that
      expect(all.model.items).toEqual(own.state.model.items);
      expect(withOf(run('site({ safety: 1.25 })', own.state, 9).state)).toHaveProperty('safety', 1.5);
    });

    it('is asked for again, and kept with every other change', () => {
      const made = roof('');
      const strong = run('remake("Roof", { safety: 1.5 })', made.state, 9);
      expect(strong.state.model.items).toEqual(roof('safety: 1.5').state.model.items);
      const steep = run('remake("Roof", { pitch: 25 })', strong.state, 10);
      expect(safe(steep).safety).toBe(1.5);
      expect(useOf(steep.state)).toBeLessThanOrEqual(1 / 1.5 + 1e-9);
      const plain = run('remake("Roof", { safety: null })', steep.state, 11).state;
      expect(withOf(plain)).not.toHaveProperty('safety');
      expect(plain.model.items).toEqual(steep.state.model.items);
    });

    it('is what it is judged by, and what is below it is not', () => {
      const states = (p: Project) => (run('check()', p).value as { state?: string }[]).flatMap((c) => c.state ?? []);
      const made = roof('').state;
      expect(states(made)).toEqual(['go']);
      const group = made.model.groups[0]!;
      const asked = { ...group, made: { ...group.made!, with: { ...group.made!.with, safety: 2 } } };
      expect(states({ ...made, model: { ...made.model, groups: [asked] } })).toEqual(['no']);
      // a house that just holds is no obstacle to a stronger roof
      const house = run(`${SITE}house({ name: "House" })\nroof({ on: "House", name: "Roof" })`).state;
      const strong = run('remake("Roof", { safety: 2 })', house, 9);
      expect(states(strong.state)).toEqual(['go']);
    });
  });

  it('works out the same thing in many places once', () => {
    const rows = `for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) roof({ on: container({ size: "20", at: [i * 20000, 0, 0] }) });`;
    const { state } = run(`${SITE}site({ snow: 2.1 })\n${rows}`);
    const [first, ...more] = state.model.groups.map((g) => ({ ...g.made!.with, on: '' }));
    expect(more).toHaveLength(11);
    for (const x of more) expect(x).toEqual(first);
    expect((run('check()', state).value as { state?: string }[]).flatMap((c) => c.state ?? [])).toEqual(Array(12).fill('go'));
  }, 8_000);

  it('tells what all of it comes to, and who says so', () => {
    interface Bill {
      total: number;
      about?: boolean;
      lines: { price: string; total?: number; usual?: string }[];
    }
    const bill = run('cost()', made.state).value as unknown as Bill;
    expect(bill.about).toBe(true);
    expect(bill.lines.reduce((s, l) => s + (l.total ?? 0), 0)).toBeCloseTo(bill.total, -1);
    expect(bill.lines.find((l) => l.price === 'work')).toMatchObject({ usual: expect.any(String) });
    const cheap = run('price({ "work": { value: 0, per: "pcs" } }); cost()', made.state, 9).value as unknown as Bill;
    expect(cheap.lines.find((l) => l.price === 'work')).toMatchObject({ total: 0 });
    expect(cheap.lines.find((l) => l.price === 'work')).not.toHaveProperty('usual');
    expect(cheap.total).toBeLessThan(bill.total);
  });
});
