import { useEffect, useMemo, useState } from 'react';
import { inches } from '@buildkit/geometry/units';
import { pullsOf, type Pulled } from '@buildkit/framing';
import { ScriptError } from '@buildkit/script';
import { misfit } from '@/i18n/presets';
import { runOnProject } from '@/project/assistant';
import { useProject } from '@/project/store';
import type { GuideLine } from '@/stage/Stage';
import { useEditor } from '../model/editor';

/** From one step to the next while something is pulled. */
export const STEP = { mm: 50, ftin: inches(2) } as const;

interface Pulling {
  readonly name: string;
  readonly value: number;
  /** It is being made. */
  readonly isDone?: boolean;
}

export interface Grips {
  readonly pulled: Pulled | null;
  readonly now: Pulling | null;
  pull: (now: Pulling | null) => void;
  /** Makes it again with the length it was pulled to. */
  done: (name: string, value: number) => void;
  readonly guides: readonly GuideLine[];
}

/** What can be pulled at of what is selected, and how it looks while somebody does. */
export function useGrips(): Grips {
  const model = useProject((s) => s.model);
  const { tool, selection } = useEditor();
  const [now, pull] = useState<Pulling | null>(null);
  const pulled = useMemo(() => (tool === 'select' ? pullsOf(model, selection) : null), [model, selection, tool]);
  const by = pulled?.pulls.find((p) => p.name === now?.name);
  const guides = useMemo(
    () => (by && now ? by.outline(now.value).map(([from, to]): GuideLine => ({ from, to, color: '--draw-select' })) : []),
    [by, now],
  );
  useEffect(() => pull(null), [pulled]);
  const done = async (name: string, value: number) => {
    if (!pulled || value === pulled.pulls.find((p) => p.name === name)?.value) {
      pull(null);
      return;
    }
    pull({ name, value, isDone: true });
    const { patch } = useEditor.getState();
    try {
      const { answer } = await runOnProject(`remake(${JSON.stringify(pulled.id)}, ${JSON.stringify({ [name]: value })})`);
      const { notes, things } = answer as { notes?: ReturnType<typeof useEditor.getState>['notes']; things?: readonly string[] };
      const { items } = useProject.getState().model;
      // all of it stays selected, however many pieces there are now
      useEditor.getState().select(things ?? items.filter((i) => i.group === pulled.id).map((i) => i.id));
      patch({ notes: notes ?? [], message: null });
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      patch({ message: misfit(e.message) });
    } finally {
      pull(null);
    }
  };
  return { pulled, now, pull, done: (name, value) => void done(name, value), guides };
}
