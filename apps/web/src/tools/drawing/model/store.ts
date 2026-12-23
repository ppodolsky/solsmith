import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { temporal } from 'zundo';
import i18n from '@/i18n';
import { uid } from '@/lib/id';
import {
  addConstraints as addDocConstraints,
  addRectangle as addDocRectangle,
  computePlan,
  distance,
  dragPoint,
  documentExtent,
  drawingExtent,
  mergeDocuments,
  emptyMeasurement,
  isPile,
  pairKey,
  pilesOf,
  readings,
  recommendedPairs,
  removeEntities,
  rng,
  scatter,
  setPointPosition,
  solveDocument,
  type CadConstraint,
  type ConstraintDraft,
  type Corner,
  type DrawingElement,
  type Measurement,
  type ParametricMode,
  type PileDesign,
  type PileElement,
  type Removal,
  type BackgroundDrawing,
  type Vec2,
} from './deps';
import { migrateV1, V1_KEY } from './migrate';
import { parseProject } from './parse';
import { blankProject, newProject, type DesignState, type ProjectData } from './project';
import type { TemplateContent } from './templates';

export interface ProjectActions {
  // ---- design: background drawings + the drawing (a CAD document with piles, circles and texts on its points) ----
  /** Starts the design from a template (replaces drawings and piles). */
  useTemplate(content: TemplateContent, defaults?: DesignState['defaults']): void;
  /** Adds a template next to what is there (to the right). */
  addTemplate(content: TemplateContent): void;
  updateBackground(id: string, patch: Partial<Omit<BackgroundDrawing, 'id' | 'shapes'>>): void;
  removeBackground(id: string): void;
  setDefaults(patch: Partial<DesignState['defaults']>): void;
  /** Several changes at once, as one step to undo. */
  setDesign(design: DesignState): void;
  /** A new point (bare, or with a pile on it) plus auto-constraints from snapping. */
  place(kind: 'point' | 'pile', at: Vec2, infer?: (id: string) => ConstraintDraft[], setout?: PileElement['setout']): string;
  addLine(a: string, b: string, construction?: boolean): string;
  updateLine(id: string, patch: { construction: boolean }): void;
  /** A rectangle between two corners; its points, or null when it has no size. */
  addRectangle(from: Corner, to: Corner): string[] | null;
  /** A circle around an existing or new point; returns the point. */
  addCircle(centre: Corner, r: number): string;
  addText(at: Corner, text: string, height: number): string;
  /** Changes a circle or a text. */
  updateElement(id: string, patch: { r?: number; construction?: boolean; label?: string; height?: number }): void;
  /** Puts a pile on an existing bare point. */
  addPileOn(point: string): string;
  updatePile(id: string, patch: Partial<Pick<PileElement, 'label' | 'setout' | 'head' | 'diameter' | 'depth' | 'above' | 'model'>>): void;
  movePoint(id: string, to: Vec2): void;
  setPointPosition(id: string, to: Vec2): void;
  addConstraints(drafts: readonly ConstraintDraft[]): { added: string[]; redundant: number };
  updateConstraint(id: string, patch: Record<string, unknown>): void;
  remove(r: Removal): void;
  // ---- field work ----
  addMeasurement(a: string, b: string): string;
  updateMeasurement(id: string, patch: Partial<Omit<Measurement, 'id'>>): void;
  deleteMeasurement(id: string): void;
  togglePin(id: string): void;
  /** Ticks a pile as moved on site (or not). The plan stays, so the others can be moved by it too. */
  toggleMoved(pileId: string): void;
  /** All ticked piles are in place: their readings become "to re-measure" (old values kept for reference). */
  startRemeasuring(): void;
  setTolerance(mm: number): void;
  setParametric(mode: ParametricMode): void;
  /** Test helpers: readings equal to the design, or to a randomly mis-set field. */
  fillDesignReadings(): void;
  fillDemoReadings(): void;
  // ---- view / project ----
  setView(patch: Partial<ProjectData['view']>): void;
  reset(): void;
}

/** Which library sketch this is. */
export interface SketchIdentity {
  readonly id: string;
  readonly name: string;
}

export const newIdentity = (name: string = i18n.t('project:sketch.untitled')): SketchIdentity => ({ id: uid('s'), name });

export type ProjectStore = ProjectData &
  ProjectActions & { readonly sketch: SketchIdentity; rename(name: string): void; open(id: SketchIdentity, data: ProjectData): void };

export const PROJECT_KEY = 'buildkit/pile-field/v2';

/** Where a saved session goes that this version can't read, instead of being overwritten. */
export const UNREADABLE_KEY = `${PROJECT_KEY}/unreadable`;

