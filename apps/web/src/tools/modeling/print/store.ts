import { create } from 'zustand';
import { temporal } from 'zundo';
import type { Body, Triple } from '@buildkit/mesh';

interface PrintState {
  readonly bodies: readonly Body[];
  /** Printing volume, mm. */
  readonly bed: Triple;
  readonly name: string;
  readonly ready: boolean;
  set: (bodies: readonly Body[]) => void;
  setBed: (bed: Triple) => void;
}

/** 256 mm cube: a common desktop printer; the user changes it. */
export const DEFAULT_BED: Triple = [256, 256, 256];

/** Bodies on the print bed. Too big for localStorage: kept in IndexedDB. */
export const usePrint = create<PrintState>()(
  temporal(
    (set) => ({
      bodies: [],
      bed: DEFAULT_BED,
      name: '',
      ready: false,
      set: (bodies) => set({ bodies }),
      setBed: (bed) => set({ bed }),
    }),
    { partialize: (s) => ({ bodies: s.bodies }), equality: (a, b) => a.bodies === b.bodies, limit: 30 },
  ),
);

const DB = 'buildkit-print';
const STORE = 'state';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('no storage'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const r = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('not stored'));
    });
  } finally {
    db.close();
  }
}

const isBody = (b: unknown): b is Body => {
  const x = b as Partial<Body> | null;
  const [p, t] = [x?.mesh?.positions, x?.mesh?.triangles];
  if (typeof x?.id !== 'string' || typeof x.name !== 'string' || !(p instanceof Float64Array) || !(t instanceof Uint32Array)) return false;
  return p.length % 3 === 0 && t.length % 3 === 0 && p.every(Number.isFinite) && t.every((i) => i < p.length / 3);
};

let started: Promise<void> | null = null;

/** Loads what was on the bed last time, then saves every change. Safe to call again. */
export function startPrintStorage(): Promise<void> {
  started ??= (async () => {
    try {
      const raw = (await run('readonly', (s) => s.get('bed'))) as { bodies?: unknown; bed?: unknown; name?: unknown } | undefined;
      const bodies = Array.isArray(raw?.bodies) ? raw.bodies.filter(isBody) : [];
      const bed =
        Array.isArray(raw?.bed) && raw.bed.length === 3 && raw.bed.every((v) => typeof v === 'number' && v > 0)
          ? (raw.bed as unknown as Triple)
          : DEFAULT_BED;
      if (!usePrint.getState().bodies.length) usePrint.setState({ bodies, bed, name: typeof raw?.name === 'string' ? raw.name : '' });
      usePrint.temporal.getState().clear();
    } catch (e) {
      console.warn('print storage:', e); // private window: work without it
    }
    usePrint.setState({ ready: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    usePrint.subscribe((s, prev) => {
      if (s.bodies === prev.bodies && s.bed === prev.bed && s.name === prev.name) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const { bodies, bed, name } = usePrint.getState();
        run('readwrite', (store) => store.put({ bodies, bed, name }, 'bed')).catch((e: unknown) => console.warn('print storage:', e));
      }, 500);
    });
  })();
  return started;
}
