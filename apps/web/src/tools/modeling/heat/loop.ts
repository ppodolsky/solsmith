import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fitLoop,
  groundOfSoil,
  LOOP_KINDS,
  loopOf,
  pumpHouse,
  usualLoop,
  type GroundHeat,
  type HeatReport,
  type LoopKind,
} from '@buildkit/framing';
import { doing, find, useProject } from '@/project/store';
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
    return LOOP_KINDS.map((kind) => ({ ...fitLoop(kind, pipe, ground, pumpHouse(r), r.plan), kind }));
  }, [model, r]);
}

/** Makes the loop that is there as long as the house needs. */
export function useRefit(): (g: Pick<GroundHeat, 'loop'>) => void {
  const { t } = useTranslation('heat');
  const loop = loopOf(useProject((s) => s.model));
  return (g) => doing.now('loop', { kind: g.loop.kind, name: loop?.name ?? t('ground.title') });
}
