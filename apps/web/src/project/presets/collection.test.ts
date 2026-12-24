import { afterEach, describe, expect, it } from 'vitest';
import { emptyModel, type FileError, type Preset } from '@buildkit/framing';
import { writeScript } from '@buildkit/script';
import { library } from '@/app/sketches';
import i18n from '@/i18n';
import { misfit, translatePreset, translateQuoted } from '@/i18n/presets';
import { newProject } from '@/tools/drawing/model/project';
import { useEditor } from '@/tools/modeling/model/editor';
import { joined } from '../language';
import { unsaved } from '../sessions';
import { undo, useProject } from '../store';
import { BUILT_IN, EXAMPLE } from './built-in';
import { builtIns, importPreset, loadPreset, ownPresets, PRESET_TOOL, removePreset, renamePreset, savePreset } from './collection';
import { kitHere, make, putObjectsIn } from './open';
import { tryScript } from './run';

const DRAWN = joined({ name: '', model: emptyModel('ru') }, newProject());
const blank = () => joined({ name: '', model: emptyModel('ru') }, null);
const show = (p = blank()) => useProject.getState().load(unsaved('p', p));
const items = () => useProject.getState().model.items;
const kitIn = (id: string) => {
  const { makes } = loadPreset(id)!;
  if (makes.kind !== 'objects') throw new Error('objects expected');
  return makes.objects;
};
const problemOf = (text: string) => {
  try {
    importPreset(text);
  } catch (e) {
    return (e as FileError).problem;
  }
  return 'none';
};

afterEach(() => {
  for (const { id } of library.list(PRESET_TOOL)) library.remove(id);
  void i18n.changeLanguage('en');
});

describe('presets of the user', () => {
  it('keep what is selected, and put it in twice; undo takes one back', async () => {
    show();
    await make('house({ length: 6000, width: 4000 })', {}, '3d');
    const house = useEditor.getState().selection;
    expect(house).toHaveLength(items().length);
    const id = savePreset({ name: 'My house', makes: { kind: 'objects', objects: kitHere('3d', true)! } });
    expect(ownPresets('3d')).toMatchObject([{ id, name: 'My house', kind: 'objects', counts: { pieces: house.length } }]);
    // nothing of it is seen in a drawing from above
    expect(ownPresets('2d')).toEqual([]);
    const n = items().length;
    putObjectsIn(kitIn(id));
    putObjectsIn(kitIn(id));
    expect(items()).toHaveLength(3 * n);
    expect(useEditor.getState().selection).toHaveLength(n);
    undo();
    expect(items()).toHaveLength(2 * n);
  });

  it('are scripts too, that go in as the commands they ran', async () => {
    show();
    const id = savePreset({ name: 'Posts', makes: { kind: 'script', source: EXAMPLE } });
    expect(ownPresets('2d')).toMatchObject([{ kind: 'script' }]);
    const { makes } = loadPreset(id)!;
    expect(makes).toEqual({ kind: 'script', source: EXAMPLE });
    await make(EXAMPLE, { Posts: 6 }, '3d');
    expect(items()).toHaveLength(7);
    const { log } = useProject.getState();
    expect(log.steps).toHaveLength(1);
    expect(writeScript(log.steps[0]!.commands)).not.toContain('ask');
  });

  it('can be renamed, changed and removed', () => {
    const id = savePreset({ name: 'A', makes: { kind: 'script', source: 'roof({})' } });
    renamePreset(id, 'B');
    expect(ownPresets('3d').map((p) => p.name)).toEqual(['B']);
    savePreset({ ...loadPreset(id)!, makes: { kind: 'script', source: 'house({})' } }, id);
    expect(ownPresets('3d')).toHaveLength(1);
    expect(loadPreset(id)).toMatchObject({ name: 'B', makes: { source: 'house({})' } });
    removePreset(id);
    expect(ownPresets('3d')).toEqual([]);
    expect(loadPreset(id)).toBeNull();
  });

  it('are opened from a file only when they are presets', () => {
    const file = { solsmithPreset: 1, name: 'Two posts', script: 'roof({})' };
    const id = importPreset(JSON.stringify(file));
    expect(loadPreset(id)).toMatchObject({ name: 'Two posts', makes: { kind: 'script' } });
    expect(problemOf('{')).toBe('notJson');
    expect(problemOf('{"solsmith":5,"sizes":"ru","things":[]}')).toBe('otherKind');
    expect(problemOf('{"solsmithPreset":1,"name":"Empty","objects":{}}')).toBe('damaged');
    expect(problemOf('{"solsmithPreset":1,"name":"Bad","objects":{"drawing":{"points":5}}}')).toBe('damaged');
    expect(ownPresets('3d')).toHaveLength(1);
  });
});

