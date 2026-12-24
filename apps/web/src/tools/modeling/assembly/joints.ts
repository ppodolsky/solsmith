import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  fastenerSize,
  guideOf,
  jointsOf,
  jointsUnder,
  marksOf,
  type Fixed,
  type Fixing,
  type JointKind,
  type JointRow,
  type JointSpec,
} from '@buildkit/framing';
import { doing, findIn, useProject } from '@/project/store';
import { judgedOf } from '../loads/site';
import { perModel, useUnits } from '../model/derived';
import { sawPlansOf } from '../sawing/plans';

/** What fastens the sticks to each other, joint by joint; roofs are judged first, so that joints hold what pulls at them. */
export const fixedOf = perModel((m): readonly Fixed[] => jointsUnder(m, findIn(m), judgedOf(m)));
export const useFixed = (): readonly Fixed[] => fixedOf(useProject((s) => s.model));

/** The steps of building the project. */
const guided = perModel((m) => guideOf(m, findIn(m), fixedOf(m), marksOf(sawPlansOf(m))));
export const useGuide = () => guided(useProject((s) => s.model));

/** Whether there is steel among the joints: it is made by a drawing, not by this guide. */
export function useHasSteelJoints(): boolean {
  const model = useProject((s) => s.model);
  return useMemo(() => jointsOf(model, findIn(model)).some((j) => j.kind === 'steel'), [model]);
}

/** One row of joints and no other: those of a kind may differ in the length of their screws. */
export const rowKey = (r: JointRow): string => `${r.kind} ${r.joints[0]!.joint.id}`;

/** Changes how all joints of a kind are made; `null` makes them as usual again. */
export function setJoint(kind: JointKind, spec: JointSpec | null): void {
  doing.typed('joint', kind, spec);
}

/** What fastens a joint, in words: "2 screws 8×280". */
export function useFixingWords(): (f: Fixing) => string {
  const { t } = useTranslation('assembly');
  const u = useUnits();
  return (f) => {
    const size = fastenerSize(f.by, f, u.units);
    if (f.every && (f.by === 'screws' || f.by === 'nails')) return t(`joints.every.${f.by}`, { size, every: u.len(f.every) });
    return t(`joints.${f.by}`, { count: f.count, size });
  };
}
