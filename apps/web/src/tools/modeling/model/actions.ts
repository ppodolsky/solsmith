import {
  AXES,
  carryFootprints,
  copyItems,
  lowestCorner,
  memberFrame,
  moveItems,
  panelArea,
  quarterTurn,
  splitMember,
  turnAbout,
  v3,
  type Item,
  type Member,
  type Panel,
  type Vec3,
} from '@buildkit/framing';
import { uid } from '@/lib/id';
import { useEditor } from './editor';
import { find, useFraming } from './store';

const edit = (change: (items: readonly Item[]) => readonly Item[]) => useFraming.getState().edit(change);
const selected = () => new Set(useEditor.getState().selection);

/** A new stick between two points; the picked line is its bottom, centre or top. */
export function addStick(from: Vec3, to: Vec3, material: string): string | null {
  const m = find(material);
  if (m?.kind !== 'stick' || v3.dist(from, to) < 1) return null;
  const stick: Member = { id: uid('i'), kind: 'member', role: 'stick', material, start: from, end: to, roll: 0, cutStart: 0, cutEnd: 0 };
  const { align } = useEditor.getState();
  const shift = v3.scale(memberFrame(stick).up, align === 'centre' ? 0 : ((align === 'bottom' ? 1 : -1) * m.height) / 2);
  edit((items) => [...items, { ...stick, start: v3.add(from, shift), end: v3.add(to, shift) }]);
  return stick.id;
}

/** A surface through the picked points, laid flat on the plane of the first three. */
export function addSurface(points: readonly Vec3[], material: string): string | null {
  const [a, b, c] = points;
  const m = find(material);
  if (!a || !b || !c || !m || m.kind === 'stick') return null;
  const n = v3.unit(v3.cross(v3.sub(b, a), v3.sub(c, a)));
  if (!n) return null;
  const flat = points.map((p) => v3.sub(p, v3.scale(n, v3.dot(v3.sub(p, a), n))));
  const panel: Panel = { id: uid('i'), kind: 'panel', role: 'surface', material, points: flat, holes: [] };
  if (panelArea(panel) < 100) return null;
  // face upwards when there is an up
  edit((items) => [...items, n.z < -1e-6 ? { ...panel, points: [...flat].reverse() } : panel]);
  return panel.id;
}

export function moveSelection(by: Vec3): void {
  const ids = selected();
  useFraming.getState().change((m) => ({
    ...m,
    items: moveItems(m.items, ids, by),
    groups: carryFootprints(m, ids, (p) => v3.add(p, by)),
  }));
}

/** Ids of copies start with this. */
export const COPY = 'copy';

export function copySelection(step: Vec3, count: number): void {
  const ids = selected();
  let made: readonly Item[] = [];
  useFraming.getState().change((m) => {
    const copies = copyItems(m, ids, step, count, () => uid(COPY));
    made = copies.items;
    return { ...m, items: [...m.items, ...copies.items], groups: [...m.groups, ...copies.groups] };
  });
  useEditor.getState().select(made.map((i) => i.id));
}

export function deleteSelection(): void {
  const ids = selected();
  if (!ids.size) return;
  edit((items) => items.filter((i) => !ids.has(i.id)));
  useEditor.getState().select([]);
}

export function turnSelection(): void {
  const ids = selected();
  useFraming.getState().change((m) => {
    const at = lowestCorner(
      m.items.filter((i) => ids.has(i.id)),
      find,
    );
    if (!at) return m;
    return { ...m, items: quarterTurn(m.items, ids, at), groups: carryFootprints(m, ids, turnAbout(at), true) };
  });
}

export const updateItems = (ids: readonly string[], change: (i: Item) => Item) => {
  const set = new Set(ids);
  edit((items) => items.map((i) => (set.has(i.id) ? change(i) : i)));
};

export const splitInHalf = (id: string) =>
  edit((items) => items.flatMap((i) => (i.id === id && i.kind === 'member' ? splitMember(i, 0.5, () => uid('i')) : [i])));

/**
 * A distance typed instead of a second tap: along the locked axis, else towards the pointer. Move
 * and copy need no first point then.
 */
export function applyLength(mm: number): boolean {
  const { tool, picked, lock, hover, selection, copies, stick } = useEditor.getState();
  const from = picked[0];
  const dir = lock ? AXES[lock] : from && hover ? v3.unit(v3.sub(hover.point, from)) : null;
  if (!dir || !mm) return false;
  const by = v3.scale(dir, mm);
  if (tool === 'stick' && from) {
    if (!addStick(from, v3.add(from, by), stick)) return false;
  } else if (tool === 'move' && selection.length) moveSelection(by);
  else if (tool === 'copy' && selection.length) copySelection(by, copies);
  else return false;
  useEditor.getState().patch({ picked: [], hover: null });
  return true;
}
