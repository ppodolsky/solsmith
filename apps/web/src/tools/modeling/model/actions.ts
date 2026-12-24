import { AXES, at, memberFrame, v3, vec, whatOf, type Member, type Mirror, type Vec3 } from '@buildkit/framing';
import { useEditor } from './editor';
import { doing, find, useProject } from '@/project/store';

/** What is done by hand in the 3D editor, as commands. */

const selected = () => useEditor.getState().selection;
/** Things in the words of a command. */
const named = (ids: readonly string[]) => whatOf(useProject.getState().model, ids);

/** A new stick between two points; the picked line is its bottom, centre or top. */
export function addStick(from: Vec3, to: Vec3, material: string): string | null {
  const m = find(material);
  if (m?.kind !== 'stick' || v3.dist(from, to) < 1) return null;
  const stick: Member = { id: '', kind: 'member', role: 'stick', material, start: from, end: to, roll: 0, cutStart: 0, cutEnd: 0 };
  const { align } = useEditor.getState();
  const shift = v3.scale(memberFrame(stick).up, align === 'centre' ? 0 : ((align === 'bottom' ? 1 : -1) * m.height) / 2);
  return doing.now('add', { role: 'stick', material, from: at(v3.add(from, shift)), to: at(v3.add(to, shift)) }) as string;
}

/** A surface through the picked points, laid flat on the plane of the first three. */
export function addSurface(points: readonly Vec3[], material: string): string | null {
  const [a, b, c] = points;
  const m = find(material);
  if (!a || !b || !c || !m || m.kind === 'stick') return null;
  const n = v3.unit(v3.cross(v3.sub(b, a), v3.sub(c, a)));
  if (!n) return null;
  const flat = points.map((p) => v3.sub(p, v3.scale(n, v3.dot(v3.sub(p, a), n))));
  const around = flat.reduce((sum, p, i) => v3.add(sum, v3.cross(p, flat[(i + 1) % flat.length]!)), vec(0, 0, 0));
  if (Math.abs(v3.dot(around, n)) / 2 < 100) return null;
  // face upwards when there is an up
  const ring = n.z < -1e-6 ? [...flat].reverse() : flat;
  return doing.now('add', { role: 'surface', material, points: ring.map(at) }) as string;
}

export function moveSelection(by: Vec3): void {
  doing.now('move', named(selected()), at(by));
}

export function copySelection(step: Vec3, count: number): void {
  const made = doing.now('copy', named(selected()), at(step), ...(count > 1 ? [count] : []));
  useEditor.getState().select(made as readonly string[]);
}

export function deleteSelection(): void {
  if (!selected().length) return;
  doing.now('remove', named(selected()));
  useEditor.getState().select([]);
}

export const turnSelection = () => void doing.now('turn', named(selected()));
export const mirrorSelection = (way: Mirror) => void doing.now('mirror', named(selected()), way);
export const splitInHalf = (id: string) => void doing.now('split', id);

/** Changes things to what was typed or chosen; null puts back what is usual. */
export const setItems = (ids: readonly string[], patch: Readonly<Record<string, unknown>>) => void doing.typed('set', named(ids), patch);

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
