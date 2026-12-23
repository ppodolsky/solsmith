import { beforeEach, describe, expect, it, vi } from 'vitest';
import { containerBox, emptyModel, vec } from '@buildkit/framing';
import { newProject } from '@/tools/drawing/model/project';

/** The app as it starts with this in the browser's storage. */
async function appWith(stored: Readonly<Record<string, unknown>>) {
  return tab(new Map(Object.entries(stored).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])));
}
/** A tab of the browser: tabs share what is kept, `room` characters at most. */
async function tab(kept: Map<string, string>, room = { left: Infinity }) {
  const used = () => [...kept].reduce((s, [k, v]) => s + k.length + v.length, 0);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (kept.get(k)?.length ?? 0) + v.length > room.left) throw new Error('QuotaExceededError');
      kept.set(k, v);
    },
    removeItem: (k: string) => void kept.delete(k),
  });
  const heard = new Map<string, () => void>();
  vi.stubGlobal('window', { addEventListener: (what: string, f: () => void) => heard.set(what, f), removeEventListener: () => {} });
  vi.resetModules();
  const [lib, store] = [await import('./library'), await import('./store')];
  const { useStorageTrouble } = await import('@/lib/storage');
  const hear = (what: 'pagehide' | 'storage') => heard.get(what)!();
  return {
    kept,
    hear,
    used,
    ...lib,
    state: () => store.useProject.getState(),
    doing: store.doing,
    trouble: () => useStorageTrouble.getState().unsaved,
  };
}
const DRAWING_KEY = 'buildkit/pile-field/v2';
const MODEL_KEY = 'buildkit/framing/v1';
const drawn = { sketch: { id: 's1', name: 'Site' }, ...newProject() };
const model = { ...emptyModel('ru'), items: [containerBox('b', '40', 'high', vec(0, 0, 0))] };

