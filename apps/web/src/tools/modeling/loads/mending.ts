import { useEffect, useState } from 'react';
import {
  costOf,
  FREE,
  hasLoads,
  isMended,
  mended,
  takeoff,
  type Cost,
  type FramingModel,
  type Item,
  type Mending,
  type Verdict,
} from '@buildkit/framing';
import { inTurns } from '@/lib/turns';
import { findIn, useProject } from '@/project/store';
import { autoOf } from '../design/worked';

/** Things made as a whole that have some of these parts, and sizes that can be worked out. */
export function makersOf(model: FramingModel, ids: ReadonlySet<string>): readonly string[] {
  const groups = new Set(model.items.flatMap((i) => (i.group && ids.has(i.id) ? [i.group] : [])));
  return model.groups.filter((g) => groups.has(g.id) && g.made && FREE[g.made.by].length > 0).map((g) => g.id);
}
/** What has to be made again for a verdict to turn; walls against wind and containers have no sizes to choose. */
export const failing = (model: FramingModel, v: Verdict): readonly string[] =>
  makersOf(model, new Set(v.parts.filter((p) => p.use > 1 && p.kind !== 'wall' && p.kind !== 'box').map((p) => p.id)));

export type MendState = 'idle' | 'working' | 'cannot';
/** Makes things hold in the cheapest way, as one step of the history; nothing is changed when that does not help. */
export function useMend(ids: readonly string[]): { readonly state: MendState; readonly left: Mending | null; mend: () => void } {
  const model = useProject((s) => s.model);
  const [done, setDone] = useState<{ readonly model: FramingModel; readonly state: MendState; readonly left: Mending | null } | null>(null);
  const now = done?.model === model ? done : null;
  const mend = () => {
    const { name } = useProject.getState();
    const isOver = () => useProject.getState().model !== model;
    setDone({ model, state: 'working', left: null });
    void inTurns(mended({ name, model }, ids), isOver).then((mending) => {
      if (!mending || isOver()) return;
      if (isMended(mending)) useProject.getState().do(mending.commands);
      else setDone({ model, state: 'cannot', left: mending });
    });
  };
  return { state: now?.state ?? 'idle', left: now?.left ?? null, mend };
}

/** What things came to before they were made again, and after; both without what their joints take, which is only known for the new ones. */
export function costsOf(model: FramingModel, { made }: Mending): { readonly before: number; readonly after: Cost } {
  const find = findIn(model);
  const cost = (items: readonly Item[]) => costOf(takeoff({ items, settings: model.settings, preset: model.preset }, find), model, find);
  const sum = (list: readonly Cost[]) => list.reduce((s, c) => s + c.total, 0);
  const after = made.map(({ design }) => cost(design.items));
  return { before: sum(made.map(({ id }) => cost(model.items.filter((i) => i.group === id)))), after: { ...after[0]!, total: sum(after) } };
}

/** Typing of a site goes on for a moment. */
const PAUSE = 600; // ms
/** What is not worth a word, as a share of the cost. */
const LITTLE = 0.1;

/**
 * How much less would do for the loads there are now, for what was worked out for others before; null
 * when it is not much. What people chose themselves is theirs.
 */
export function useCheaper(ids: ReadonlySet<string>, isWanted: boolean): { readonly less: Cost; readonly mending: Mending } | null {
  const model = useProject((s) => s.model);
  const [found, setFound] = useState<{ readonly model: FramingModel; readonly less: Cost; readonly mending: Mending } | null>(null);
  const makers = isWanted && hasLoads(model) ? makersOf(model, ids).filter((id) => autoOf(model.groups.find((g) => g.id === id)?.made).length) : []; // prettier-ignore
  const key = makers.join();
  useEffect(() => {
    if (!key) return;
    let isOver = false;
    const look = async () => {
      const mending = await inTurns(mended({ name: '', model }, key.split(',')), () => isOver);
      if (!mending || isOver || !isMended(mending)) return;
      const { before, after } = costsOf(model, mending);
      const less = before - after.total;
      if (less > LITTLE * before) setFound({ model, mending, less: { ...after, total: less } });
    };
    const timer = setTimeout(() => void look(), PAUSE);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
  }, [key, model]);
  return found?.model === model ? found : null;
}
