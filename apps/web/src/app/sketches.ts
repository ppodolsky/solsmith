import { create } from 'zustand';
import i18n from '@/i18n';
import { uid } from '@/lib/id';
import { sameJson } from '@/lib/same';
import { useAuth } from './backend/auth';
import { cloudLibrary } from './backend/cloud';
import { hasBackend, supabase } from './backend/supabase';
import {
  LocalLibrary,
  syncedLibrary,
  type Same,
  type SketchDraft,
  type SketchMeta,
  type StoredSketch,
  type SyncedLibrary,
} from './library';

/** How a tool takes part in syncing its sketches (all optional). */
export interface SyncedTool {
  /** Library tool id. */
  readonly tool: string;
  /** Same content, ignoring what isn't worth a new version (e.g. zoom). */
  readonly same?: Same;
  /** Save what is on screen to the library, now. */
  readonly flush?: () => void;
  /** The library copy was replaced by a newer one from the account, or deleted: show that. */
  readonly onAdopted?: (id: string) => void;
  /** Both this device and another changed `id`; this device's version goes on as `copy`. */
  readonly onKeptBoth?: (id: string, copy: SketchMeta) => void;
}

interface LibraryState {
  /** Grows with every change of the library, so that lists re-read it. */
  readonly revision: number;
  /** Last attempt to reach the account failed; everything is still saved on this device. */
  readonly offline: boolean;
  /** Name of a sketch that was changed in two places, until the user has read about it. */
  readonly conflict: string | null;
}

export const useLibrary = create<LibraryState>()(() => ({ revision: 0, offline: false, conflict: null }));
const changed = () => useLibrary.setState((s) => ({ revision: s.revision + 1 }));

/** Browser storage, or memory where it is blocked (the app then works until it is closed). */
function deviceStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    localStorage.getItem('');
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

const local = new LocalLibrary(deviceStorage());
const tools = new Map<string, SyncedTool>();
const owner = () => useAuth.getState().account?.id;
/** Somebody else's sketches stay on the device but out of sight (and are never uploaded). */
const visible = (m: SketchMeta | null): m is SketchMeta => !!m && !m.deleted && (!owner() || !m.owner || m.owner === owner());

let synced: { owner: string; library: SyncedLibrary } | null = null;

function account(): SyncedLibrary | null {
  const id = owner();
  if (!hasBackend || !id) return null;
  if (synced?.owner !== id)
    synced = {
      owner: id,
      library: syncedLibrary(local, cloudLibrary(supabase), {
        owner: id,
        newId: () => uid('s'),
        copyName: (name) => i18n.t('project:copyName', { name }),
        same: (a, b) => [...tools.values()].some((t) => t.same?.(a, b)) || sameJson(a, b),
        flush: () => owner() === id && tools.forEach((t) => t.flush?.()),
        onAdopted: (sketch) => tools.forEach((t) => t.onAdopted?.(sketch)),
        onKeptBoth: (sketch, copy) => {
          tools.get(copy.tool)?.onKeptBoth?.(sketch, copy);
          useLibrary.setState({ conflict: copy.name });
        },
        onError: (e) => {
          console.warn('cloud sync:', e);
          useLibrary.setState({ offline: true });
        },
      }),
    };
  return synced.library;
}

/** The sketches of this device — and, while signed in, of the account — for any tool. */
export const library = {
  list: (tool: string): SketchMeta[] => local.entries(tool).filter(visible),
  has: (id: string): boolean => visible(local.meta(id)),
  isBegun: (): boolean => local.isBegun,
  meta: (id: string): SketchMeta | null => [local.meta(id)].find(visible) ?? null,
  /** True if it belongs to an account other than the one signed in. */
  foreign: (id: string): boolean => {
    const m = local.meta(id);
    return !!m && !m.deleted && !visible(m);
  },
  load: <T>(id: string): StoredSketch<T> | null => (visible(local.meta(id)) ? local.load<T>(id) : null),
  /** Saves on this device at once; the account follows in the background. Gives back its entry. */
  save<T>(draft: SketchDraft<T>): SketchMeta {
    const before = local.meta(draft.id);
    const after = local.save(draft, owner(), tools.get(draft.tool)?.same);
    if (before?.updatedAt !== after.updatedAt) {
      changed();
      void send(draft.id);
    }
    return after;
  },
  remove(id: string): void {
    local.remove(id);
    changed();
    void send(id);
  },
};

async function send(id: string): Promise<void> {
  await settle((a) => a.push(id));
}

async function settle(work: (a: SyncedLibrary) => Promise<unknown>): Promise<void> {
  const a = account();
  if (!a) return;
  useLibrary.setState({ offline: false });
  await work(a);
  changed();
}

let lastSync = 0;

/** Brings every tool's sketches in step with the account. */
export async function syncAll(): Promise<void> {
  lastSync = Date.now();
  await settle((a) => Promise.all([...tools.keys()].map((t) => a.sync(t))));
}

/** Lets a tool's sketches travel with the account. Call when the tool starts. */
export function registerSync(tool: SyncedTool): () => void {
  tools.set(tool.tool, tool);
  void settle((a) => a.sync(tool.tool));
  return () => void tools.delete(tool.tool);
}

useAuth.subscribe((s, prev) => {
  if (s.account?.id === prev.account?.id) return;
  changed();
  void syncAll();
});

if (hasBackend && typeof window !== 'undefined') {
  // another device may have been at it while this one was asleep or offline
  const again = () => document.visibilityState === 'visible' && Date.now() - lastSync > 5000 && void syncAll();
  document.addEventListener('visibilitychange', again);
  window.addEventListener('focus', again);
  window.addEventListener('online', () => void syncAll());
}
