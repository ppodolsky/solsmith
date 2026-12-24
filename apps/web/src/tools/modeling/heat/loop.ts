import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  act,
  difference,
  fitLoop,
  groundHeat,
  groundOfSoil,
  LOOP_KINDS,
  loopOf,
  presetOf,
  pumpHouse,
  roundLoop,
  usualLoop,
  type GroundHeat,
  type HeatReport,
  type LoopKind,
  type LoopSpec,
} from '@buildkit/framing';
import type { Command } from '@buildkit/script';
import { find, history, useProject } from '@/project/store';
import { useUnits } from '../model/derived';

/** "2 × 100 m", or "1,480 m of pipe, 37 m × 40 m". */
export function useLoopSize(): (g: Pick<GroundHeat, 'loop' | 'metres'>) => string {
  const { t } = useTranslation('heat');
  const u = useUnits();
  return ({ loop: l, metres }) => {
    if (l.kind === 'holes') return t('ground.size.holes', { n: String(l.holes), deep: u.run(l.deep / 1000) });
    const [length, width] = u.pair('run', l.length / 1000, l.width / 1000);
    return t('ground.size.field', { metres: u.run(metres), length, width });
  };
}

/** The smallest loop of each kind that does for a house. */
export function useFits(r: HeatReport): readonly (GroundHeat & { readonly kind: LoopKind })[] {
  const model = useProject((s) => s.model);
  return useMemo(() => {
    const pipe = find(usualLoop(model).pipe);
    if (pipe?.kind !== 'stick') return [];
    const ground = groundOfSoil(model.site?.soil);
    const house = pumpHouse(r);
    const { units } = presetOf(model.preset);
    return LOOP_KINDS.map((kind) => {
      const { loop } = fitLoop(kind, pipe, ground, house, r.plan);
      return { ...groundHeat(roundLoop(loop, units), pipe, ground, house, r.plan), kind };
    });
  }, [model, r]);
}

/** Makes the loop that is there as long as the house needs. */
export function useRefit(): (g: Pick<GroundHeat, 'loop'>) => void {
  const { t } = useTranslation('heat');
  const loop = loopOf(useProject((s) => s.model));
  return (g) => useProject.getState().do([loopCommand(g.loop.kind, loop?.name ?? t('ground.title'))]);
}

/** What the command makes when only the kind is said: as long as the house needs. */
export function usualLoopOf(kind: LoopKind): LoopSpec {
  const { state } = history.do(useProject.getState().log, [act('loop', { kind })]);
  return loopOf(state.model)!.made.with as unknown as LoopSpec;
}
/** The same in sizes round in the units of the project. */
export const offeredLoop = (kind: LoopKind): LoopSpec => roundLoop(usualLoopOf(kind), presetOf(useProject.getState().model.preset).units);
export const loopCommand = (kind: LoopKind, name: string): Command =>
  act('loop', { kind, name, ...difference(usualLoopOf(kind), offeredLoop(kind)) });
