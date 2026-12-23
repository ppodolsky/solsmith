import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  act,
  emptyModel,
  findMaterial,
  ownMaterials,
  projectHistory,
  readModel,
  readProject,
  type FramingModel,
  type Material,
  type Project,
} from '@buildkit/framing';
import type { Command, Json, Log } from '@buildkit/script';
import { uid } from '@/lib/id';
import { projectStorage } from '@/lib/storage';
import { startPreset } from './presets';

export interface FramingState {
  /** Entry in the project library. */
  readonly id: string;
  readonly name: string;
  readonly model: FramingModel;
}

interface FramingStore extends FramingState {
  /** Everything done to the project: undo and redo go along it. */
  readonly log: Log<Project>;
  /** Another number when something large came or went, so that the view shows all of it. */
  readonly seen: number;
  /**
   * The one way to change a project: commands of its language. Gives back what they answer; throws a
   * `ScriptError` and changes nothing if one of them cannot be done. `join`: typed or dragged.
   */
  do(commands: readonly Command[], join?: boolean): readonly Json[];
  /** To a place in the log, 0 being before everything in it. */
  go(place: number): void;
  load(state: FramingState): void;
}

export const FRAMING_KEY = 'buildkit/framing/v1';
export const history = projectHistory();

/** Typing and dragging go on in one step until there is a pause. */
const PAUSE = 1500; // ms
/** Histories longer than this are not stored: the browser gives a site only about 5 MB. */
const LOG_ROOM = 1_000_000; // characters

const landmarks = ({ items, groups }: FramingModel) => [...groups, ...items.filter((i) => i.kind === 'box')].map((x) => x.id).join();

/** What of a project is stored to go on with it later. */
export const kept = ({ id, name, model, log }: FramingState & { readonly log: Log<Project> }): object => ({
  id,
  name,
  model,
  ...(JSON.stringify(log).length < LOG_ROOM && { log }),
});

/** What was stored, checked like a file: a damaged model is set aside, not opened half. */
export function restored(stored: unknown): (Partial<FramingState> & { readonly log?: Log<Project> }) | null {
  if (!stored) return null;
  const raw = stored as Partial<FramingStore>;
  try {
    const project = { name: typeof raw.name === 'string' ? raw.name : '', model: readModel(raw.model) };
    return { ...(typeof raw.id === 'string' && { id: raw.id }), ...project, log: history.restore(raw.log, project, readProject) };
  } catch {
    localStorage.setItem(`${FRAMING_KEY}/damaged`, JSON.stringify(stored));
    return null;
  }
}

let lastDone = 0;

export const useFraming = create<FramingStore>()(
  persist(
    (set, get) => {
      const arrive = (log: Log<Project>, { name, model }: Project, quietly = false) =>
        set((s) => ({ log, name, model, seen: quietly || landmarks(s.model) === landmarks(model) ? s.seen : s.seen + 1 }));
      const start = { name: '', model: emptyModel(startPreset()) };
      return {
        id: uid('f'),
        ...start,
        log: history.begin(start),
        seen: 0,
        do: (commands, join = false) => {
          const now = Date.now();
          const { log, state, values } = history.do(get().log, commands, { join: join && now - lastDone < PAUSE });
          lastDone = join ? now : 0;
          // a copy was just put where it is seen
          if (log !== get().log) arrive(log, state, commands.every((c) => c.do === 'copy')); // prettier-ignore
          return values;
        },
        go: (place) => {
          const log = history.go(get().log, place);
          if (log.at !== get().log.at) arrive(log, history.at(log));
        },
        load: ({ id, name, model }) => set((s) => ({ id, name, model, log: history.begin({ name, model }), seen: s.seen + 1 })),
      };
    },
    {
      name: FRAMING_KEY,
      version: 1,
      storage: projectStorage(),
      partialize: (s) => kept(s),
      merge: (stored, current) => ({ ...current, ...restored(stored) }),
    },
  ),
);

/** Does one thing to the project; `typed`: goes on in the same step while it is being typed. */
export const doing = {
  now: (...said: Parameters<typeof act>): Json => useFraming.getState().do([act(...said)])[0] ?? null,
  typed: (...said: Parameters<typeof act>): Json => useFraming.getState().do([act(...said)], true)[0] ?? null,
};
export const undo = () => useFraming.getState().go(useFraming.getState().log.at - 1);
export const redo = () => useFraming.getState().go(useFraming.getState().log.at + 1);

/** Looks a material up among the project's own and every preset's. */
export const findIn = (model: Pick<FramingModel, 'preset' | 'customMaterials'>) => {
  const own = ownMaterials(model);
  return (id: string): Material | undefined => findMaterial(id, own);
};
export const find = (id: string) => findMaterial(id, ownMaterials(useFraming.getState().model));
