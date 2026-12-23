import { sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { moveItem } from './edit';
import { containerKind } from '../materials/iso-container';
import { isPileMaterial, type Material } from '../materials/materials';
import type { Box, FramingModel, Group, Item, Member } from './model';

/**
 * A 2D drawing and a 3D model showing the same piles and containers. Each side may be changed on
 * its own; `PlanLink.last` keeps the drawing as it was when they last matched, so that a change on
 * either side can be told from an old value on the other.
 */
export interface PlanPile {
  /** Its head in plan, and the level of the head. */
  readonly x: number;
  readonly y: number;
  readonly top: number;
  readonly material: string;
  readonly length: number;
  readonly cap?: number;
}

/** A container seen from above, and the level of its underside. */
export interface PlanBox {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly length: number;
  readonly width: number;
}

export interface PlanSheet {
  /** By the id of the pile in the drawing. */
  readonly piles: Readonly<Record<string, PlanPile>>;
  readonly boxes: Readonly<Record<string, PlanBox>>;
}

export interface PlanLink {
  readonly sheet: string;
  readonly last: PlanSheet;
}

const EMPTY: PlanSheet = { piles: {}, boxes: {} };
const FROM_3D = '3d-';

/** The model's item for a pile or container of a drawing. Something drawn in 3D first keeps its own id there. */
export const planItemId = (sheet: string, id: string): string =>
  id.startsWith(FROM_3D) ? id.slice(FROM_3D.length) : `plan-${sheet}-${id}`;
/** And back: the drawing's id for an item of the model. */
export const planElementId = (sheet: string, item: string): string => {
  const own = `plan-${sheet}-`;
  return item.startsWith(own) ? item.slice(own.length) : FROM_3D + item;
};

export const planGroupId = (sheet: string): string => `plan-${sheet}`;
export const planLinkOf = (m: Pick<FramingModel, 'groups'>): PlanLink | undefined => m.groups.find((g) => g.plan)?.plan;

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const samePile = (a: PlanPile, b: PlanPile) =>
  near(a.x, b.x) &&
  near(a.y, b.y) &&
  near(a.top, b.top) &&
  near(a.length, b.length) &&
  a.material === b.material &&
  // a pile without a plate, or one that takes none, is not a change on the other side
  (a.cap === undefined || b.cap === undefined || near(a.cap, b.cap));
/** Its level is left out: the drawing has one level for all, the model one for each. */
const sameBox = (a: PlanBox, b: PlanBox) => near(a.x, b.x) && near(a.y, b.y) && near(a.length, b.length) && near(a.width, b.width);

const pileOf = (m: Member): PlanPile => {
  const [head, foot] = m.end.z > m.start.z ? [m.end, m.start] : [m.start, m.end];
  const d = sub(foot, head);
  const length = Math.round(Math.hypot(d.x, d.y, d.z) * 100) / 100;
  return { x: head.x, y: head.y, top: head.z, material: m.material, length, ...(m.cap ? { cap: m.cap } : {}) };
};
const boxOf = (b: Box): PlanBox => ({ x: b.origin.x, y: b.origin.y, z: b.origin.z, length: b.size.x, width: b.size.y });

/** The piles and containers of a model as a drawing with the id `sheet` would hold them. */
export function modelSheet(items: readonly Item[], sheet: string, find: (id: string) => Material | undefined): PlanSheet {
  const piles: Record<string, PlanPile> = {};
  const boxes: Record<string, PlanBox> = {};
  for (const i of items) {
    if (i.kind === 'member' && isPileMaterial(find(i.material))) piles[planElementId(sheet, i.id)] = pileOf(i);
    if (i.kind === 'box' && containerKind(i)) boxes[planElementId(sheet, i.id)] = boxOf(i);
  }
  return { piles, boxes };
}

/** What the group of the drawing's piles and containers is called; one name in every language, for scripts. */
export const PLAN_NAME = 'Plan';

export interface NewBox {
  readonly name: string;
  readonly height: number;
}

/**
 * The model with the drawing's changes since they last matched. What the drawing did not touch
 * stays as it is in 3D, also when it was moved or deleted there; what it did, follows the drawing.
 * A roof or clamps on a container go along with it.
 */
export function applySheet(model: FramingModel, sheet: string, now: PlanSheet, box: NewBox): FramingModel {
  const group = planGroupId(sheet);
  const old = model.groups.find((g) => g.id === group);
  const last = old?.plan?.last ?? EMPTY;
  const items = new Map(model.items.map((i) => [i.id, i]));
  const dropped = (was: object, is: object) => Object.keys(was).filter((id) => !(id in is));
  for (const id of [...dropped(last.piles, now.piles), ...dropped(last.boxes, now.boxes)]) items.delete(planItemId(sheet, id));

  for (const [id, p] of Object.entries(now.piles)) {
    if (last.piles[id] && samePile(last.piles[id], p)) continue;
    const key = planItemId(sheet, id);
    const was = items.get(key);
    const { x, y, top } = p;
    items.set(key, {
      id: key,
      kind: 'member',
      group: was?.group ?? group,
      role: 'pile',
      material: p.material,
      start: vec(x, y, top),
      end: vec(x, y, top - p.length),
      roll: was?.kind === 'member' ? was.roll : 0,
      cutStart: 0,
      cutEnd: 0,
      ...(p.cap ? { cap: p.cap } : {}),
    });
  }
  for (const [id, b] of Object.entries(now.boxes)) {
    const before = last.boxes[id];
    if (before && sameBox(before, b) && near(before.z, b.z)) continue;
    const key = planItemId(sheet, id);
    const was = items.get(key);
    const known = was?.kind === 'box' ? was : null;
    // a level set in 3D stays, unless the drawing changed its own
    const z = known && before && near(before.z, b.z) ? known.origin.z : b.z;
    const origin = vec(b.x, b.y, z);
    if (known && near(known.size.x, b.length)) {
      const on = new Set(model.groups.filter((g) => g.id === `roof-${key}` || g.id === `clamps-${key}`).map((g) => g.id));
      const by = sub(origin, known.origin);
      for (const i of items.values()) if (i.group && on.has(i.group)) items.set(i.id, moveItem(i, by));
    }
    items.set(key, {
      id: key,
      kind: 'box',
      group: known?.group ?? group,
      name: known?.name ?? box.name,
      origin,
      size: vec(b.length, b.width, known?.size.z ?? box.height),
    });
  }
  const g: Group = { ...old, id: group, name: PLAN_NAME, plan: { sheet, last: now } };
  return { ...model, items: [...items.values()], groups: old ? model.groups.map((x) => (x.id === group ? g : x)) : [...model.groups, g] };
}

export interface SheetChanges {
  /** Added, moved or changed, by the drawing's id. */
  readonly piles: Readonly<Record<string, PlanPile>>;
  readonly boxes: Readonly<Record<string, PlanBox>>;
  /** Ids of piles and containers deleted in 3D. */
  readonly removed: readonly string[];
}

/** What changed in the model since it last matched the drawing `sheet`; null when nothing did. */
export function sheetChanges(model: FramingModel, sheet: string, find: (id: string) => Material | undefined): SheetChanges | null {
  const last = model.groups.find((g) => g.plan?.sheet === sheet)?.plan?.last ?? EMPTY;
  const now = modelSheet(model.items, sheet, find);
  const changed = <T>(is: Readonly<Record<string, T>>, was: Readonly<Record<string, T>>, same: (a: T, b: T) => boolean) =>
    Object.fromEntries(Object.entries(is).filter(([id, v]) => !was[id] || !same(was[id], v)));
  const piles = changed(now.piles, last.piles, samePile);
  const boxes = changed(now.boxes, last.boxes, sameBox);
  const removed = [...Object.keys(last.piles).filter((id) => !now.piles[id]), ...Object.keys(last.boxes).filter((id) => !now.boxes[id])];
  return Object.keys(piles).length || Object.keys(boxes).length || removed.length ? { piles, boxes, removed } : null;
}

/**
 * After the drawing took over the model's changes: the model with the positions the drawing ended up
 * with. They can differ, because relations drawn in 2D (equal spacing, in line) hold there.
 */
export function settle(
  model: FramingModel,
  sheet: string,
  now: PlanSheet,
  box: NewBox,
  find: (id: string) => Material | undefined,
): FramingModel {
  const id = planGroupId(sheet);
  const plan = { sheet, last: modelSheet(model.items, sheet, find) };
  const old = model.groups.find((g) => g.id === id);
  const group: Group = { ...old, id, name: PLAN_NAME, plan };
  // one drawing at a time: links to others are dropped
  const others = model.groups.filter((g) => g.id !== id).map(({ plan: _, ...g }) => g);
  const levels = Object.fromEntries(Object.entries(plan.last.boxes).map(([k, b]) => [k, { ...b, z: now.boxes[k]?.z ?? b.z }]));
  const linked = { ...group, plan: { sheet, last: { ...plan.last, boxes: levels } } };
  return applySheet({ ...model, groups: [...others, linked] }, sheet, now, box);
}

/** Convex hull of points seen from above, anticlockwise; for the outline of a part in a plan. */
export function hull(points: readonly Vec3[]): { x: number; y: number }[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p.map(({ x, y }) => ({ x, y }));
  const half = (list: readonly Vec3[]) => {
    const out: { x: number; y: number }[] = [];
    for (const q of list) {
      for (;;) {
        const [a, b] = [out.at(-2), out.at(-1)];
        if (!a || !b || (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x) > 1e-6) break;
        out.pop();
      }
      out.push({ x: q.x, y: q.y });
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
