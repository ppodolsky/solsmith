import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { useProject } from '@/project/store';
import type { SawnStick, SawPlan } from '@buildkit/framing';

/** Projects whose ticks are kept, the last ones. */
const KEPT = 20;

interface DoneState {
  /** By project, the sticks that are sawn. On this device: whoever saws has the phone, and it is no change of the project. */
  readonly sawn: Readonly<Record<string, readonly string[]>>;
  toggle: (project: string, key: string) => void;
}
const useDone = create<DoneState>()(
  persist(
    (set) => ({
      sawn: {},
      toggle: (project, key) =>
        set(({ sawn }) => {
          const { [project]: mine = [], ...others } = sawn;
          const now = mine.includes(key) ? mine.filter((k) => k !== key) : [...mine, key];
          return { sawn: Object.fromEntries([...Object.entries(others).slice(1 - KEPT), [project, now]]) };
        }),
    }),
    { name: 'buildkit/sawn/v1', version: 1 },
  ),
);

/** What a tick is for: by shape and number, so that it does not stay when the project wants something else. */
export const doneKey = (s: SawnStick): string => `${s.ids.length} ${s.key}`;

export function useSawn(plans: readonly SawPlan[]) {
  const project = useProject((s) => s.id);
  const mine = useDone((s) => s.sawn[project]);
  const toggle = useDone((s) => s.toggle);
  const known = new Set(mine);
  const all = plans.flatMap((p) => p.sticks);
  const sum = (list: readonly SawnStick[]) => list.reduce((n, s) => n + s.ids.length, 0);
  return {
    isSawn: (s: SawnStick) => known.has(doneKey(s)),
    toggle: (s: SawnStick) => toggle(project, doneKey(s)),
    done: sum(all.filter((s) => known.has(doneKey(s)))),
    all: sum(all),
  };
}
