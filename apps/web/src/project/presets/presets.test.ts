import { describe, expect, it } from 'vitest';
import { emptyModel, readPresetFile, takeObjects, writeObjects, writePreset, type BuiltInId, type Kit } from '@buildkit/framing';
import { type ScriptError, Timeline, writeScript, type Json } from '@buildkit/script';
import { runScript } from '@buildkit/script/run';
import { isPile, pilesOf } from '@buildkit/pile-field';
import { newProject } from '@/tools/drawing/model/project';
import { act, joined, LANGUAGE, newHistory, readWhole, type Whole } from '../language';
import { BUILT_IN } from './built-in';
import { drawingIn, kitOf, takeDrawing } from './drawing';
import { clearing, tryScript } from './run';

const SIZES = ['ru', 'eu', 'us', 'ca', 'uk', 'au'] as const satisfies readonly BuiltInId[];
const blank = (sizes: BuiltInId = 'ru') => joined({ name: '', model: emptyModel(sizes) }, null);
/** A 20′ container on six piles, as drawn. */
const DRAWN = joined({ name: '', model: emptyModel('ru') }, newProject());
const run = (source: string, on: Whole = blank(), step = 1) => runScript(source, on, LANGUAGE, { step }).state;
const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;
const says = (source: string) => {
  try {
    run(source);
  } catch (e) {
    return (e as ScriptError).message;
  }
  return '';
};
const heads = (p: Whole) => pilesOf(p.design.doc).map((q) => [Math.round(q.x) + 0, Math.round(q.y) + 0]);
const standing = (p: Whole) => p.model.items.filter((i) => i.kind === 'member' && i.role === 'pile');
/** Puts a kit in as it comes back from a file. */
const putIn = (kit: Kit, on: Whole, at?: readonly number[]) => {
  const t = newHistory();
  const file = plain(writePreset({ name: 'x', makes: { kind: 'objects', objects: kit } }));
  const { makes } = readPresetFile(file, 'x');
  if (makes.kind !== 'objects') throw new Error('objects expected');
  const objects = writeObjects(makes.objects);
  const { log, state } = t.do(t.begin(on), [act('put', objects, ...(at ? [at] : []))]);
  // done again from what is stored, it is the same
  const again = new Timeline<Whole>(LANGUAGE);
  const restored = again.restore(plain(log), plain(state) as unknown as Whole, readWhole);
  expect(restored.steps).toHaveLength(1);
  expect(plain(again.at(restored))).toEqual(plain(state));
  return state;
};

describe('presets that come with the app', () => {
  for (const sizes of SIZES)
    for (const { id, makes } of BUILT_IN)
      it(`${id}, ${sizes}`, async () => {
        if (makes.kind === 'objects') {
          expect(putIn(makes.objects, blank(sizes)).design.backgrounds).toHaveLength(1);
          return;
        }
        const before = blank(sizes);
        const { error, made, commands } = await tryScript(makes.source, before, { step: 1 });
        expect(error).toBeUndefined();
        expect(made.pieces + made.piles).toBeGreaterThan(1);
        // the commands alone do it again
        const after = run(writeScript(commands), before);
        expect(after.model.items).toHaveLength(made.pieces + made.piles + made.containers);
        if (id === 'roof' || id === 'house' || id === 'shelter') {
          const source = 'site({ snow: 1, wind: 1 }); check().flatMap((c) => c.parts.map((x) => x.use))';
          const { value } = runScript(source, after, LANGUAGE, { step: 2 });
          expect(value).not.toEqual([]);
          expect((value as number[]).some((use) => use > 0)).toBe(true);
        }
      });

  it('ask for the roof of the container that is selected, and for as many containers as there are', async () => {
    const source = (id: string) => {
      const { makes } = BUILT_IN.find((b) => b.id === id)!;
      return makes.kind === 'script' ? makes.source : '';
    };
    const box = DRAWN.model.items.find((i) => i.kind === 'box')!;
    const roof = await tryScript(source('roof'), DRAWN, { step: 1, selected: () => [box.id] });
    expect(roof.questions[0]).toMatchObject({ kind: 'thing', value: box.id });
    expect(roof.made.containers).toBe(0);
    const row = await tryScript(source('container'), blank(), { step: 1, answers: { 'How many in a row': 2, 'Container 2': '40' } });
    expect(row.questions.map((q) => q.label)).toContain('Container 2');
    expect(row.made).toMatchObject({ containers: 2, piles: 12 });
    const bare = await tryScript(source('container'), blank(), { step: 1, answers: { 'On piles': false } });
    expect(bare.made).toEqual({ containers: 1, piles: 0, pieces: 0, shapes: 0 });
    expect(bare.questions).toHaveLength(3);
    // its outline only
    expect(run(writeScript(bare.commands)).design.doc.points).toEqual([]);
  });
});

describe('a script that is tried', () => {
  it('says where it is wrong, and what is asked so far', async () => {
    const t = await tryScript('const n = ask("Posts", 4);\nadd({ role: "post" });', blank(), { step: 1 });
    expect(t).toMatchObject({ commands: [], error: { line: 2 }, questions: [{ label: 'Posts' }] });
  });
  it('can begin with an empty drawing, in one step', async () => {
    const t = await tryScript('pileGrid({ columns: 2, rows: 1, stepX: 1000, stepY: 1000, at: freeSpot() })', DRAWN, {
      step: 1,
      before: [clearing(DRAWN)],
    });
    expect(t.commands.map((c) => c.do)).toEqual(['setDrawing', 'pileGrid']);
    expect(t.made).toEqual({ containers: 0, piles: 2, pieces: 0, shapes: 0 });
    expect(heads(run(writeScript(t.commands), DRAWN))).toEqual([
      [0, 0],
      [1000, 0],
    ]);
  });
});

