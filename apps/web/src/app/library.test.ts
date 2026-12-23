import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalLibrary, syncedLibrary, type CloudLibrary, type StoredSketch } from './library';

const storage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};

/** An account with the same rules as the real table; `down` = no network, `lost` = the answer to a write never arrives. */
class Cloud implements CloudLibrary {
  rows = new Map<string, StoredSketch>();
  down = false;
  lost = false;
  writes = 0;
  private online() {
    if (this.down) throw new Error('offline');
  }
  async list(tool: string) {
    this.online();
    return [...this.rows.values()].filter((r) => r.tool === tool).map(({ data: _data, ...m }) => m);
  }
  async load(id: string) {
    this.online();
    return this.rows.get(id) ?? null;
  }
  async put(s: StoredSketch, expected: number | null) {
    this.online();
    if ((this.rows.get(s.id)?.updatedAt ?? null) !== expected) return false;
    this.writes++;
    // jsonb keeps content, not key order; the bookkeeping stays on the device
    const { owner: _o, syncedAt: _s, sent: _t, ...row } = s;
    this.rows.set(s.id, JSON.parse(JSON.stringify(row)) as StoredSketch);
    if (this.lost) throw new Error('connection lost');
    return true;
  }
}

let cloud: Cloud;
let ids = 0;

function device(owner = 'anna', store = storage()) {
  const local = new LocalLibrary(store);
  const copies: string[] = [];
  const adopted: string[] = [];
  const sync = syncedLibrary(local, cloud, {
    owner,
    newId: () => `copy${++ids}`,
    copyName: (n) => `${n} (copy)`,
    onKeptBoth: (_id, copy) => copies.push(copy.name),
    onAdopted: (id) => adopted.push(id),
  });
  return {
    local,
    store,
    copies,
    adopted,
    save: (id: string, v: unknown, name = id) => local.save({ id, tool: 'piles', name, data: { v } }, owner),
    push: (id: string) => sync.push(id),
    sync: () => sync.sync('piles'),
    value: (id: string) => (local.load<{ v: unknown }>(id)?.data ?? null)?.v,
    names: () =>
      local
        .entries('piles')
        .filter((m) => !m.deleted)
        .map((m) => m.name)
        .sort(),
  };
}

beforeEach(() => {
  cloud = new Cloud();
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 7)); // no two edits at the same moment
});
afterEach(() => vi.restoreAllMocks());

describe('saving on the device', () => {
  it('counts only real changes', () => {
    const d = device();
    const first = d.local.save({ id: 'a', tool: 'piles', name: 'A', data: { x: 1, y: 2 } });
    expect(d.local.save({ id: 'a', tool: 'piles', name: 'A', data: { y: 2, x: 1 } }).updatedAt).toBe(first.updatedAt);
    expect(d.local.save({ id: 'a', tool: 'piles', name: 'A', data: { x: 1, y: 3 } }).updatedAt).toBeGreaterThan(first.updatedAt);
  });

  it('keeps what `same` ignores without calling it a change', () => {
    const d = device();
    const same = (a: unknown, b: unknown) => (a as { v: number }).v === (b as { v: number }).v;
    const first = d.local.save({ id: 'a', tool: 'piles', name: 'A', data: { v: 1, zoom: 1 } }, undefined, same);
    expect(d.local.save({ id: 'a', tool: 'piles', name: 'A', data: { v: 1, zoom: 5 } }, undefined, same).updatedAt).toBe(first.updatedAt);
    expect(d.local.load('a')?.data).toEqual({ v: 1, zoom: 5 });
  });
});

