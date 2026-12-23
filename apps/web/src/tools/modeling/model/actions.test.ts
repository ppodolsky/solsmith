import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyModel } from '@buildkit/framing';
import { emptySite } from '@buildkit/norms';
import { historyScript } from '@/project/assistant';
import { joined } from '@/project/language';
import { redo, undo, useProject } from '@/project/store';
import { blankProject } from '@/tools/drawing/model/project';
import { setSite } from '../loads/site';
import { addStick, addSurface, copySelection, deleteSelection, moveSelection, setItems, turnSelection } from './actions';
import { useEditor } from './editor';

const state = () => useProject.getState();
const items = () => state().model.items;
const steps = () => state().log.steps.map((s) => s.commands.map((c) => c.do).join());

beforeEach(() => {
  vi.useFakeTimers();
  state().load({ id: 'f', view: blankProject().view, ...joined({ name: 'Shed', model: emptyModel('ru') }, null) });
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
