import { useState } from 'react';
import { sizeChanges, type BuiltInId, type OwnPreset, type SizeChange } from '@buildkit/framing';
import { doing, useProject } from '@/project/store';
import { drawWith, useEditor } from '../model/editor';

type Sizes = BuiltInId | OwnPreset;

function apply(to: Sizes, swap: boolean): void {
  doing.now('sizes', to, ...(swap ? [{ swap }] : []));
  useEditor.getState().patch(drawWith(to));
}

/** Gives the project other sizes, once it is said what happens to the parts it has. */
export function useSizeChoice() {
  const [asked, setAsked] = useState<{ readonly to: Sizes; readonly changes: readonly SizeChange[] } | null>(null);
  return {
    /** What has to be asked first. */
    asked,
    choose: (to: Sizes) => {
      const changes = sizeChanges(useProject.getState().model, to);
      if (changes.length) setAsked({ to, changes });
      else apply(to, false);
    },
    answer: (swap: boolean) => {
      if (asked) apply(asked.to, swap);
      setAsked(null);
    },
    leave: () => setAsked(null),
  };
}
