import { useDeferredValue, useMemo } from 'react';
import {
  computePlan,
  drawingExtent,
  drawingSnapGeometry,
  pilesOf,
  setoutPlan,
  solveDocument,
  suggestNext,
  type DocumentStatus,
  type Pile,
  type PileDesign,
  type Plan,
  type SetoutStep,
  type Suggestion,
} from './deps';
import type { FieldworkState } from './project';
import { useProject } from './store';

export interface DesignView {
  readonly doc: PileDesign;
  readonly piles: readonly Pile[];
  readonly status: DocumentStatus;
  /** Label of a point: its pile's label, or empty for a bare point. */
  readonly labelOf: (pointId: string) => string;
}

/** Remembers the last result: many components ask for the same calculation in one render. */
function once<A extends readonly unknown[], R>(calculate: (...args: A) => R): (...args: A) => R {
  let last: { args: A; result: R } | null = null;
  return (...args) => {
    if (!last || last.args.some((x, i) => x !== args[i])) last = { args, result: calculate(...args) };
    return last.result;
  };
}

const designView = once((doc: PileDesign): DesignView => {
  const { status } = solveDocument(doc);
  const piles = pilesOf(doc);
  const byPoint = new Map(piles.map((p) => [p.point, p.label]));
  return { doc, piles, status, labelOf: (id: string) => byPoint.get(id) ?? '' };
});

/** The plan with its solver status (conflicts, which points are fully determined). */
export const useDesign = (): DesignView => designView(useProject((s) => s.design.doc));

/** Background drawings of the design (container outlines …). */
export function useBackgrounds() {
  return useProject((s) => s.design.backgrounds);
}

/** Snap targets of the visible background drawings, and their extent for fitting views. */
export function useBackgroundGeometry() {
  const backgrounds = useBackgrounds();
  return useMemo(() => ({ reference: drawingSnapGeometry(backgrounds), extent: drawingExtent(backgrounds) }), [backgrounds]);
}

export interface FieldworkView {
  readonly piles: readonly Pile[];
  readonly plan: Plan;
  readonly next: Suggestion | null;
  /** How and in which order to set out the piles that are not measured. */
  readonly setout: readonly SetoutStep[];
}

const fieldworkView = once(
  (
    doc: PileDesign,
    measurements: FieldworkState['measurements'],
    tolerance: number,
    pinned: FieldworkState['pinned'],
    parametric: FieldworkState['parametric'],
  ): FieldworkView => {
    const piles = pilesOf(doc);
    const plan = computePlan({ piles, measurements, tolerance, pinned: new Set(pinned), parametric });
    return { piles, plan, next: suggestNext(plan, measurements), setout: setoutPlan(plan.derived, plan.measured, doc.constraints) };
  },
);

/** The field-work calculation for the current design and measurements. It may lag a keystroke behind while typing. */
export function useFieldwork(): FieldworkView {
  const doc = useProject((s) => s.design.doc);
  const fw = useProject((s) => s.fieldwork);
  const at = useDeferredValue(useMemo(() => ({ doc, fw }), [doc, fw]));
  return fieldworkView(at.doc, at.fw.measurements, at.fw.tolerance, at.fw.pinned, at.fw.parametric);
}

export const pileLabel = (piles: readonly { id: string; label: string }[], id: string): string =>
  piles.find((p) => p.id === id)?.label ?? '?';
