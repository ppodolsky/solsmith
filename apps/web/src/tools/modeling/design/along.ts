import { useEffect, useState } from 'react';
import { settled, type Choice, type Cost, type Design, type FramingModel } from '@buildkit/framing';
import type { Command } from '@buildkit/script';
import { inTurns } from '@/lib/turns';
import { useProject } from '@/project/store';
import { costsOf } from '../loads/mending';
import type { WorkedOut } from './worked';

/** What has to be made stronger together with something new that leans on it. */
export interface Along {
  /** All there is to do, with what makes the new thing itself. */
  readonly commands: readonly Command[];
  /** Groups that change. */
  readonly ids: readonly string[];
  /** What that costs on top. */
  readonly more: Cost;
}
interface Found {
  readonly key: string;
  readonly model: FramingModel;
  readonly along: Along | null;
}

/** It holds by itself, and is only too much for what is there already. */
const isTooHeavy = ({ problems }: Pick<Design<Choice>, 'problems'>): boolean => {
  const open = problems.filter((p) => p.code !== 'joint');
  return open.length > 0 && open.every((p) => p.code === 'part' && !p.isOwn);
};

/**
 * When something is too heavy for what it leans on, that is worked out again with it: a terrace on the
 * posts of a roof makes the piles of that longer. Null when there is no need, or when that does not help.
 */
export function useAlong(
  commands: readonly Command[],
  { best }: WorkedOut<unknown>,
): { readonly isWorking: boolean; readonly along: Along | null } {
  const model = useProject((s) => s.model);
  const [found, setFound] = useState<Found | null>(null);
  const key = best && isTooHeavy(best) ? JSON.stringify(commands) : null;
  useEffect(() => {
    if (!key) return;
    let isOver = false;
    const look = async () => {
      const { name } = useProject.getState();
      const all = await inTurns(settled({ name, model }, commands), () => isOver);
      if (!all || isOver) return;
      const isHelped = all.isSound && all.made.length > 0;
      const { before, after } = costsOf(model, all);
      const more = { ...after, total: after.total - before };
      setFound({ key, model, along: isHelped ? { commands: all.commands, ids: all.made.map((m) => m.id), more } : null });
    };
    void look();
    return () => {
      isOver = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` says what the commands are
  }, [key, model]);
  const now = key && found?.key === key && found.model === model ? found : null;
  return { isWorking: !!key && !now, along: now?.along ?? null };
}
