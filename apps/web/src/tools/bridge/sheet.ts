import {
  containerKind,
  findMaterial,
  hull,
  isPileMaterial,
  itemPoints,
  substanceOf,
  type FramingModel,
  type Material,
  type PileMaterial,
  type PlanBox,
  type PlanPile,
  type PlanSheet,
  type SheetChanges,
} from '@buildkit/framing';
import { applyRigid } from '@buildkit/geometry';
import { drawingTransform, removeEntities, setPointPosition, type BackgroundDrawing, type Shape } from '@buildkit/cad';
import { containerShapes, containerTemplateName, isPile, pilesOf, type PileDesign, type PileElement } from '@buildkit/pile-field';
import { uid } from '@/lib/id';
import type { DesignState } from '../drawing/model/project';

/** Usual numbers for a pile the drawing says nothing about, mm: below ground, and its head above it. */
export const PILE_DEPTH = 2200;
export const PILE_ABOVE = 300;

type Defaults = DesignState['defaults'];

/** The pile a drawing is about, else the usual one of the user's country. */
export const sheetPile = (d: Defaults, usual: string): PileMaterial => {
  const m = findMaterial(d.pile ?? usual);
  return isPileMaterial(m) ? m : (findMaterial(usual) as PileMaterial);
};

/** Which pile stands at a point of the drawing: its own, the nearest by diameter if only that is given, or the usual. */
export function materialOfPile(e: PileElement, d: Defaults, usual: string): PileMaterial {
  const own = e.model ? findMaterial(e.model) : undefined;
  if (isPileMaterial(own)) return own;
  const common = sheetPile(d, usual);
  if (!e.diameter || common.width === e.diameter) return common;
  const same = SHAFTS.filter((m) => m.id.slice(0, 2) === common.id.slice(0, 2));
  return same.reduce((best, m) => (Math.abs(m.width - e.diameter!) < Math.abs(best.width - e.diameter!) ? m : best), common);
}
const SHAFTS = [57, 76, 89, 108, 133, 159]
  .map((d) => findMaterial(`ru-pile-screw-${d}x${d < 100 ? 3.5 : d === 159 ? 5 : 4}`))
  .concat(['us-pile-helix-2.875x0.203', 'us-pile-helix-3.5x0.216'].map((id) => findMaterial(id)))
  .filter(isPileMaterial);

const planPile = (e: PileElement, at: { x: number; y: number }, d: Defaults, usual: string): PlanPile => {
  const m = materialOfPile(e, d, usual);
  const top = e.above ?? d.above ?? PILE_ABOVE;
  const length = (e.depth ?? d.depth ?? PILE_DEPTH) + top;
  return { x: at.x, y: at.y, top, material: m.id, length, ...(substanceOf(m) === 'steel' ? { cap: e.head } : {}) };
};

/** Outlines of containers among the background drawings, by an id that stays when others are removed. */
function outlines(b: BackgroundDrawing): { id: string; shape: Extract<Shape, { kind: 'rect' }> }[] {
  return b.shapes.flatMap((s) =>
    s.kind === 'rect' && s.style === 'outline' && s.title === 'Container'
      ? [{ id: ownBox(b.id) ? b.id : `${b.id}/${Math.round(s.x)}`, shape: s }]
      : [],
  );
}
/** Drawings of one container made here are named after it. */
const ownBox = (id: string) => id.startsWith('3d-') || id.includes('/');

/** The piles and containers of a drawing. `skipped`: containers at an angle, which the 3D editor has none of. */
export function planSheetOf(design: DesignState, usual: string): { sheet: PlanSheet; skipped: number } {
  const piles = Object.fromEntries(pilesOf(design.doc).map((p) => [p.id, planPile(p, p, design.defaults, usual)]));
  const boxes: Record<string, PlanBox> = {};
  let skipped = 0;
  for (const b of design.backgrounds) {
    const T = drawingTransform(b);
    for (const { id, shape: s } of outlines(b)) {
      const [p, q] = [applyRigid(T, { x: s.x, y: s.y }), applyRigid(T, { x: s.x + s.w, y: s.y + s.h })];
      const round = (v: number) => Math.round(v * 100) / 100 + 0; // no −0
      const [length, width] = [Math.abs(q.x - p.x), Math.abs(q.y - p.y)].map(round) as [number, number];
      if (Math.abs(length * width - s.w * s.h) > 1000 || !containerKind({ size: { x: length, y: width, z: 2591 } })) skipped++;
      else
        boxes[id] = { x: round(Math.min(p.x, q.x)), y: round(Math.min(p.y, q.y)), z: design.defaults.above ?? PILE_ABOVE, length, width };
    }
  }
  return { sheet: { piles, boxes }, skipped };
}

