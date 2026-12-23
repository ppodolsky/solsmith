import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { temporal } from 'zundo';
import {
  emptyModel,
  findMaterial,
  ownMaterials,
  readModel,
  withPreset,
  type BuiltInId,
  type FramingModel,
  type Generated,
  type Item,
  type Material,
  type OwnPreset,
  type Price,
  type TakeoffSettings,
} from '@buildkit/framing';
import { uid } from '@/lib/id';
import { startPreset } from './presets';

export interface FramingState {
  /** Entry in the project library. */
  readonly id: string;
  readonly name: string;
  readonly model: FramingModel;
}

interface FramingActions {
  rename(name: string): void;
  edit(change: (items: readonly Item[]) => readonly Item[]): void;
  /** For edits that touch more than the items. */
  change(f: (m: FramingModel) => FramingModel): void;
  /** Adds generated items; `replace` names a group they take the place of. */
  addGenerated(g: Generated, extra?: readonly Item[], replace?: string | null): void;
  /** Other standard sizes; `swap` also moves every part to the nearest size sold there. */
  setPreset(preset: BuiltInId | OwnPreset, swap: boolean): void;
  addMaterial(m: Material): void;
  setSettings(patch: Partial<TakeoffSettings>): void;
  /** Sets prices by key; null takes one away. */
  setPrices(prices: Readonly<Record<string, Price | null>>): void;
  load(state: FramingState): void;
}

export const FRAMING_KEY = 'buildkit/framing/v1';

/** Groups that no item belongs to any more are dropped; the link to a 2D drawing stays while there is anything. */
const prune = (m: FramingModel): FramingModel => {
  const used = new Set(m.items.map((i) => i.group));
  const keep = (g: FramingModel['groups'][number]) => used.has(g.id) || (!!g.plan && m.items.length > 0);
  return m.groups.every(keep) ? m : { ...m, groups: m.groups.filter(keep) };
};

export const useFraming = create<FramingState & FramingActions>()(
  persist(
    temporal(
      (set) => ({
        id: uid('f'),
        name: '',
        model: emptyModel(startPreset()),

        rename: (name) => set({ name }),
        edit: (change) => set((s) => ({ model: prune({ ...s.model, items: change(s.model.items) }) })),
        addGenerated: (g, extra = [], replace = null) =>
          set((s) => ({
            model: prune({
              ...s.model,
              items: [...s.model.items.filter((i) => !replace || i.group !== replace), ...extra, ...g.items],
              groups: [...s.model.groups.filter((x) => x.id !== g.group.id), g.group],
            }),
          })),
        change: (f) => set((s) => ({ model: prune(f(s.model)) })),
        setPreset: (preset, swap) => set((s) => ({ model: withPreset(s.model, preset, swap) })),
        addMaterial: (m) => set((s) => ({ model: { ...s.model, customMaterials: [...s.model.customMaterials, m] } })),
        setSettings: (patch) => set((s) => ({ model: { ...s.model, settings: { ...s.model.settings, ...patch } } })),
        setPrices: (patch) =>
          set((s) => {
            const all = Object.entries({ ...s.model.settings.prices, ...patch });
            const prices = Object.fromEntries(all.filter((e): e is [string, Price] => e[1] != null));
            return { model: { ...s.model, settings: { ...s.model.settings, prices } } };
          }),
        load: (state) => {
          set(state);
          useFraming.temporal.getState().clear();
        },
      }),
      { partialize: (s) => ({ model: s.model }), limit: 100, equality: (a, b) => a.model === b.model },
    ),
    {
      name: FRAMING_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ id: s.id, name: s.name, model: s.model }),
      // what was stored is checked like a file: a damaged model is set aside, not opened half
      merge: (stored, current) => {
        if (!stored) return current;
        const raw = stored as Partial<FramingState>;
        try {
          return {
            ...current,
            id: typeof raw.id === 'string' ? raw.id : current.id,
            name: typeof raw.name === 'string' ? raw.name : '',
            model: readModel(raw.model),
          };
        } catch {
          localStorage.setItem(`${FRAMING_KEY}/damaged`, JSON.stringify(stored));
          return current;
        }
      },
    },
  ),
);

/** Looks a material up among the project's own and every preset's. */
export const findIn = (model: Pick<FramingModel, 'preset' | 'customMaterials'>) => {
  const own = ownMaterials(model);
  return (id: string): Material | undefined => findMaterial(id, own);
};
export const find = (id: string) => findMaterial(id, ownMaterials(useFraming.getState().model));
