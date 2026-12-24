import { sameJson } from '@/lib/same';

/**
 * The sketch library: every sketch of a tool, saved by name. Tools always read and write this
 * device's copy — instant, and it works offline; while signed in, `syncedLibrary` keeps that copy in
 * step with the account in the background.
 */
export interface SketchMeta {
  readonly id: string;
  readonly tool: string;
  readonly name: string;
  /** When its content last changed — never just because it was opened. */
  readonly updatedAt: number;
  /** One line shown in lists, stored language-neutral by the tool. */
  readonly summary?: string;
  /** Account it belongs to; absent until it is first synced (then the signed-in account takes it). */
  readonly owner?: string;
  /** `updatedAt` of the version this device and the cloud last agreed on. */
  readonly syncedAt?: number;
  /** Versions sent to the cloud without hearing back, so that we recognise our own work there. */
  readonly sent?: readonly number[];
  /** Deleted here; kept as a marker until (and after) the other devices hear about it. */
  readonly deleted?: true;
}

export interface StoredSketch<T = unknown> extends SketchMeta {
  readonly data: T;
}

/** What a tool saves; ownership and sync marks are the library's business. */
export type SketchDraft<T = unknown> = Pick<StoredSketch<T>, 'id' | 'tool' | 'name' | 'summary' | 'data'>;

/** Whether two versions of a sketch's data have the same content. */
export type Same = (a: unknown, b: unknown) => boolean;

// ---- this device ---------------------------------------------------------------------------------

const INDEX = 'buildkit/library/v1';
const ITEM = (id: string) => `${INDEX}/${id}`;

/** Library in this browser's storage: an index plus one entry per sketch. Synchronous on purpose. */
export class LocalLibrary {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}

  /** False when the browser's data was cleared, or nothing was ever saved: then a missing entry was not deleted by anybody. */
  get isBegun(): boolean {
    return this.storage.getItem(INDEX) !== null;
  }

  /** Every entry of a tool, deletion markers included, newest first. */
  entries(tool: string): SketchMeta[] {
    return this.index()
      .filter((m) => m.tool === tool)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  meta(id: string): SketchMeta | null {
    return this.index().find((m) => m.id === id) ?? null;
  }

  load<T>(id: string): StoredSketch<T> | null {
    const meta = this.meta(id);
    if (!meta || meta.deleted) return null;
    try {
      const raw = this.storage.getItem(ITEM(id));
      // the index is the truth about the entry, the item about the content
      return raw ? { ...meta, data: (JSON.parse(raw) as StoredSketch<T>).data } : null;
    } catch {
      return null;
    }
  }

  /**
   * Saves a sketch; it counts as changed (new `updatedAt`) only if its name or content differs, as
   * told by `same`. Differences `same` ignores — how it is viewed — are kept without a new date.
   */
  save<T>(draft: SketchDraft<T>, owner?: string, same: Same = sameJson): SketchMeta {
    const prev = this.meta(draft.id);
    const before = this.load(draft.id);
    if (prev && before && prev.name === draft.name && same(before.data, draft.data)) {
      if (!sameJson(before.data, draft.data)) this.put({ ...prev, data: draft.data });
      return prev;
    }
    const { data, ...head } = draft;
    const meta: SketchMeta = {
      ...head,
      updatedAt: Math.max(Date.now(), (prev?.updatedAt ?? 0) + 1),
      ...(prev?.owner || owner ? { owner: prev?.owner ?? owner } : {}),
      ...(prev?.syncedAt != null ? { syncedAt: prev.syncedAt } : {}),
      ...(prev?.sent ? { sent: prev.sent } : {}),
    };
    this.put({ ...meta, data });
    return meta;
  }

  put(sketch: StoredSketch): void {
    const { data: _data, ...meta } = sketch;
    this.storage.setItem(ITEM(sketch.id), JSON.stringify(sketch));
    this.putMeta(meta);
  }

  putMeta(meta: SketchMeta): void {
    this.write([...this.index().filter((m) => m.id !== meta.id), meta]);
  }

  /** Deletes the content and leaves a marker, so that another device's copy doesn't bring it back. */
  remove(id: string): void {
    const m = this.meta(id);
    this.storage.removeItem(ITEM(id));
    if (!m) return;
    if (m.syncedAt == null && !m.sent) {
      this.forget(id);
      return;
    } // it never left this device
    this.putMeta({ ...m, deleted: true, updatedAt: Math.max(Date.now(), m.updatedAt + 1) });
  }

  forget(id: string): void {
    this.storage.removeItem(ITEM(id));
    this.write(this.index().filter((m) => m.id !== id));
  }

  private index(): SketchMeta[] {
    try {
      return (JSON.parse(this.storage.getItem(INDEX) ?? '[]') as (SketchMeta | null)[]).filter(
        (m): m is SketchMeta => typeof m?.id === 'string',
      );
    } catch {
      return [];
    }
  }

  private write(index: SketchMeta[]): void {
    this.storage.setItem(INDEX, JSON.stringify(index));
  }
}

// ---- the account ---------------------------------------------------------------------------------

/** The signed-in user's copies. `put` never overwrites a version the caller hasn't seen. */
export interface CloudLibrary {
  /** Everything of a tool, deletion markers included. */
  list: (tool: string) => Promise<SketchMeta[]>;
  load: (id: string) => Promise<StoredSketch | null>;
  /** Writes if the cloud still has version `expected` (null: has none); false if somebody was faster. */
  put: (sketch: StoredSketch, expected: number | null) => Promise<boolean>;
}