function keepUnreadable(session: unknown): void {
  try {
    localStorage.setItem(UNREADABLE_KEY, JSON.stringify(session));
  } catch {
    /* storage full or unavailable */
  }
}

/**
 * First run of this version: start from a session saved by the single-file app, if any.
 * Read before the store exists — persist writes its own key while hydrating.
 */
function initialProject(): ProjectData {
  try {
    if (localStorage.getItem(PROJECT_KEY) == null) return migrateV1(localStorage.getItem(V1_KEY)) ?? newProject();
  } catch {
    /* storage unavailable */
  }
  return newProject();
}

export const nextLabel = (elements: readonly DrawingElement[]): string => {
  const piles = elements.filter(isPile);
  const used = new Set(piles.map((e) => e.label));
  for (let n = piles.length + 1; ; n++) if (!used.has(`C${n}`)) return `C${n}`;
};

/** Labels for the piles from index `start` on: numbers continue (C7, C8 …), names the user gave stay if free. */
export function continueLabels(elements: readonly DrawingElement[], start: number): DrawingElement[] {
  const out = elements.slice(0, start);
  for (const e of elements.slice(start)) {
    const keep = !isPile(e) || (!/^C\d+$/.test(e.label) && !out.some((o) => isPile(o) && o.label === e.label));
    out.push(keep ? e : { ...e, label: nextLabel(out) });
  }
  return out;
}

/** Drops measurements and pins of piles that no longer exist. */
function prune(fw: ProjectData['fieldwork'], doc: PileDesign): ProjectData['fieldwork'] {
  const ids = new Set(doc.elements.filter(isPile).map((e) => e.id));
  return {
    ...fw,
    measurements: fw.measurements.filter((m) => ids.has(m.a) && ids.has(m.b)),
    pinned: fw.pinned.filter((id) => ids.has(id)),
    ...(fw.moved ? { moved: fw.moved.filter((id) => ids.has(id)) } : {}),
  };
}

/** Existing rows plus any missing pair of the recommended set (for the test helpers). */
function ensureRows(s: ProjectStore): Measurement[] {
  const piles = pilesOf(s.design.doc);
  const plan = computePlan({
    piles,
    measurements: [],
    tolerance: s.fieldwork.tolerance,
    pinned: new Set(),
    parametric: s.fieldwork.parametric,
  });
  const have = new Set(s.fieldwork.measurements.map((m) => pairKey(m.a, m.b)));
  const missing = recommendedPairs(plan.measured).filter((p) => !have.has(pairKey(p.a, p.b)));
  return [...s.fieldwork.measurements, ...missing.map((p) => emptyMeasurement(uid('m'), p.a, p.b))];
}

/** Readings of the piles ticked as moved are from before the move: they wait to be taken again. */
function remeasuring(fw: ProjectData['fieldwork']): ProjectData['fieldwork'] {
  const moved = new Set(fw.moved);
  return {
    ...fw,
    moved: [],
    measurements: fw.measurements.map((m) =>
      (moved.has(m.a) || moved.has(m.b)) && m.reading != null ? { ...m, previous: m.reading, reading: null } : m,
    ),
  };
}

/** The corner's point: the one it is on, or a new one tied down as its snap implies. */
function onPoint(doc: PileDesign, c: Corner): { doc: PileDesign; point: string } {
  if (c.point) return { doc, point: c.point };
  const point = uid('pt');
  const placed: PileDesign = { ...doc, points: [...doc.points, { id: point, x: c.at.x, y: c.at.y }] };
  return { doc: c.infer ? addDocConstraints(placed, c.infer(point), () => uid('k')).doc : placed, point };
}

/** Updates the drawing. */
const edit = (s: ProjectStore, doc: PileDesign): Pick<ProjectData, 'design' | 'fieldwork'> => ({
  design: { ...s.design, doc },
  fieldwork: prune(s.fieldwork, doc),
});

