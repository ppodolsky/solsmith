import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyModel, isPileMaterial, type Item } from '@buildkit/framing';
import { drawing } from '@/tools/drawing/model/actions';
import { blankProject, newProject } from '@/tools/drawing/model/project';
import { historyScript, runOnProject, selectedIn } from './assistant';
import { joined } from './language';
import { doing, find, kept, redo, restored, undo, useProject } from './store';

const state = () => useProject.getState();
const items = () => state().model.items;
const steps = () => state().log.steps.map((s) => s.commands.map((c) => c.do).join());
const { view } = blankProject();
const EMPTY = { id: 'f', view, ...joined({ name: 'Shed', model: emptyModel('ru') }, null) };
/** A 20′ container on six piles. */
const DRAWN = { id: 'd', view, ...joined({ name: 'Shed', model: emptyModel('ru') }, newProject()) };

beforeEach(() => {
  vi.useFakeTimers();
  state().load(EMPTY);
  selectedIn();
});

describe('one history for both views', () => {
  const isPile = (i: Item) => i.kind === 'member' && isPileMaterial(find(i.material));
  const heads = () => items().flatMap((i) => (i.kind === 'member' && isPile(i) ? [i.start] : []));

  it('undoes what was done in either, in the order it was done', () => {
    state().load(DRAWN);
    const [first] = state().design.doc.elements;
    drawing.updatePile(first!.id, { above: 500 });
    doing.now('remove', items().filter((i) => i.kind === 'box').map((i) => i.id)); // prettier-ignore
    expect(heads()[0]!.z).toBe(500);
    expect(state().design.backgrounds).toEqual([]);
    undo();
    expect(state().design.backgrounds).toHaveLength(1);
    expect(heads()[0]!.z).toBe(500);
    undo();
    expect(heads()[0]!.z).toBe(300);
    redo();
    expect(heads()[0]!.z).toBe(500);
  });

  it('is not about how the drawing is looked at', () => {
    drawing.setView({ showModel: false });
    expect(steps()).toEqual([]);
    expect(state().view.showModel).toBe(false);
  });
});

describe('a script', () => {
  it('is one step, and asks what is selected', async () => {
    const id = doing.now('add', { role: 'stick', material: 'ru-50x200', from: [0, 0, 0], to: [3000, 0, 0] }) as string;
    selectedIn(() => [id]);
    const { answer, did } = await runOnProject('copy(selected(), [0, 600, 0], 3); spread("stick", { times: 2 }); count("stick")');
    expect(answer).toBe(8);
    expect(did.split('\n')).toHaveLength(2);
    expect(steps()).toEqual(['add', 'copy,spread']);
    undo();
    expect(items()).toHaveLength(1);
  });

  it('changes nothing when it fails', async () => {
    await expect(runOnProject('container({ size: "20" })\nmove("moon", [0, 0, 1])')).rejects.toMatchObject({ line: 2 });
    expect(items()).toHaveLength(0);
    expect(steps()).toEqual([]);
  });

  it('written by the history makes the same project again', async () => {
    doing.now('container', { size: '40', clamps: 'top' });
    doing.now('roof', { shape: 'mono', name: 'Cover' });
    const model = state().model;
    const script = historyScript();
    state().load(EMPTY);
    await runOnProject(script);
    const shape = (m: typeof model) => m.items.map((i) => ({ ...i, id: '', group: '' }));
    expect(shape(state().model)).toEqual(shape(model));
  });
});

describe('going back to a project', () => {
  it('keeps its history over a reload', () => {
    doing.now('container', { size: '20' });
    doing.typed('rename', 'Garage');
    const stored: unknown = JSON.parse(JSON.stringify(kept(state())));
    const back = restored(stored)!;
    expect(back.log!.steps).toHaveLength(2);
    expect(back.name).toBe('Garage');
  });

  it('starts a new one when the stored one does not lead there', () => {
    doing.now('container', { size: '20' });
    const stored = JSON.parse(JSON.stringify(kept(state()))) as { model: { items: unknown[] } };
    stored.model.items = [];
    const back = restored(stored)!;
    expect(back.log!.steps).toHaveLength(0);
    expect(back.model!.items).toHaveLength(0);
  });
});
