import { useSyncExternalStore } from 'react';

const query = () => window.matchMedia('(pointer: coarse)');

/** True on touch screens: no Shift, no right button, no hover — hints should say so. */
export const useCoarsePointer = (): boolean =>
  useSyncExternalStore(
    (onChange) => {
      const q = query();
      q.addEventListener('change', onChange);
      return () => q.removeEventListener('change', onChange);
    },
    () => query().matches,
  );
