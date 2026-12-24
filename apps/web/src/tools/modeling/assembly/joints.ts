import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  connectorOf,
  fastenerSize,
  guideOf,
  jointsOf,
  jointsUnder,
  JointTrial,
  type Cut,
  type Fixed,
  type Fixing,
  type JointKind,
  type JointRow,
  type JointWays,
  type JointSpec,
} from '@buildkit/framing';
import { doing, findIn, useProject } from '@/project/store';
import { judgedOf } from '../loads/site';
import { perModel, useMaterialLanguage, useUnits } from '../model/derived';

/** What fastens the sticks to each other, joint by joint; roofs are judged first, so that joints hold what pulls at them. */
export const fixedOf = perModel((m): readonly Fixed[] => jointsUnder(m, findIn(m), judgedOf(m)));
export const useFixed = (): readonly Fixed[] => fixedOf(useProject((s) => s.model));

/** The steps of building the project. */
const guided = perModel((m) => guideOf(m, findIn(m), fixedOf(m)));
export const useGuide = () => guided(useProject((s) => s.model));

/** Whether there is steel among the joints: it is made by a drawing, not by this guide. */
export function useHasSteelJoints(): boolean {
  const model = useProject((s) => s.model);
  return useMemo(() => jointsOf(model, findIn(model)).some((j) => j.kind === 'steel'), [model]);
}

/** Ways to make the joints, tried on this project. */
const trialOf = perModel((m) => new JointTrial(m, findIn(m), judgedOf(m)));
export function useWays(kind: JointKind): JointWays | null {
  const model = useProject((s) => s.model);
  return useMemo(() => trialOf(model).ways(kind), [model, kind]);
}
/** Kinds of joints that something better is known for. */
export const betterIn = perModel((m): readonly JointKind[] => {
  const trial = trialOf(m);
  return trial.kinds.filter((k) => trial.ways(k)?.isBetter);
});
/** Makes all of them the best way, in one step of the history. */
export function joinBest(): void {
  doing.now('join', 'all');
}

/** The deepest of what is sawn for some joints. */
export const deepest = (joints: readonly Fixed[]): Cut | null =>
  joints.flatMap((f) => f.cut ?? []).reduce<Cut | null>((p, q) => (!p || q.deep > p.deep ? q : p), null);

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
  const lang = useMaterialLanguage();
  return (f) => {
    const part = connectorOf(f.part);
    if (part) return `${f.count > 1 ? `${f.count} × ` : ''}${part.name[lang]}`;
    const size = fastenerSize(f.by === 'block' ? 'bolts' : f.by, f, u.units);
    if (f.every && (f.by === 'screws' || f.by === 'nails')) return t(`joints.every.${f.by}`, { size, every: u.len(f.every) });
    return t(`joints.${f.by as Exclude<Fixing['by'], 'connector'>}`, { count: f.count, size });
  };
}
