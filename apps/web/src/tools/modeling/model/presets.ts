import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { guessPreset, PRESETS, presetFromId, readPreset, type BuiltInId, type OwnPreset } from '@buildkit/framing';

interface PresetsState {
  /** The user's presets, on this device. */
  readonly own: readonly OwnPreset[];
  /** Id of the preset new projects start with; null: that of the country the computer seems to be in. */
  readonly standard: string | null;
  /** Adds a preset or replaces the one with its id. */
  save(p: OwnPreset): void;
  remove(id: string): void;
  setStandard(id: string): void;
}

/** Own presets and the default one. A project carries a copy of the own preset it uses. */
export const usePresets = create<PresetsState>()(
  persist(
    (set) => ({
      own: [],
      standard: null,
      save: (p) => set((s) => ({ own: s.own.some((o) => o.id === p.id) ? s.own.map((o) => (o.id === p.id ? p : o)) : [...s.own, p] })),
      remove: (id) => set((s) => ({ own: s.own.filter((o) => o.id !== id), standard: s.standard === id ? null : s.standard })),
      setStandard: (standard) => set({ standard }),
    }),
    {
      name: 'buildkit/framing/presets/v1',
      partialize: (s) => ({ own: s.own, standard: s.standard }),
      // each is checked on its own, so one damaged preset does not take the others with it
      merge: (stored, current) => {
        const raw = (stored ?? {}) as { own?: unknown; standard?: unknown };
        const own = (Array.isArray(raw.own) ? raw.own : []).flatMap((p) => {
          try {
            return [readPreset(p)];
          } catch {
            return [];
          }
        });
        return { ...current, own, standard: typeof raw.standard === 'string' ? raw.standard : null };
      },
    },
  ),
);

/** An own preset by id, else the built-in one. */
export const presetById = (id: string): BuiltInId | OwnPreset | null =>
  usePresets.getState().own.find((p) => p.id === id) ?? presetFromId(id);

/** What a new project starts with: the chosen default, else a guess from the time zone and the languages of the browser. */
export function startPreset(): BuiltInId | OwnPreset {
  const { standard } = usePresets.getState();
  const languages = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
  return (standard != null ? presetById(standard) : null) ?? guessPreset(languages, Intl.DateTimeFormat().resolvedOptions().timeZone);
}

export const idOf = (p: BuiltInId | OwnPreset): string => (typeof p === 'string' ? p : p.id);
export const nameOf = (p: BuiltInId | OwnPreset, lang: 'en' | 'ru'): string => (typeof p === 'string' ? PRESETS[p].name[lang] : p.name);
