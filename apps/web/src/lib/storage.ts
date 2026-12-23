import { create } from 'zustand';
import { createJSONStorage } from 'zustand/middleware';

/** Whether the last change could not be kept: the browser's storage is full or blocked. */
export const useStorageTrouble = create<{ readonly unsaved: boolean }>()(() => ({ unsaved: false }));
const report = (unsaved: boolean) => useStorageTrouble.getState().unsaved !== unsaved && useStorageTrouble.setState({ unsaved });

/** Does something that writes to the browser's storage; if that fails the work goes on and the app says so. */
export function writing(save: () => void): void {
  try {
    save();
    report(false);
  } catch (e) {
    console.warn('not saved:', String(e));
    report(true);
  }
}

/** Browser storage for the open project of a tool. */
export const projectStorage = <T>() =>
  createJSONStorage<T>(() => ({
    getItem: (k) => localStorage.getItem(k),
    setItem: (k, v) => writing(() => localStorage.setItem(k, v)),
    removeItem: (k) => localStorage.removeItem(k),
  }));
