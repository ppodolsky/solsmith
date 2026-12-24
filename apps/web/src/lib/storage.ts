import { create } from 'zustand';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

/** What could not be kept at its last try, because the browser's storage is full or blocked. */
const failing = new Set<string>();
/** Whether something on the screen is kept nowhere. */
export const useStorageTrouble = create<{ readonly unsaved: boolean }>()(() => ({ unsaved: false }));

/** Does something that writes to the browser's storage; if that fails the work goes on and the app says so. Tells whether it went well. */
export function writing(what: string, save: () => void): boolean {
  let done = true;
  try {
    save();
    failing.delete(what);
  } catch (e) {
    if (!failing.has(what)) console.warn(`${what} not saved:`, String(e));
    failing.add(what);
    done = false;
  }
  const unsaved = failing.size > 0;
  if (useStorageTrouble.getState().unsaved !== unsaved) useStorageTrouble.setState({ unsaved });
  return done;
}

/**
 * Browser storage for what is open. `lighter` gives other forms of it, each with less in it, for
 * when there is no room for all.
 */
export const sessionStorageOf = <T>(lighter: (state: T) => readonly T[]): PersistStorage<T> => ({
  getItem: (key) => {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as StorageValue<T>);
  },
  setItem: (key, { state, version }) =>
    void writing('session', () => {
      const [first, ...others] = [state, ...lighter(state)].map(
        (s) => () => localStorage.setItem(key, JSON.stringify({ state: s, version })),
      );
      let trouble: unknown = null;
      for (const put of [first!, ...others])
        try {
          put();
          return;
        } catch (e) {
          trouble ??= e;
        }
      throw trouble;
    }),
  removeItem: (key) => localStorage.removeItem(key),
});