export interface SyncOptions {
  /** The signed-in account; sketches of other accounts on this device are left alone. */
  readonly owner: string;
  readonly newId: () => string;
  /** Name for this device's version when both sides changed and both are kept. */
  readonly copyName: (name: string) => string;
  readonly same?: Same;
  /** Called before deciding anything: write what is still only on screen to the device's copy. */
  readonly flush?: () => void;
  /** This device's version of `id` now lives on as `copy` (the open sketch should follow it). */
  readonly onKeptBoth?: (id: string, copy: SketchMeta) => void;
  /** The device's copy of `id` was replaced by the cloud's, or deleted. */
  readonly onAdopted?: (id: string) => void;
  readonly onError?: (e: unknown) => void;
}

/**
 * Keeps this device and the account in step without ever losing work:
 * - an unchanged copy takes the other side's newer version, whichever side it is;
 * - when both changed since they last agreed, both are kept (this device's becomes a copy);
 * - a deletion travels, but an edit made elsewhere since then wins over it.
 */
export function syncedLibrary(local: LocalLibrary, cloud: CloudLibrary, opts: SyncOptions) {
  const mine = (m: SketchMeta) => !m.owner || m.owner === opts.owner;
  const clean = (m: SketchMeta) => m.syncedAt === m.updatedAt;
  const same = opts.same ?? sameJson;

  // one cloud conversation at a time: two saves in flight would look like two devices
  let tail: Promise<unknown> = Promise.resolve();
  const inTurn = (f: () => Promise<void>): Promise<void> => {
    const run = tail.then(f).catch((e: unknown) => opts.onError?.(e));
    tail = run;
    return run;
  };

  const localCopy = (id: string): StoredSketch | null => {
    const m = local.meta(id);
    if (!m) return null;
    return m.deleted ? { ...m, data: null } : local.load(id);
  };

  /** The cloud has version `at` of ours. The sketch may have been edited again meanwhile. */
  const agreed = (id: string, at: number) => {
    const m = local.meta(id);
    if (!m) return;
    if (m.deleted && m.updatedAt === at) {
      local.forget(id);
      return;
    }
    const { sent: _sent, ...rest } = m;
    local.putMeta({ ...rest, owner: opts.owner, syncedAt: at });
  };

  const adopt = (theirs: StoredSketch) => {
    if (theirs.deleted) local.forget(theirs.id);
    else local.put({ ...theirs, owner: opts.owner, syncedAt: theirs.updatedAt });
    opts.onAdopted?.(theirs.id);
  };

  const send = async (s: StoredSketch, expected: number | null): Promise<boolean> => {
    const m = local.meta(s.id);
    if (m) local.putMeta({ ...m, owner: opts.owner, sent: [...(m.sent ?? []), s.updatedAt].slice(-20) });
    if (!(await cloud.put(s, expected))) return false;
    agreed(s.id, s.updatedAt);
    return true;
  };

  const push = async (id: string): Promise<void> => {
    opts.flush?.();
    const s = localCopy(id);
    if (!s || !mine(s) || clean(s)) return;
    if (await send(s, s.syncedAt ?? null)) return;
    const theirs = await cloud.load(id);
    opts.flush?.();
    const ours = localCopy(id); // as it is now, after waiting for the network
    if (!ours) return;
    if (!theirs) {
      await send(ours, null);
      return;
    }
    // our own earlier save whose answer got lost, or a deletion older than our edit: go on from it
    const seen = ours.sent?.includes(theirs.updatedAt) || theirs.updatedAt === ours.syncedAt;
    if (seen || (theirs.deleted && !ours.deleted)) {
      await send(ours, theirs.updatedAt);
      return;
    }
    if (ours.deleted || (theirs.name === ours.name && same(theirs.data, ours.data))) {
      adopt(theirs);
      return;
    }
    const { syncedAt: _syncedAt, sent: _sent, ...rest } = ours;
    const copy: StoredSketch = { ...rest, id: opts.newId(), name: opts.copyName(ours.name), owner: opts.owner };
    local.put(copy);
    const { data: _data, ...meta } = copy;
    opts.onKeptBoth?.(id, meta);
    adopt(theirs);
    await send(copy, null);
  };

  return {
    /** Sends this device's version of one sketch, if the cloud doesn't have it yet. */
    push: (id: string) => inTurn(() => push(id)),
    /** Brings a tool's sketches on both sides in step. */
    sync: (tool: string) =>
      inTurn(async () => {
        const theirs = await cloud.list(tool);
        opts.flush?.();
        for (const t of theirs) {
          const l = local.meta(t.id);
          if (l && !mine(l)) continue;
          if (l?.updatedAt === t.updatedAt) {
            if (!clean(l)) agreed(l.id, t.updatedAt);
          } else if (l ? clean(l) : !t.deleted) {
            const s = t.deleted ? { ...t, data: null } : await cloud.load(t.id);
            opts.flush?.();
            const now = local.meta(t.id);
            if (s && (!now || clean(now))) adopt(s); // unless it was edited here while loading
          }
        }
        for (const l of local.entries(tool)) await push(l.id);
      }),
  };
}

export type SyncedLibrary = ReturnType<typeof syncedLibrary>;
