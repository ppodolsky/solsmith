import { useMemo, useState } from 'react';
import { changedByHand, type Group } from '@buildkit/framing';
import { useProject } from '@/project/store';

/** What was changed by hand in something that is made again: it stays unless somebody says otherwise. */
export interface KeptByHand {
  readonly count: number;
  readonly isKept: boolean;
  setKept(isKept: boolean): void;
  /** For the command. */
  readonly said: { readonly edits?: 'drop' };
}

export function useByHand(group: Group | undefined): KeptByHand {
  const model = useProject((s) => s.model);
  const count = useMemo(() => (group ? changedByHand(model, group.id) : 0), [model, group]);
  const [isKept, setKept] = useState(true);
  return { count, isKept, setKept, said: count > 0 && !isKept ? { edits: 'drop' } : {} };
}