describe('what is drawn by a generator', () => {
  it('stands in 3D, right of everything', () => {
    const p = run(
      'pileGrid({ columns: 3, rows: 2, stepX: 2000, stepY: 1500, at: freeSpot() })',
      run('house({ length: 6000, width: 4000 })'),
    );
    expect(heads(p)[0]![0]).toBe(8000);
    expect(standing(p)).toHaveLength(6);
    const two = run('containerRow({ sizes: ["20", "40"] })', DRAWN);
    expect(two.model.items.filter((i) => i.kind === 'box')).toHaveLength(3);
    expect(new Set(pilesOf(two.design.doc).map((q) => q.label)).size).toBe(pilesOf(two.design.doc).length);
  });
  it('keeps its relations: one step moves a row', () => {
    const p = run(
      'pileGrid({ columns: 2, rows: 2, stepX: 2000, stepY: 1500 }); setRelation(drawing().constraints.find((c) => c.kind === "dx").id, { d: 3000 })',
    );
    expect(heads(p).map(([x]) => x)).toEqual([0, 3000, 0, 3000]);
  });
  it('has its limits', () => {
    expect(says('pileGrid({ columns: 20, rows: 20, stepX: 1000, stepY: 1000 })')).toContain('100 piles');
    expect(says('pileGrid({ columns: 2, rows: 2, stepX: 10, stepY: 1000 })')).toContain('stepX is from 100');
    expect(says('containerRow({ sizes: [] })')).toContain('list of 1 to');
    expect(says('containerRow({ sizes: ["30"] })')).toContain('"40"');
    expect(says('containerRow({ sizes: ["20"], head: 5 })')).toContain('head is from 50');
  });
});

describe('a drawing that is kept', () => {
  const whole = () => takeDrawing(DRAWN.design)!;

  it('comes back with its relations and its container, twice', () => {
    const once = putIn(kitOf(whole()), DRAWN);
    const twice = putIn(kitOf(whole()), once);
    expect(twice.design.backgrounds).toHaveLength(3);
    expect(twice.design.doc.constraints).toHaveLength(3 * DRAWN.design.doc.constraints.length);
    expect(standing(twice)).toHaveLength(18);
    expect(new Set(twice.design.backgrounds.map((b) => b.id)).size).toBe(3);
  });
  it('can be a part of one: what is on the points taken, from 0, 0', () => {
    const { doc } = run('const g = rectangle([9000, 5000], [9500, 5400]); circle(g[0], 100)', DRAWN).design;
    const points = new Set(doc.points.slice(-4).map((p) => p.id));
    const kept = takeDrawing({ ...DRAWN.design, doc }, points)!;
    expect(kept.doc.lines).toHaveLength(4);
    expect(kept.doc.elements).toHaveLength(1);
    expect(kept.backgrounds).toEqual([]);
    expect(Math.min(...kept.doc.points.map((p) => p.x))).toBeCloseTo(100); // the circle is what is lowest
    expect(takeDrawing(DRAWN.design, new Set())).toBeNull();
  });
  it('keeps its piles as they were where others are usual', () => {
    const other = run('defaults({ depth: 4000, above: 500, pile: "ru-pile-screw-133x4" })', DRAWN);
    const p = putIn(kitOf(whole()), other);
    const [old, added] = [p.design.doc.elements.slice(0, 6), p.design.doc.elements.slice(6)];
    expect(old.filter(isPile).every((e) => e.depth === undefined && e.model === undefined)).toBe(true);
    expect(added.filter(isPile).every((e) => e.depth === 2200 && e.above === 300 && e.model !== undefined)).toBe(true);
    // on an empty sheet they are what is usual there from then on
    expect(putIn(kitOf(takeDrawing(other.design)!), blank()).design.defaults).toMatchObject({ depth: 4000, above: 500 });
  });
  it('goes together with things that stand', () => {
    const house = run('house({ length: 6000, width: 4000 })').model;
    const things = takeObjects(house, new Set(house.items.map((i) => i.id)));
    const p = putIn({ ...things, ...{ drawing: kitOf(whole()).drawing! } }, blank(), [1000, 2000]);
    expect(Math.min(...p.model.items.flatMap((i) => (i.kind === 'box' ? [i.origin.x] : [])))).toBeCloseTo(1000);
    expect(p.model.items.length).toBe(house.items.length + 7);
  });
  it('is refused when it is broken', () => {
    expect(() => drawingIn({ drawing: { points: 5 } })).toThrow();
    expect(says('put({ drawing: { points: 5 } })')).not.toBe('');
    expect(says('put({})')).toContain('nothing in it');
  });
  it('from earlier versions says nothing about the usual pile', () => {
    const { doc, backgrounds } = DRAWN.design;
    expect(drawingIn(kitOf({ doc, backgrounds }))).not.toHaveProperty('defaults');
  });
});

it('histories with presets of earlier versions are the same again', () => {
  const { doc, backgrounds } = DRAWN.design;
  const { defaults: _, ...content } = { defaults: 0, backgrounds, doc };
  const p = run(
    `usePreset(${JSON.stringify(content)}, { head: 250 }); addPreset(${JSON.stringify(content)}); addPreset(${JSON.stringify(content)})`,
  );
  expect(p.design.defaults.head).toBe(250);
  expect(p.design.doc.points.map((q) => q.id).slice(6, 8)).toEqual(['n1-1', 'n1-2']);
  expect(heads(p)[6]).toEqual([heads(p)[0]![0]! + 8058, 100]);
  expect(p.design.backgrounds.map((b) => b.offset.x)).toEqual([0, 8058, 16116]);
});
