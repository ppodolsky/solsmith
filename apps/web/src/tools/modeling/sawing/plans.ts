import { sawPlans, type FramingModel, type PieceKind, type SawnStick, type SawPlan } from '@buildkit/framing';
import { findIn, useProject } from '@/project/store';
import { sawnOutOf } from '../assembly/fixed';
import { perModel, takeoffOf } from '../model/derived';
import { boughtOf } from '../model/protection';

/** How to saw what is bought for a project; pieces are called the same wherever they are shown. */
export const sawPlansOf = perModel((m: FramingModel): readonly SawPlan[] => {
  const { model, find } = m.protect ? boughtOf(m) : { model: m, find: findIn(m) };
  return sawPlans(model, find, takeoffOf(m).sticks, sawnOutOf(m));
});
export const useSawPlans = (): readonly SawPlan[] => sawPlansOf(useProject((s) => s.model));

/** What kind of piece some sticks are; null when they are not all of one. */
export function useKindOf(ids: readonly string[]): PieceKind | null {
  const plans = useSawPlans();
  const [first] = ids;
  const kind = plans.flatMap((p) => p.kinds).find((k) => first !== undefined && k.flips.has(first));
  return kind && ids.every((id) => kind.flips.has(id)) ? kind : null;
}

/** Whether a piece is long enough on the screen of a phone for its mark; if one is not, all are written under the bar. */
export const hasRoom = (p: SawnStick['pieces'][number], longest: number) => p.length / longest > 0.06;
export const isLabelled = (s: SawnStick, longest: number): boolean => s.pieces.every((p) => hasRoom(p, longest));
