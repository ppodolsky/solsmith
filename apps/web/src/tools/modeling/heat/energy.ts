import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { bestTogether, BUILDING, improvementsOf, settled, type Bundle, type Change, type Goal, type Improvement } from '@buildkit/framing';
import type { Command, Work } from '@buildkit/script';
import { inTurns } from '@/lib/turns';
import { fmt } from '@/lib/format';
import { find, useProject } from '@/project/store';
import { useUnits } from '../model/derived';

/** Typing goes on for a moment before all is worked out again. */
const PAUSE = 500; // ms

/** Something long about the project as it is; undefined until it is there. */
function useWork<T>(key: string, work: () => Work<T>): T | undefined {
  const model = useProject((s) => s.model);
  const [found, setFound] = useState<{ readonly model: unknown; readonly key: string; readonly value: T } | null>(null);
  useEffect(() => {
    let isOver = false;
    const timer = setTimeout(() => {
      void inTurns(work(), () => isOver).then((value) => {
        if (!isOver) setFound({ model, key, value: value as T });
      });
    }, PAUSE);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` and the model say all that matters
  }, [model, key]);
  return found?.model === model && found.key === key ? found.value : undefined;
}
const project = () => {
  const { name, model } = useProject.getState();
  return { name, model };
};
export const useImprovements = (house: string): readonly Improvement[] | undefined =>
  useWork(house, () => improvementsOf(project(), house, BUILDING));
export const useBundle = (house: string, goal: Goal): Bundle | null | undefined =>
  useWork(JSON.stringify([house, goal]), () => bestTogether(project(), house, BUILDING, goal));

/** Does it as one step of the history, with sizes that are too weak for it worked out again. */
export function useImprove(): { readonly isBusy: boolean; improve: (commands: readonly Command[]) => void } {
  const model = useProject((s) => s.model);
  const { t } = useTranslation('heat');
  const [busy, setBusy] = useState<unknown>(null);
  const improve = (commands: readonly Command[]) => {
    setBusy(model);
    const isOver = () => useProject.getState().model !== model;
    // a loop is called what the page calls it
    const named = commands.map((c) => (c.do === 'loop' ? { ...c, args: [{ ...(c.args[0] as object), name: t('ground.title') }] } : c));
    void inTurns(settled(project(), named), isOver).then((all) => {
      if (all && !isOver()) useProject.getState().do(all);
      setBusy(null);
    });
  };
  return { isBusy: busy === model, improve };
}

/** "Walls: 50 mm more insulation". */
export function useChangeName(): (c: Change) => string {
  const { t } = useTranslation('heat');
  const units = useUnits();
  return (c) => {
    switch (c.part) {
      case 'window':
      case 'door': {
        const m = find(c.material);
        return `${t(`part.${c.part}`)}: ${m ? units.name(m) : c.material}`;
      }
      case 'leaks':
        return t('better.leaks', { value: fmt(c.leak, 1) });
      case 'air':
        return t('better.recuperator');
      case 'source':
        return t('better.source', { name: t(`source.kinds.${c.source}`) });
      default:
        return t('better.layer', { part: t(`part.${c.part}`), value: units.thick(c.more) });
    }
  };
}
