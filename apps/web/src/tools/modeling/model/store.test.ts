import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyModel } from '@buildkit/framing';
import { emptySite } from '@buildkit/norms';
import { setSite } from '../loads/site';
import { addStick, addSurface, copySelection, deleteSelection, moveSelection, setItems, turnSelection } from './actions';
import { historyScript, runOnProject } from './assistant';
import { useEditor } from './editor';
import { doing, kept, redo, restored, undo, useFraming } from './store';

const state = () => useFraming.getState();
const items = () => state().model.items;
const steps = () => state().log.steps.map((s) => s.commands.map((c) => c.do).join());

beforeEach(() => {
  vi.useFakeTimers();
  state().load({ id: 'f', name: 'Shed', model: emptyModel('ru') });
  useEditor.getState().select([]);
});

describe('what is done by hand', () => {
  it('is written down as commands, and undone along them', () => {
    const id = addStick({ x: 0, y: 0, z: 0 }, { x: 3000, y: 0, z: 0 }, 'ru-50x200')!;
    useEditor.getState().select([id]);
    copySelection({ x: 0, y: 600, z: 0 }, 2);
    expect(useEditor.getState().selection).toHaveLength(2);
    moveSelection({ x: 0, y: 0, z: 100 });
    turnSelection();
    deleteSelection();
    expect(steps()).toEqual(['add', 'copy', 'move', 'turn', 'remove']);
    expect(items()).toHaveLength(1);
    undo();
    expect(items()).toHaveLength(3);
    for (let i = 0; i < 9; i++) undo();
    expect(items()).toHaveLength(0);
    for (let i = 0; i < 9; i++) redo();
    expect(items()).toHaveLength(1);
  });

  it('is one step while it is typed', () => {
    const id = addStick({ x: 0, y: 0, z: 0 }, { x: 3000, y: 0, z: 0 }, 'ru-50x200')!;
    for (const length of [4, 40, 400, 4000]) setItems([id], { length });
    expect(steps()).toEqual(['add', 'set']);
    expect(items()[0]).toMatchObject({ end: { x: 4000 } });
    vi.advanceTimersByTime(5000);
    setItems([id], { length: 5000 });
    expect(steps()).toEqual(['add', 'set', 'set']);
    undo();
    expect(items()[0]).toMatchObject({ end: { x: 4000 } });
  });

  it('leaves no step when nothing comes of it', () => {
    expect(addStick({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 'ru-50x200')).toBeNull();
    expect(addSurface([0, 1, 2].map((x) => ({ x: x * 500, y: 0, z: 0 })), 'ru-osb-12')).toBeNull(); // prettier-ignore
    deleteSelection();
    expect(steps()).toEqual([]);
  });

  it('faces a surface up whichever way round it was picked', () => {
    const ring = [[0, 0], [0, 1000], [1000, 1000], [1000, 0]].map(([x, y]) => ({ x: x!, y: y!, z: 0 })); // prettier-ignore
    const [a, b] = [addSurface(ring, 'ru-osb-12'), addSurface([...ring].reverse(), 'ru-osb-12')];
    const points = (id: string | null) => items().flatMap((i) => (i.id === id && i.kind === 'panel' ? [i.points] : []))[0];
    expect(points(a)).toEqual(points(b));
  });

  it('says only what changed about the site', () => {
    const site = { code: 'ru' as const, ...emptySite('ru'), snow: 2 };
    setSite(site);
    setSite({ ...site, soil: 'firm' });
    vi.advanceTimersByTime(5000);
    setSite({ ...site, soil: undefined });
    expect(historyScript().split('\n').slice(1)).toEqual(['site({ soil: "firm" })', 'site({ soil: null })']);
    expect(state().model.site).toEqual(site);
  });
});

describe('a script', () => {
  it('is one step, and asks what is selected', async () => {
    const id = addStick({ x: 0, y: 0, z: 0 }, { x: 3000, y: 0, z: 0 }, 'ru-50x200')!;
    useEditor.getState().select([id]);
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
    state().load({ id: 'g', name: 'Shed', model: emptyModel('ru') });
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