beforeEach(() => {
  vi.unstubAllGlobals();
  // a delayed save of one test must not come in the storage of the next
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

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

describe('no work is lost', () => {
  const names = (app: { listProjects: () => readonly { name: string }[] }) => app.listProjects().map((m) => m.name).sort(); // prettier-ignore

  it('to a tab that was only looked at', async () => {
    const first = await appWith({});
    first.startAutosave();
    first.doing.now('rename', 'Shed');
    first.doing.now('container', { size: '20' });
    first.saveCurrent();
    const older = await tab(first.kept);
    older.startAutosave();
    first.doing.now('container', { size: '40' });
    first.saveCurrent();
    const seen = older.state();
    older.hear('pagehide'); // too late to show anything else
    expect(older.state()).toBe(seen);
    older.hear('storage');
    expect(older.state().model.items.filter((i) => i.kind === 'box')).toHaveLength(3); // the example has one
    expect(names(older)).toEqual(['Shed']);
    expect(older.state().model).toEqual(first.state().model);
  });

  it('when the data of the browser is cleared under an open project', async () => {
    const app = await appWith({});
    app.startAutosave();
    app.doing.now('rename', 'Shed');
    app.saveCurrent();
    app.kept.clear();
    app.hear('storage');
    app.hear('pagehide');
    expect(app.state().name).toBe('Shed');
    expect(app.kept.size).toBe(0); // what was cleared does not come back by itself
    app.doing.now('container', { size: '20' });
    app.saveCurrent();
    expect(names(app)).toEqual(['Shed']);
  });

  it('but one deleted in another tab goes from this one', async () => {
    const app = await appWith({});
    app.startAutosave();
    app.doing.now('rename', 'Shed');
    app.saveCurrent();
    app.removeProject(app.state().id);
    app.hear('storage');
    expect(app.state().name).toBe('');
    expect(names(app)).toEqual([]);
  });

  it('when two tabs change the same project: both stay', async () => {
    const [first, kept] = await (async () => {
      const app = await appWith({});
      app.startAutosave();
      app.doing.now('rename', 'Shed');
      app.saveCurrent();
      return [app, app.kept] as const;
    })();
    const second = await tab(kept);
    second.startAutosave();
    first.doing.now('container', { size: '40' });
    first.saveCurrent();
    second.doing.now('container', { size: '20' });
    second.hear('storage');
    expect(names(second)).toEqual(['Shed', 'Shed (copy)']);
    expect(second.state().name).toBe('Shed (copy)');
    second.doing.now('remove', 'container');
    second.saveCurrent();
    expect(names(second)).toEqual(['Shed', 'Shed (copy)']);
  });

  it('when the storage is nearly full: what was done last is there after a reload', async () => {
    const room = { left: Infinity };
    const app = await tab(new Map(), room);
    app.startAutosave();
    app.doing.now('rename', 'Shed');
    app.saveCurrent();
    room.left = app.used() + 400;
    for (let i = 0; i < 12; i++) {
      app.doing.now('add', { role: 'post', material: 'ru-100x100', from: [i * 100, 0, 0], to: [i * 100, 0, 3000] });
      app.saveCurrent();
      const after = await tab(new Map(app.kept));
      after.startAutosave();
      // either it is there, or the app says that it is not
      if (!app.trouble()) expect(after.state().model.items).toHaveLength(app.state().model.items.length);
    }
    expect(app.trouble()).toBe(true);
    room.left = Infinity;
    app.saveCurrent();
    app.doing.now('rename', 'Barn');
    expect(app.trouble()).toBe(false);
  });

  it('when an earlier version in another tab saves after this one has started', async () => {
    const app = await appWith({ [MODEL_KEY]: { state: { id: 'f1', name: 'Garage', model } } });
    const [late, later] = [{ state: drawn }, { state: { id: 'f1', name: 'Barn', model } }].map((s) => JSON.stringify(s));
    app.kept.set(DRAWING_KEY, late!);
    app.kept.set(MODEL_KEY, later!);
    app.startAutosave();
    expect(app.kept.get(DRAWING_KEY)).toBe(late);
    expect(app.kept.get(MODEL_KEY)).toBe(later);
    const next = await tab(app.kept);
    next.startAutosave();
    expect(names(next)).toEqual(['Barn (copy)', 'Garage', 'Site']);
    expect(app.kept.has(DRAWING_KEY) || app.kept.has(MODEL_KEY)).toBe(false);
  });

  it('and what an earlier version left open is taken over once, not at every change of view', async () => {
    const app = await appWith({ [MODEL_KEY]: { state: { id: 'f1', name: 'Garage', model } } });
    const stop = app.startAutosave();
    app.doing.now('container', { size: '20' });
    stop();
    app.startAutosave();
    expect(names(app)).toEqual(['Garage']);
    expect(app.state().model.items).toHaveLength(2);
  });

  it('of an earlier version that the library has in another state', async () => {
    const entry = { id: 'f1', tool: 'framing', name: 'Garage', updatedAt: 5 };
    const old = {
      [MODEL_KEY]: { state: { id: 'f1', name: 'Garage', model } },
      [DRAWING_KEY]: { state: drawn },
      'buildkit/library/v1': [entry],
    };
    const changed = await appWith({ ...old, 'buildkit/library/v1/f1': { ...entry, data: emptyModel('ru') } });
    changed.startAutosave();
    expect(names(changed)).toEqual(['Garage', 'Garage (copy)', 'Site']);
    const same = await appWith({ ...old, 'buildkit/library/v1/f1': { ...entry, data: model } });
    same.startAutosave();
    expect(names(same)).toEqual(['Garage', 'Site']);
  });
});

it('a change that could not be opened again is refused', async () => {
  const app = await appWith({});
  const before = app.state().model;
  const [pile] = app.state().design.doc.elements;
  for (const depth of [100_000_000_000, -5, 'deep']) expect(() => app.doing.now('setPile', pile!.id, { depth })).toThrow();
  expect(() => app.doing.now('move', 'pile', [1e10, 0, 0])).toThrow();
  expect(() => app.doing.now('set', 'pile', { length: 1e12 })).toThrow();
  expect(app.state().model).toBe(before);
});

it('a drawing follows when all of 3D is removed', async () => {
  const app = await appWith({});
  app.doing.now('remove', 'all');
  expect(app.state().design.doc.elements).toEqual([]);
  expect(app.state().model).toMatchObject({ items: [], groups: [] });
});
