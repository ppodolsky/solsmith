import { NEW_POINT } from '@/project/drawing';
import { act } from '@/project/language';
import { doing, useProject } from '@/project/store';
import type { ConstraintDraft, Corner, Measurement, ParametricMode, PileElement, Removal, BackgroundDrawing, Vec2 } from './deps';
import type { DesignState, ViewState } from './project';
import type { TemplateContent } from './templates';

/** What is done by hand in the drawing and in field work, as commands. */

const at = ({ x, y }: Vec2) => [x, y];
/** A corner in the words of a command: a point there is, a place, or a place with what ties it down. */
const corner = ({ at: p, point, infer }: Corner) => point ?? (infer ? { at: at(p), ties: infer(NEW_POINT) } : at(p));
/** Fields that were cleared are said as null. */
const cleared = (patch: object) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, (v as unknown) ?? null]));

export const drawing = {
  /** Puts a preset in place of the drawing; `defaults`: the sizes to go on with. */
  startFrom: (content: TemplateContent, defaults: DesignState['defaults']) => void doing.now('usePreset', content, defaults),
  /** Adds a preset next to what is there (to the right). */
  addPreset: (content: TemplateContent, defaults: DesignState['defaults']) =>
    void useProject.getState().do([act('addPreset', content), act('defaults', defaults)]),
  updateBackground: (id: string, patch: Partial<Omit<BackgroundDrawing, 'id' | 'shapes'>>) => void doing.typed('setBackground', id, patch),
  removeBackground: (id: string) => void doing.now('removeBackground', id),
  setDefaults: (patch: Partial<DesignState['defaults']>) => void doing.typed('defaults', patch),

  /** A new point (bare, or with a pile on it) plus auto-constraints from snapping; gives the point. */
  place(kind: 'point' | 'pile', p: Vec2, infer?: Corner['infer'], setout: PileElement['setout'] = 'measure'): string {
    const where = corner({ at: p, infer });
    if (kind === 'point') return doing.now('point', where) as string;
    return (doing.now('pile', where, ...(setout === 'derive' ? [setout] : [])) as { point: string }).point;
  },
  addLine: (a: string, b: string, construction = false) => doing.now('line', a, b, ...(construction ? [{ construction }] : [])) as string,
  updateLine: (id: string, patch: { construction: boolean }) => void doing.now('setLine', id, patch),
  /** A rectangle between two corners; its points, or null when it has no size. */
  addRectangle: (from: Corner, to: Corner) => doing.now('rectangle', corner(from), corner(to)) as string[] | null,
  /** A circle around an existing or new point; gives the point. */
  addCircle: (centre: Corner, r: number) => doing.now('circle', corner(centre), r) as string,
  addText: (where: Corner, text: string, height: number) => doing.now('label', corner(where), text, height) as string,
  /** Changes a circle or a text. */
  updateElement: (id: string, patch: { r?: number; construction?: boolean; label?: string; height?: number }) =>
    void doing.typed('setShape', id, cleared(patch)),
  /** Puts a pile on an existing bare point. */
  addPileOn: (point: string) => (doing.now('pile', point) as { id: string }).id,
  updatePile: (id: string, patch: Partial<Pick<PileElement, 'label' | 'setout' | 'head' | 'diameter' | 'depth' | 'above' | 'model'>>) =>
    void doing.typed('setPile', id, cleared(patch)),
  movePoint: (id: string, to: Vec2) => void doing.typed('drag', id, at(to)),
  setPointPosition: (id: string, to: Vec2) => void doing.typed('putAt', id, at(to)),
  addConstraints: (drafts: readonly ConstraintDraft[]) => doing.now('relate', drafts) as unknown as { added: string[]; redundant: number },
  updateConstraint: (id: string, patch: Record<string, unknown>) => void doing.typed('setRelation', id, patch),
  remove: (r: Removal) => void doing.now('erase', r),

  addMeasurement: (a: string, b: string) => doing.now('measure', a, b) as string,
  updateMeasurement: (id: string, patch: Partial<Omit<Measurement, 'id'>>) => void doing.typed('setMeasurement', id, cleared(patch)),
  deleteMeasurement: (id: string) => void doing.now('removeMeasurement', id),
  togglePin: (id: string) => void doing.now('pin', id),
  /** Ticks a pile as moved on site (or not). The plan stays, so the others can be moved by it too. */
  toggleMoved: (id: string) => void doing.now('moved', id),
  /** All ticked piles are in place: their readings become "to re-measure" (old values kept for reference). */
  startRemeasuring: () => void doing.now('remeasure'),
  setTolerance: (tolerance: number) => void doing.typed('fieldwork', { tolerance }),
  setParametric: (parametric: ParametricMode) => void doing.now('fieldwork', { parametric }),
  /** For trying things out: readings equal to the design, or to a randomly mis-set field. */
  fillDesignReadings: () => void doing.now('readAsDrawn'),
  fillDemoReadings: () => void doing.now('readScattered', Date.now() % 2147483647),
  setView: (patch: Partial<ViewState>) => useProject.getState().setView(patch),
};