/** The drawing with what was changed in 3D: piles and containers moved, added, changed or gone. */
export function withChanges(design: DesignState, c: SheetChanges, usual: string, label: (doc: PileDesign) => string): DesignState {
  let { doc, backgrounds } = design;
  const removed = new Set(c.removed);
  doc = removeEntities(doc, { elements: doc.elements.filter((e) => isPile(e) && removed.has(e.id)).map((e) => e.id) });
  for (const [id, p] of Object.entries(c.piles)) {
    const known = doc.elements.find((e): e is PileElement => isPile(e) && e.id === id);
    const at = { x: p.x, y: p.y };
    const point = known?.point ?? uid('pt');
    if (!known) {
      const pile: PileElement = { id, type: 'pile', point, label: label(doc), head: p.cap ?? design.defaults.head, setout: 'measure' };
      doc = { ...doc, points: [...doc.points, { id: point, ...at }], elements: [...doc.elements, pile] };
    } else if (doc.points.some((q) => q.id === point && Math.hypot(q.x - at.x, q.y - at.y) > 0.05)) doc = setPointPosition(doc, point, at);
    const e = doc.elements.find((x): x is PileElement => isPile(x) && x.id === id)!;
    const was = planPile(e, at, design.defaults, usual);
    const patch: Partial<PileElement> = {
      ...(was.material === p.material ? {} : { model: p.material, diameter: undefined }),
      ...(p.cap === undefined ? {} : { head: p.cap }),
      ...(Math.abs(was.top - p.top) < 0.05 ? {} : { above: p.top }),
      ...(Math.abs(was.length - was.top - (p.length - p.top)) < 0.05 ? {} : { depth: p.length - p.top }),
    };
    doc = { ...doc, elements: doc.elements.map((x) => (x === e ? { ...e, ...patch } : x)) };
  }
  for (const id of c.removed) backgrounds = dropBox(backgrounds, id);
  for (const [id, b] of Object.entries(c.boxes)) backgrounds = putBox(backgrounds, id, b);
  return { ...design, doc, backgrounds };
}

const holds = (b: BackgroundDrawing, id: string) => outlines(b).some((o) => o.id === id);

/** Takes one container out of the background; the others of its drawing stay. */
function dropBox(all: readonly BackgroundDrawing[], id: string): readonly BackgroundDrawing[] {
  return all.flatMap((b) => {
    if (!holds(b, id)) return [b];
    const { shape } = outlines(b).find((o) => o.id === id)!;
    const inside = (s: Shape) => 'x' in s && s.x >= shape.x - 200 && s.x < shape.x + shape.w && s !== shape;
    const shapes = b.shapes.filter((s) => s !== shape && !(inside(s) && !(s.kind === 'rect' && s.style === 'outline')));
    return outlines({ ...b, shapes }).length ? [{ ...b, shapes }] : [];
  });
}

function putBox(all: readonly BackgroundDrawing[], id: string, b: PlanBox): readonly BackgroundDrawing[] {
  const kind = containerKind({ size: { x: b.length, y: b.width, z: 2591 } });
  if (!kind) return all;
  const old = all.find((d) => holds(d, id));
  const placed = kind.turned ? { offset: { x: b.x + b.length, y: b.y }, rotation: 90 } : { offset: { x: b.x, y: b.y }, rotation: 0 };
  const own: BackgroundDrawing = {
    id,
    name: containerTemplateName([kind.type]),
    shapes: containerShapes([kind.type]),
    visible: old?.visible ?? true,
    locked: old?.locked ?? true,
    ...placed,
  };
  return [...dropBox(all, id), own];
}

/** The rest of the model seen from above, to draw piles under: posts, beams, rafters. */
export const REFERENCE_ID = 'bg-3d';
export function reference(model: FramingModel, find: (id: string) => Material | undefined, name: string): BackgroundDrawing | null {
  const seen = new Set<string>();
  const shapes = model.items.flatMap((i): Shape[] => {
    if (i.kind !== 'member' || !FRAME.has(i.role) || isPileMaterial(find(i.material))) return [];
    const points = hull(itemPoints(i, find)).map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }));
    const key = JSON.stringify(points);
    if (points.length < 3 || seen.has(key)) return [];
    seen.add(key);
    return [{ kind: 'polyline', points, closed: true, style: i.role === 'post' ? 'outline' : 'detail' }];
  });
  if (!shapes.length) return null;
  return { id: REFERENCE_ID, name, shapes, offset: { x: 0, y: 0 }, rotation: 0, visible: true, locked: true };
}
const FRAME: ReadonlySet<string> = new Set(['post', 'beam', 'plate', 'rafter', 'stick', 'stud', 'joist']);

/** The background drawings with the reference to the model put in, replaced or taken out. */
export const withReference = (all: readonly BackgroundDrawing[], r: BackgroundDrawing | null): readonly BackgroundDrawing[] => {
  const old = all.find((b) => b.id === REFERENCE_ID);
  const rest = all.filter((b) => b.id !== REFERENCE_ID);
  return r ? [...rest, { ...r, visible: old?.visible ?? true }] : rest;
};