describe('sync', () => {
  it('carries sketches and edits between devices', async () => {
    const [phone, laptop] = [device(), device()];
    phone.save('a', 1);
    await phone.push('a');
    await laptop.sync();
    expect(laptop.value('a')).toBe(1);
    laptop.save('a', 2);
    await laptop.push('a');
    await phone.sync();
    expect(phone.value('a')).toBe(2);
    expect(phone.adopted).toEqual(['a']);
    expect(phone.copies).toEqual([]);
  });

  it('a device that was away does not overwrite newer work just by opening the sketch', async () => {
    const [phone, laptop] = [device(), device()];
    phone.save('a', 'old');
    await phone.push('a');
    await laptop.sync();
    laptop.save('a', 'new');
    await laptop.push('a');
    phone.save('a', 'old'); // autosave at start-up, nothing changed
    await phone.push('a');
    await phone.sync();
    expect(cloud.rows.get('a')?.data).toEqual({ v: 'new' });
    expect(phone.value('a')).toBe('new');
  });

  it('keeps both versions when both devices changed a sketch', async () => {
    const [phone, laptop] = [device(), device()];
    phone.save('a', 0, 'House');
    await phone.push('a');
    await laptop.sync();
    laptop.save('a', 'laptop', 'House');
    await laptop.push('a');
    phone.save('a', 'phone', 'House');
    await phone.push('a');
    expect(phone.copies).toEqual(['House (copy)']);
    expect(phone.names()).toEqual(['House', 'House (copy)']);
    expect(phone.value('a')).toBe('laptop');
    await laptop.sync();
    expect(laptop.names()).toEqual(['House', 'House (copy)']);
    const values = [...cloud.rows.values()].map((r) => (r.data as { v: string }).v).sort();
    expect(values).toEqual(['laptop', 'phone']);
  });

  it('works offline and catches up', async () => {
    const d = device();
    cloud.down = true;
    d.save('a', 1);
    await d.push('a');
    d.save('a', 2);
    await d.push('a');
    cloud.down = false;
    await d.sync();
    expect(cloud.rows.get('a')?.data).toEqual({ v: 2 });
  });

  it('recognises its own save when the answer got lost', async () => {
    const d = device();
    cloud.lost = true;
    d.save('a', 1);
    await d.push('a');
    cloud.lost = false;
    d.save('a', 2);
    await d.push('a');
    expect(d.copies).toEqual([]);
    expect(cloud.rows.get('a')?.data).toEqual({ v: 2 });
    d.save('a', 3);
    await d.push('a');
    expect(cloud.rows.get('a')?.data).toEqual({ v: 3 });
  });

  it('a deleted sketch stays deleted on every device', async () => {
    const [phone, laptop] = [device(), device()];
    phone.save('a', 1);
    await phone.push('a');
    await laptop.sync();
    phone.local.remove('a');
    await phone.push('a');
    await laptop.sync();
    expect(laptop.names()).toEqual([]);
    await laptop.sync();
    await phone.sync();
    expect(phone.names()).toEqual([]);
  });

  it('an edit wins over a deletion elsewhere', async () => {
    const [phone, laptop] = [device(), device()];
    phone.save('a', 1);
    await phone.push('a');
    await laptop.sync();
    phone.local.remove('a');
    laptop.save('a', 2);
    await phone.push('a');
    await laptop.push('a');
    await phone.sync();
    expect(phone.value('a')).toBe(2);
    // … and the other way round: the edit arrives first
    phone.local.remove('a');
    laptop.save('a', 3);
    await laptop.push('a');
    await phone.push('a');
    expect(phone.value('a')).toBe(3);
  });

  it('never uploads another account’s sketches, but takes along unowned ones', async () => {
    const store = storage();
    const anna = device('anna', store);
    anna.save('annas', 1);
    cloud.down = true;
    await anna.push('annas');
    cloud.down = false;
    new LocalLibrary(store).save({ id: 'loose', tool: 'piles', name: 'loose', data: { v: 1 } });
    const boris = device('boris', store);
    await boris.sync();
    expect([...cloud.rows.keys()]).toEqual(['loose']);
    expect(boris.local.meta('annas')?.owner).toBe('anna');
  });

  it('does not write what the account already has', async () => {
    const d = device();
    d.save('a', 1);
    await d.push('a');
    await d.sync();
    await d.push('a');
    expect(cloud.writes).toBe(1);
  });
});
