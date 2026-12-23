import { beforeEach, describe, expect, it, vi } from 'vitest';
import { containerBox, emptyModel, vec } from '@buildkit/framing';
import { newProject } from '@/tools/drawing/model/project';

/** The app as it starts with this in the browser's storage. */
async function appWith(stored: Readonly<Record<string, unknown>>) {
  const kept = new Map(Object.entries(stored).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
  vi.resetModules();
  const [lib, store] = [await import('./library'), await import('./store')];
  return { kept, ...lib, state: () => store.useProject.getState(), doing: store.doing };
}
const DRAWING_KEY = 'buildkit/pile-field/v2';
const MODEL_KEY = 'buildkit/framing/v1';
const drawn = { sketch: { id: 's1', name: 'Site' }, ...newProject() };
const model = { ...emptyModel('ru'), items: [containerBox('b', '40', 'high', vec(0, 0, 0))] };

beforeEach(() => vi.unstubAllGlobals());

describe('what earlier versions left open', () => {
  it('a drawing and an unrelated model become two projects', async () => {
    const app = await appWith({
      [DRAWING_KEY]: { state: drawn, version: 5 },
      [MODEL_KEY]: { state: { id: 'f1', name: 'Garage', model } },
    });
    expect(app.state()).toMatchObject({ id: 's1', name: 'Site' });
    app.startAutosave();
    expect(app.listProjects().map((m) => m.name).sort()).toEqual(['Garage', 'Site']); // prettier-ignore
    expect([app.kept.has(DRAWING_KEY), app.kept.has(MODEL_KEY)]).toEqual([false, false]);
    expect(app.openProject('f1')).toBe(true);
    expect(app.state().design.backgrounds).toHaveLength(1);
    // the open one is still there after a reload
    const again = await appWith(Object.fromEntries(app.kept));
    expect(again.state()).toMatchObject({ id: 'f1', name: 'Garage' });
  });

  it('a model opens first where 3D was open last', async () => {
    const app = await appWith({
      [DRAWING_KEY]: { state: drawn },
      [MODEL_KEY]: { state: { id: 'f1', name: 'Garage', model } },
      'buildkit/last-route': 'modeling/design',
    });
    expect(app.state().name).toBe('Garage');
  });

  it('what cannot be read is put aside, not lost', async () => {
    const app = await appWith({ [DRAWING_KEY]: { state: { design: 7 } }, 'pile-setout/v1': '{}' });
    app.startAutosave();
    expect(app.kept.get(`${DRAWING_KEY}/unreadable`)).toBe('{"design":7}');
    expect(app.state().design.doc.points).toHaveLength(6);
  });

  it('the first layout of all is still opened, once', async () => {
    const piles = [{ label: 'A', x: 0, y: 0 }, { label: 'B', x: 3000, y: 0 }]; // prettier-ignore
    const app = await appWith({ 'pile-setout/v1': { piles, preset: 'c10' } });
    app.startAutosave();
    expect(app.listProjects()).toHaveLength(1);
    const again = await appWith(Object.fromEntries(app.kept));
    again.startAutosave();
    expect(again.listProjects()).toHaveLength(1);
    expect(again.state().design.doc.elements).toHaveLength(2);
  });
});

describe('the library', () => {
  it('has no entry for a project nothing was done to', async () => {
    const app = await appWith({});
    app.startAutosave();
    app.startNew();
    expect(app.listProjects()).toEqual([]);
    app.doing.now('container', { size: '20' });
    app.startNew();
    expect(app.listProjects()).toMatchObject([{ tool: 'framing', name: '' }]);
    expect(app.countsIn(app.listProjects()[0]!.summary)).toEqual({ pieces: 0, piles: 0, readings: 0, shapes: 0 });
  });

  it('keeps copies apart from the open project', async () => {
    const app = await appWith({});
    app.doing.now('rename', 'Shed');
    app.doing.now('container', { size: '20' });
    app.saveCurrent();
    const before = app.state().model.items;
    app.duplicateProject(app.state().id);
    const copy = app.listProjects().find((m) => m.id !== app.state().id)!;
    app.doing.now('container', { size: '40' });
    expect(app.openProject(copy.id)).toBe(true);
    expect(app.state().model.items).toEqual(before);
  });

  it('reads what earlier versions wrote about their entries', async () => {
    const { countsIn } = await appWith({});
    expect(countsIn('6 piles · 9 readings')).toMatchObject({ piles: 6, readings: 9 });
    expect(countsIn('{"piles":6,"readings":9,"shapes":2}')).toEqual({ pieces: 0, piles: 6, readings: 9, shapes: 2 });
    expect(countsIn('41')).toMatchObject({ pieces: 41 });
    expect(countsIn(undefined)).toMatchObject({ pieces: 0 });
  });
});