describe('drawings that earlier versions kept', () => {
  const { doc, backgrounds } = DRAWN.design;
  const old = (id: string, data: unknown) => library.save({ id, tool: PRESET_TOOL, name: `Old ${id}`, data });

  it('are still there and go in, in both views', () => {
    old('t1', { backgrounds, doc });
    expect(ownPresets('2d')).toMatchObject([{ id: 't1', name: 'Old t1', kind: 'objects', counts: { piles: 6, containers: 1 } }]);
    expect(ownPresets('3d')).toHaveLength(1);
    show(DRAWN);
    putObjectsIn(kitIn('t1'));
    expect(items()).toHaveLength(14);
    expect(useProject.getState().design.doc.constraints).toHaveLength(2 * doc.constraints.length);
    putObjectsIn(kitIn('t1'), true);
    expect(items()).toHaveLength(7);
    // read, not written over
    expect(library.load('t1')!.data).toEqual({ backgrounds, doc });
  });

  it('are kept in the new form once they are renamed', () => {
    old('t2', { backgrounds, doc });
    const before = kitIn('t2');
    renamePreset('t2', 'Mine');
    expect(library.load('t2')!.data).toMatchObject({ solsmithPreset: 1, name: 'Mine' });
    expect(kitIn('t2')).toEqual(before);
  });

  it('that cannot be read stay in the list, to be deleted by the user and nobody else', () => {
    old('t3', { doc: 5 });
    old('t4', { solsmithPreset: 99, name: 'Of tomorrow' });
    expect(ownPresets('2d')).toHaveLength(2);
    expect(loadPreset('t3')).toBeNull();
    expect(loadPreset('t4')).toBeNull();
  });
});

describe('presets of the app in Russian', () => {
  const words = (p: Preset) =>
    p.makes.kind === 'script' ? [...p.makes.source.matchAll(/"([^"\\]+)"/g)].map((m) => m[1]!).filter((w) => /[A-Z]/.test(w)) : [];

  it('leave no text in English', () => {
    const english = /^[\x20-\x7e′°×]*[A-Za-z]{2}[\x20-\x7e′°×]*$/;
    for (const p of BUILT_IN) {
      const ru = translatePreset(p, 'ru');
      expect(ru.name).not.toMatch(english);
      expect(words(p).length === 0 || words(ru).length === 0, words(ru).join()).toBe(true);
    }
    expect(translateQuoted(EXAMPLE, 'ru')).toContain('ask("Длина"');
  });

  it('do the same', async () => {
    for (const p of BUILT_IN) {
      const ru = translatePreset(p, 'ru');
      if (p.makes.kind !== 'script' || ru.makes.kind !== 'script') continue;
      const [a, b] = [await tryScript(p.makes.source, blank(), { step: 1 }), await tryScript(ru.makes.source, blank(), { step: 1 })];
      expect(b.error).toBeUndefined();
      expect(b.made).toEqual(a.made);
      expect(b.questions.map((q) => q.label)).not.toEqual(a.questions.map((q) => q.label));
    }
  });

  it('follow the language of the app, and so does what is wrong with an answer', async () => {
    await i18n.changeLanguage('ru');
    expect(builtIns('3d')[0]!.name).toBe('Крыша');
    expect(loadPreset('roof')!.name).toBe('Крыша');
    const { error } = await tryScript('ask("Длина", 5000, { unit: "mm", min: 1000 })', blank(), { step: 1, answers: { Длина: 10 } });
    expect(misfit(error!.message)).toBe('«Длина» — не меньше 1000 мм');
    const grid = await tryScript('pileGrid({ columns: 20, rows: 20, stepX: 1000, stepY: 1000 })', blank(), { step: 1 });
    expect(misfit(grid.error!.message)).toBe('Не больше 20 свай в ряду, 20 рядов и 100 свай всего');
    expect(misfit('something else')).toBe('something else');
  });
});
