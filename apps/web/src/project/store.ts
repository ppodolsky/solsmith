import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { findMaterial, ownMaterials, versionOf, WORLD_VERSION, type FramingModel, type Material } from '@buildkit/framing';
import { ScriptError, type Command, type Json, type Log } from '@buildkit/script';
import { uid } from '@/lib/id';
import { sessionStorageOf } from '@/lib/storage';
import { parseProject } from '@/tools/drawing/model/parse';
import type { ViewState } from '@/tools/drawing/model/project';
import { act, isSound, newHistory, readHistory, readWhole, type Whole } from './language';
import { firstProject, setAside } from './sessions';

/** The open project: an entry of the library, and how its drawing is looked at. */
export interface OpenProject extends Whole {
  readonly id: string;
  readonly view: ViewState;
  /** Date of the library's version it comes from; 0 when it has none. */
  readonly from: number;
  /** Something was done to it since that version. */
  readonly edited: boolean;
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
  do: (commands: readonly Command[], join?: boolean) => readonly Json[];
  /** To a place in the log, 0 being before everything in it. */
  go: (place: number) => void;
  load: (project: OpenProject) => void;
  /** How it is looked at is not part of its history. */
  setView: (patch: Partial<ViewState>) => void;
  /** The library has it as it is, in the version of this date. */
  saved: (from: number) => void;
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

type Session = OpenProject & { readonly log: Log<Whole> };
/** What of the open project is stored to go on with it later. */
export const kept = (s: Session): object => ({ ...light(s), ...(JSON.stringify(s.log).length < LOG_ROOM && { log: s.log }) });
const light = (s: Session) => ({ solsmith: WORLD_VERSION, id: s.id, from: s.from, edited: s.edited, view: s.view, ...wholeOf(s) });
/** With less in it: without its history, or, once the library has it, only which one it is. */
const lighter = (s: object): object[] => {
  const { log: _, ...rest } = s as ReturnType<typeof light> & { log?: unknown };
  return [rest, ...(rest.edited ? [] : [{ id: rest.id, inLibrary: true }])];
};

/** What was stored, checked like a file: a damaged project is set aside, not opened half. */
export function restored(stored: unknown): Partial<Session> | null {
  if (!stored) return null;
  const raw = stored as Partial<ProjectStore> & { readonly inLibrary?: boolean };
  // the library puts the rest of it in place
  if (raw.inLibrary && raw.id) return { id: raw.id, from: 0, edited: false };
  try {
    const version = versionOf(raw);
    const whole = readWhole(raw, version);
    const { view } = parseProject(raw)!;
    const id = typeof raw.id === 'string' ? raw.id : uid('f');
    return { id, from: raw.from ?? 0, edited: raw.edited !== false, view, ...whole, log: readHistory(history, raw.log, whole, version) };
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
        set((s) => ({ ...whole, log, edited: true, seen: quietly || landmarks(s.model) === landmarks(whole.model) ? s.seen : s.seen + 1 }));
      const first = firstProject();
      return {
        ...first,
        log: history.begin(wholeOf(first)),
        seen: 0,
        do: (commands, join = false) => {
          const now = Date.now();
          const { log, state, values } = history.do(get().log, commands, { join: join && now - lastDone < PAUSE });
          // it has to be possible to open it again
          if (log !== get().log && !isSound(state)) throw new ScriptError('a number in it is out of range');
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
        load: (p) =>
          set((s) => ({
            id: p.id,
            from: p.from,
            edited: p.edited,
            view: p.view,
            ...wholeOf(p),
            log: history.begin(wholeOf(p)),
            seen: s.seen + 1,
          })),
        setView: (patch) => set((s) => ({ view: { ...s.view, ...patch } })),
        saved: (from) => (get().from !== from || get().edited) && set({ from, edited: false }),
      };
    },
    {
      name: PROJECT_KEY,
      version: 1,
      storage: sessionStorageOf(lighter),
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
