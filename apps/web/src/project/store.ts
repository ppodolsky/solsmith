import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { findMaterial, ownMaterials, type FramingModel, type Material } from '@buildkit/framing';
import type { Command, Json, Log } from '@buildkit/script';
import { uid } from '@/lib/id';
import { projectStorage } from '@/lib/storage';
import { parseProject } from '@/tools/drawing/model/parse';
import type { ViewState } from '@/tools/drawing/model/project';
import { act, newHistory, readWhole, type Whole } from './language';
import { firstProject, setAside } from './sessions';

/** The open project: an entry of the library, and how its drawing is looked at. */
export interface OpenProject extends Whole {
  readonly id: string;
  readonly view: ViewState;
}

interface ProjectStore extends OpenProject {
  /** Everything done to the project: undo and redo go along it. */
  readonly log: Log<Whole>;
  /** Another number when something large came or went in 3D, so that the view shows all of it. */
  readonly seen: number;
  /**
   * The one way to change a project: commands of its language. Gives back what they answer; throws a
   * `ScriptError` and changes nothing if one of them cannot be done. `join`: typed or dragged.
   */
  do(commands: readonly Command[], join?: boolean): readonly Json[];
  /** To a place in the log, 0 being before everything in it. */
  go(place: number): void;
  load(project: OpenProject): void;
  /** How it is looked at is not part of its history. */
  setView(patch: Partial<ViewState>): void;
}

export const PROJECT_KEY = 'buildkit/project/v1';
export const history = newHistory();

/** Typing and dragging go on in one step until there is a pause. */
const PAUSE = 1500; // ms
/** Histories longer than this are not stored: the browser gives a site only about 5 MB. */
const LOG_ROOM = 1_000_000; // characters

const landmarks = ({ items, groups }: FramingModel) =>
  [...groups.filter((g) => !g.plan), ...items.filter((i) => i.kind === 'box')].map((x) => x.id).join();
const wholeOf = ({ name, model, design, fieldwork }: Whole): Whole => ({ name, model, design, fieldwork });

/** What of the open project is stored to go on with it later. */
export const kept = (s: OpenProject & { readonly log: Log<Whole> }): object => ({
  id: s.id,
  view: s.view,
  ...wholeOf(s),
  ...(JSON.stringify(s.log).length < LOG_ROOM && { log: s.log }),
});

/** What was stored, checked like a file: a damaged project is set aside, not opened half. */
export function restored(stored: unknown): (OpenProject & { readonly log: Log<Whole> }) | null {
  if (!stored) return null;
  const raw = stored as Partial<ProjectStore>;
  try {
    const whole = readWhole(raw);
    const { view } = parseProject(raw)!;
    return { id: typeof raw.id === 'string' ? raw.id : uid('f'), view, ...whole, log: history.restore(raw.log, whole, readWhole) };
  } catch {
    setAside(PROJECT_KEY, stored);
    return null;
  }
}

let lastDone = 0;

export const useProject = create<ProjectStore>()(
  persist(
    (set, get) => {
      const arrive = (log: Log<Whole>, whole: Whole, quietly = false) =>
        set((s) => ({ ...whole, log, seen: quietly || landmarks(s.model) === landmarks(whole.model) ? s.seen : s.seen + 1 }));
      const first = firstProject();
      return {
        ...first,
        log: history.begin(wholeOf(first)),
        seen: 0,
        do: (commands, join = false) => {
          const now = Date.now();
          const { log, state, values } = history.do(get().log, commands, { join: join && now - lastDone < PAUSE });
          lastDone = join ? now : 0;
          // a copy was just put where it is seen
          const isCopy = commands.every((c) => c.do === 'copy');
          if (log !== get().log) arrive(log, state, isCopy);
          return values;
        },
        go: (place) => {
          const log = history.go(get().log, place);
          if (log.at !== get().log.at) arrive(log, history.at(log));
        },
        load: (p) => set((s) => ({ id: p.id, view: p.view, ...wholeOf(p), log: history.begin(wholeOf(p)), seen: s.seen + 1 })),
        setView: (patch) => set((s) => ({ view: { ...s.view, ...patch } })),
      };
    },
    {
      name: PROJECT_KEY,
      version: 1,
      storage: projectStorage(),
      partialize: (s) => kept(s),
      merge: (stored, current) => ({ ...current, ...restored(stored) }),
    },
  ),
);

/** Does one thing to the project; `typed`: goes on in the same step while it is being typed or dragged. */
export const doing = {
  now: (...said: Parameters<typeof act>): Json => useProject.getState().do([act(...said)])[0] ?? null,
  typed: (...said: Parameters<typeof act>): Json => useProject.getState().do([act(...said)], true)[0] ?? null,
};
export const undo = () => useProject.getState().go(useProject.getState().log.at - 1);
export const redo = () => useProject.getState().go(useProject.getState().log.at + 1);

/** Looks a material up among the project's own and every preset's. */
export const findIn = (model: Pick<FramingModel, 'preset' | 'customMaterials'>) => {
  const own = ownMaterials(model);
  return (id: string): Material | undefined => findMaterial(id, own);
};
export const find = (id: string) => findIn(useProject.getState().model)(id);
