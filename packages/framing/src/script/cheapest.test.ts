import { ScriptError, Timeline, type Json } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { describe, expect, it } from 'vitest';
import { emptyModel } from '../model/model';
import { act, BUILDING, type Project } from './index';

const EMPTY: Project = { name: 'Test', model: emptyModel('ru') };
const run = (source: string, on = EMPTY, step = 1) => runScript(source, on, BUILDING, { step });
const SITE = 'site({ code: "ru", snow: 1.8, wind: 0.23, soil: "sand", frost: 1 })\n';
const BOX = 'container({ size: "20" })\n';
const withOf = (p: Project) => p.model.groups[0]!.made!.with;
type Told = { readonly design: { readonly holds: boolean; readonly cost: number; readonly about?: boolean } };

describe('cheapest: true', () => {
  const made = run(`${SITE}${BOX}roof({ name: "Roof", cheapest: true, beam: "150x150" })`);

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
    expect(said).not.toHaveProperty('cheapest');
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
    const still = run('remake("Roof", { cheapest: false, pitch: 5 })', made.state, 9);
    expect(withOf(still.state)).not.toHaveProperty('auto');
    expect(withOf(still.state).rafter).toBe(withOf(made.state).rafter);
  });

  it('keeps usual sizes until the loads are said, and takes them up then', () => {
    const early = run(`${BOX}roof({ name: "Roof", cheapest: true })`);
    const plain = run(`${BOX}roof({ name: "Roof" })`);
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
    expect(wrong('remake("Roof", { cheapest: "yes" })')).toBe('cheapest is true or false');
    expect(wrong('remake("Roof", { pitch: "auto" })')).toMatch(/what can be worked out/);
    expect(act('roof', { cheapest: true }).args).toEqual([{ cheapest: true }]);
  });

  it('works out piles for what a container weighs, and asks for that', () => {
    const under = `container({ size: "20", at: [0, 0, 300] })\n`;
    const piles = 'piles({ name: "Piles", under: "20′", cheapest: true })';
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
    const { state, value } = run(`${SITE}house({ name: "House", cheapest: true })`);
    expect((value as unknown as Told).design.holds).toBe(true);
    const plain = withOf(run(`${SITE}house({ name: "House" })`).state);
    const { auto, stud, studSpacing, plate, header, ...rest } = withOf(state);
    expect(auto).toEqual(['stud', 'studSpacing', 'header']);
    expect(plate).toBe(stud);
    expect(plain).toMatchObject(rest);
    // boards and wool are made for one distance between studs
    expect(studSpacing).toBe(plain.studSpacing);
    const both = run(`roof({ on: "House", name: "Roof", cheapest: true })\ncheck()`, state, 9);
    expect((both.value as { state?: string }[]).flatMap((c) => c.state ?? [])).toEqual(['go']);
    expect(header).toEqual(expect.any(String));
  });

  it('has nothing to say about walls of blocks', () => {
    const { value } = run(`${SITE}house({ warm: true, wall: "masonry", cheapest: true })`);
    expect((value as unknown as { design: { wants: string[] } }).design.wants).toHaveLength(1);
  });
});
