import { useMemo, useState } from 'react';
import { changedByHand, changedInRecipe, type Group, type Recipe } from '@buildkit/framing';
import { useProject } from '@/project/store';

/** What was changed by hand in something that is made again: it stays unless somebody says otherwise. */
export interface KeptByHand {
  readonly count: number;
  readonly isKept: boolean;
  setKept: (isKept: boolean) => void;
  /** For the command. */
  readonly said: { readonly edits?: 'drop' };
}

export function useByHand(group: Group | undefined): KeptByHand {
  const model = useProject((s) => s.model);
  const count = useMemo(() => (group ? changedByHand(model, group.id) : 0), [model, group]);
  return useKept(count);
}
/** The same for what a generator made. */
export function useRecipeByHand(recipe: Recipe | undefined): KeptByHand {
  const model = useProject((s) => s.model);
  return useKept(useMemo(() => (recipe ? changedInRecipe(model, recipe) : 0), [model, recipe]));
}
function useKept(count: number): KeptByHand {
  const [isKept, setKept] = useState(true);
  return { count, isKept, setKept, said: count > 0 && !isKept ? { edits: 'drop' } : {} };
}