export const useProject = create<ProjectStore>()(
  persist(
    temporal(
      (set, get) => ({
        ...initialProject(),
        sketch: newIdentity(),

        rename: (name) => set((s) => ({ sketch: { ...s.sketch, name } })),

        open: (sketch, data) => {
          set({ sketch, design: data.design, fieldwork: data.fieldwork, view: data.view });
          useProject.temporal.getState().clear();
        },

        useTemplate: (content, defaults) =>
          set((s) => {
            const doc = solveDocument(content.doc).doc;
            return {
              design: { backgrounds: content.backgrounds, doc, defaults: defaults ?? s.design.defaults },
              fieldwork: prune(s.fieldwork, doc),
            };
          }),

        addTemplate: (content) =>
          set((s) => {
            // to the right of everything drawn so far, with a 2 m gap
            const xs = [...documentExtent(s.design.doc), ...drawingExtent(s.design.backgrounds)].map((p) => p.x);
            const offset = { x: xs.length ? Math.max(...xs) + 2000 : 0, y: 0 };
            const merged = mergeDocuments(s.design.doc, content.doc, offset, (p) => uid(p));
            const doc = { ...merged, elements: continueLabels(merged.elements, s.design.doc.elements.length) };
            const backgrounds = content.backgrounds.map((b) => ({ ...b, offset: { x: b.offset.x + offset.x, y: b.offset.y + offset.y } }));
            return { design: { ...s.design, backgrounds: [...s.design.backgrounds, ...backgrounds], doc: solveDocument(doc).doc } };
          }),

        updateBackground: (id, patch) =>
          set((s) => ({ design: { ...s.design, backgrounds: s.design.backgrounds.map((b) => (b.id === id ? { ...b, ...patch } : b)) } })),

        removeBackground: (id) => set((s) => ({ design: { ...s.design, backgrounds: s.design.backgrounds.filter((b) => b.id !== id) } })),

        setDefaults: (patch) => set((s) => ({ design: { ...s.design, defaults: { ...s.design.defaults, ...patch } } })),

        setDesign: (design) => set((s) => ({ design, fieldwork: prune(s.fieldwork, design.doc) })),

        place: (kind, at, infer, setout = 'measure') => {
          const point = uid('pt');
          set((s) => {
            const d = s.design.doc;
            let doc: PileDesign = { ...d, points: [...d.points, { id: point, x: at.x, y: at.y }] };
            if (kind === 'pile')
              doc = {
                ...doc,
                elements: [
                  ...doc.elements,
                  { id: uid('p'), type: 'pile', point, label: nextLabel(d.elements), head: s.design.defaults.head, setout },
                ],
              };
            if (infer) doc = addDocConstraints(doc, infer(point), () => uid('k')).doc;
            return edit(s, doc);
          });
          return point;
        },

        addLine: (a, b, construction = false) => {
          const id = uid('l');
          set((s) => edit(s, { ...s.design.doc, lines: [...s.design.doc.lines, { id, a, b, ...(construction ? { construction } : {}) }] }));
          return id;
        },

        updateLine: (id, patch) =>
          set((s) => edit(s, { ...s.design.doc, lines: s.design.doc.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),

        addRectangle: (from, to) => {
          const r = addDocRectangle(get().design.doc, from, to, uid);
          if (r) set((s) => edit(s, r.doc));
          return r?.points ?? null;
        },

        addCircle: (centre, r) => {
          const { doc, point } = onPoint(get().design.doc, centre);
          set((s) => edit(s, { ...doc, elements: [...doc.elements, { id: uid('c'), type: 'circle', point, label: '', r }] }));
          return point;
        },

        addText: (at, text, height) => {
          const { doc, point } = onPoint(get().design.doc, at);
          set((s) => edit(s, { ...doc, elements: [...doc.elements, { id: uid('t'), type: 'text', point, label: text, height }] }));
          return point;
        },

        updateElement: (id, patch) =>
          set((s) =>
            edit(s, {
              ...s.design.doc,
              elements: s.design.doc.elements.map((e) => (e.id === id && !isPile(e) ? ({ ...e, ...patch } as DrawingElement) : e)),
            }),
          ),

        addPileOn: (point) => {
          const id = uid('p');
          set((s) => {
            const d = s.design.doc;
            if (d.elements.some((e) => isPile(e) && e.point === point)) return {};
            return edit(s, {
              ...d,
              elements: [
                ...d.elements,
                { id, type: 'pile', point, label: nextLabel(d.elements), head: s.design.defaults.head, setout: 'measure' },
              ],
            });
          });
          return id;
        },

        updatePile: (id, patch) =>
          set((s) =>
            edit(s, { ...s.design.doc, elements: s.design.doc.elements.map((e) => (e.id === id && isPile(e) ? { ...e, ...patch } : e)) }),
          ),

        movePoint: (id, to) => set((s) => edit(s, dragPoint(s.design.doc, id, to))),
        setPointPosition: (id, to) => set((s) => edit(s, setPointPosition(s.design.doc, id, to))),

        addConstraints: (drafts) => {
          const r = addDocConstraints(get().design.doc, drafts, () => uid('k'));
          if (r.added.length) set((s) => edit(s, r.doc));
          return { added: r.added, redundant: r.redundant };
        },

        updateConstraint: (id, patch) =>
          set((s) =>
            edit(
              s,
              solveDocument({
                ...s.design.doc,
                constraints: s.design.doc.constraints.map((c) => (c.id === id ? ({ ...c, ...patch } as CadConstraint) : c)),
              }).doc,
            ),
          ),

        remove: (r) => set((s) => edit(s, removeEntities(s.design.doc, r))),

        addMeasurement: (a, b) => {
          const id = uid('m');
          set((s) => ({ fieldwork: { ...s.fieldwork, measurements: [...s.fieldwork.measurements, emptyMeasurement(id, a, b)] } }));
          return id;
        },

        updateMeasurement: (id, patch) =>
          set((s) => {
            const m = s.fieldwork.measurements.find((x) => x.id === id);
            if (!m) return {};
            // a new reading at a pile that was moved: the other readings from before the move are stale too
            const retaken = patch.reading != null && patch.reading !== m.reading && [m.a, m.b].some((p) => s.fieldwork.moved?.includes(p));
            const fw = retaken ? remeasuring(s.fieldwork) : s.fieldwork;
            const measurements = fw.measurements.map((x) =>
              x.id !== id ? x : patch.reading != null ? { ...x, ...patch, previous: null } : { ...x, ...patch },
            );
            return { fieldwork: { ...fw, measurements } };
          }),

        deleteMeasurement: (id) =>
          set((s) => ({ fieldwork: { ...s.fieldwork, measurements: s.fieldwork.measurements.filter((m) => m.id !== id) } })),

        togglePin: (id) =>
          set((s) => ({
            fieldwork: {
              ...s.fieldwork,
              pinned: s.fieldwork.pinned.includes(id) ? s.fieldwork.pinned.filter((p) => p !== id) : [...s.fieldwork.pinned, id],
            },
          })),

        toggleMoved: (pileId) =>
          set((s) => {
            const moved = s.fieldwork.moved ?? [];
            return {
              fieldwork: { ...s.fieldwork, moved: moved.includes(pileId) ? moved.filter((p) => p !== pileId) : [...moved, pileId] },
            };
          }),

        startRemeasuring: () => set((s) => ({ fieldwork: remeasuring(s.fieldwork) })),

        setTolerance: (tolerance) => set((s) => ({ fieldwork: { ...s.fieldwork, tolerance } })),
        setParametric: (parametric) => set((s) => ({ fieldwork: { ...s.fieldwork, parametric } })),

        fillDesignReadings: () =>
          set((s) => {
            const at = new Map(pilesOf(s.design.doc).map((p) => [p.id, p]));
            const measurements = ensureRows(s).map((m) =>
              at.has(m.a) && at.has(m.b)
                ? { ...m, reading: distance(at.get(m.a)!, at.get(m.b)!) + (m.correctionA ?? 0) + (m.correctionB ?? 0) }
                : m,
            );
            return { fieldwork: { ...s.fieldwork, measurements } };
          }),

        fillDemoReadings: () =>
          set((s) => {
            const actual = scatter(pilesOf(s.design.doc), rng(Date.now() % 2147483647));
            const rows = ensureRows(s).filter((m) => actual.has(m.a) && actual.has(m.b));
            const values = readings(actual, rows);
            return { fieldwork: { ...s.fieldwork, measurements: rows.map((m, i) => ({ ...m, reading: values[i]! })) } };
          }),

        setView: (patch) => set((s) => ({ view: { ...s.view, ...patch } })),

        reset: () => {
          set({ ...blankProject(), sketch: newIdentity() });
          useProject.temporal.getState().clear();
        },
      }),
      {
        // undo/redo covers the design and the field work, not view settings
        partialize: (s) => ({ design: s.design, fieldwork: s.fieldwork }),
        limit: 200,
        equality: (a, b) => a.design === b.design && a.fieldwork === b.fieldwork,
        handleSet: (handleSet) => throttle(handleSet, 400),
      },
    ),
    {
      name: PROJECT_KEY,
      version: 5,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ design: s.design, fieldwork: s.fieldwork, view: s.view, sketch: s.sketch }),
      // versions are told apart (and checked) by parseProject, in `merge`
      migrate: (persisted) => persisted as ProjectStore,
      merge: (persisted, current) => {
        if (!persisted) return current;
        const data = parseProject(persisted);
        if (!data) {
          keepUnreadable(persisted);
          return current;
        }
        const saved = (persisted as Partial<ProjectStore>).sketch;
        const sketch =
          typeof saved?.id === 'string' && typeof saved.name === 'string' ? { id: saved.id, name: saved.name } : current.sketch;
        return { ...current, ...data, sketch };
      },
    },
  ),
);

/** Groups rapid changes (typing, dragging) into one undo step. */
function throttle<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let last = 0;
  return (...args: A) => {
    const now = Date.now();
    if (now - last >= ms) fn(...args);
    last = now;
  };
}
