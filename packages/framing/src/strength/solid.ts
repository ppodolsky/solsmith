import { crushing, dowelHolds, isMasonry, masonryHolds, type CodeId } from '@buildkit/norms';
import { G, locate, type Bar } from '@buildkit/physics';
import { dot, scale, sub, add, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { areaVector, memberLength } from '../model/geometry';
import { panelThickness, stuffOf, type Material } from '../materials/materials';
import { itemMass } from '../materials/weight';
import type { FramingModel, Member, Panel } from '../model/model';
import { UNEVEN } from './assumed';
import type { AirOf } from './damp';
import { worstOf, type Check, type Need, type PartVerdict } from './types';

/** Walls without studs: of blocks and bricks, cast ones, and of timbers lying on each other. They bear all along. */
type Part = Pick<FramingModel, 'items'>;
type Find = (id: string) => Material | undefined;

/** A storey of blocks, a ring of concrete, or one timber: what of a wall is made of one thing. */
export interface Solid {
  readonly item: Panel | Member;
  readonly bar: Bar;
}

/** Where a wall of a panel is: the line of its middle seen from above. */
function lineOf(p: Panel, thick: number): { from: Vec3; dir: Vec3; run: number; low: number; high: number } | null {
  const out = unit(areaVector(p.points));
  if (!out || Math.abs(out.z) > 0.02) return null;
  const dir = vec(-out.y, out.x, 0);
  const at = p.points.map((q) => dot(q, dir));
  const [from, z] = [Math.min(...at), p.points.map((q) => q.z)];
  const base = p.points[0]!;
  const start = add(sub(base, scale(dir, dot(base, dir) - from)), scale(out, thick / 2));
  return { from: start, dir, run: Math.max(...at) - from, low: Math.min(...z), high: Math.max(...z) };
}

export function solidsOf(model: Part, find: Find): Solid[] {
  return model.items.flatMap((item): Solid[] => {
    if (item.kind === 'panel') {
      const m = find(item.material);
      if ((item.role !== 'masonry' && item.role !== 'slab') || !m || m.kind === 'stick') return [];
      const thick = panelThickness(item, m);
      const l = lineOf(item, thick);
      if (!l || l.run < 1) return [];
      const height = l.high - l.low;
      return [{ item, bar: { ...LYING, id: item.id, length: l.run, run: l.run, at: vec(l.from.x, l.from.y, (l.low + l.high) / 2), dir: { x: l.dir.x, y: l.dir.y }, width: thick, height } }]; // prettier-ignore
    }
    if (item.kind !== 'member' || item.role !== 'course') return [];
    const [m, run] = [find(item.material), memberLength(item)];
    const dir = unit(sub(item.end, item.start));
    if (m?.kind !== 'stick' || !dir || Math.abs(dir.z) > 0.02) return [];
    return [{ item, bar: { ...LYING, substance: 'wood', id: item.id, length: run, run, at: item.start, dir: { x: dir.x, y: dir.y }, width: m.width, height: m.height } }]; // prettier-ignore
  });
}
const LYING = { role: 'wall', substance: 'concrete', slope: 0, cos: 1, turned: false } as const;

const isAlong = (a: Bar, b: Bar) => Math.abs(a.dir.x * b.dir.x + a.dir.y * b.dir.y) > 0.99 && locate(a, b.at).off < 100;
const topOf = (b: Bar) => b.at.z + b.height / 2;
const footOf = (b: Bar) => b.at.z - b.height / 2;
const STEP = 50; // mm between places looked at

/** One wall from what the roof lies on down to a foundation: its layers, and what is left of its length between openings. */
export interface SolidWall {
  readonly line: Bar;
  readonly layers: readonly { readonly solids: readonly Solid[]; readonly low: number; readonly high: number; readonly run: number }[];
}

export function solidWall(solids: readonly Solid[], on: Bar): SolidWall {
  const own = solids.filter((s) => isAlong(on, s.bar) && footOf(s.bar) < topOf(on));
  const levels = new Map<number, Solid[]>();
  for (const s of own) {
    const k = [...levels.keys()].find((l) => Math.abs(l - s.bar.at.z) < STEP / 2) ?? s.bar.at.z;
    levels.set(k, [...(levels.get(k) ?? []), s]);
  }
  const layers = [...levels.values()].map((of) => {
    const [low, high] = [Math.min(...of.map((s) => footOf(s.bar))), Math.max(...of.map((s) => topOf(s.bar)))];
    return { solids: of, low, high, run: leastRun(on, of, low, high) };
  });
  return { line: on, layers: layers.sort((a, b) => b.high - a.high) };
}

/** mm of a layer at the height where openings take most of it. */
function leastRun(line: Bar, solids: readonly Solid[], low: number, high: number): number {
  const rings = solids.flatMap(({ item }) =>
    item.kind === 'panel' ? [[item.points, ...item.holes].map((r) => r.map((q) => [locate(line, q).t, q.z] as const))] : [],
  );
  const sticks = solids.reduce((s, { item, bar }) => s + (item.kind === 'member' ? bar.run : 0), 0);
  if (!rings.length) return sticks;
  const ts = rings.flat(2).map((p) => p[0]);
  const [from, to] = [Math.min(...ts), Math.max(...ts)];
  const at = (z: number) => {
    let n = 0;
    for (let u = from + STEP / 2; u < to; u += STEP)
      if (rings.some(([outer, ...holes]) => inside(u, z, outer!) && !holes.some((h) => inside(u, z, h)))) n++;
    return n * STEP;
  };
  return sticks + Math.min(...[0.05, 0.3, 0.5, 0.7, 0.9].map((k) => at(low + k * (high - low))));
}

export const inside = (u: number, z: number, ring: readonly (readonly [number, number])[]): boolean => {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if (a[1] > z !== b[1] > z && u < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  });
  return odd;
};

const kN = (solids: readonly Solid[], find: Find) =>
  (solids.reduce((s, { item }) => s + Object.values(itemMass(item, find)).reduce((a, b) => a + b, 0), 0) * G) / 1000;

/** How far apart dowels between timbers may be, mm: the push of the wind goes through every joint of the wall. */
export function dowelsOf(w: SolidWall, sideways: number): Omit<Need, 'kind'> | null {
  const [top] = w.layers;
  if (top!.solids[0]!.item.kind !== 'member') return null;
  const run = Math.min(...w.layers.map((l) => l.run));
  const pieces = Math.max(2, Math.ceil(sideways / dowelHolds(top!.solids[0]!.bar.width).value));
  return { down: sideways, up: 0, pieces, size: Math.max(100, Math.floor(Math.min(MOST_APART, run / pieces) / 50) * 50) };
}
const MOST_APART = 1500; // usual of builders

/** How a wall bears `down` kN of roof and `sideways` kN along itself, layer after layer. */
export function solidPart(
  w: SolidWall,
  find: Find,
  { code, grade, down, sideways, margin, airOf }: { code: CodeId; grade: string; down: number; sideways: number; margin: number; airOf: AirOf }, // prettier-ignore
): PartVerdict {
  const worst = new Map<Check['kind'], Check>();
  const check = (c: Omit<Check, 'use'>) => {
    const use = c.value / c.allowed;
    if (use > (worst.get(c.kind)?.use ?? -1)) worst.set(c.kind, { ...c, use });
  };
  const main = w.layers.reduce((a, b) => (b.high - b.low > a.high - a.low ? b : a));
  const height = w.layers[0]!.high - w.layers.at(-1)!.low;
  let above = 0; // kN
  for (const l of w.layers) {
    const [first] = l.solids;
    above += kN(l.solids, find) * 1.2 * margin;
    const m = find(first!.item.material);
    if (!m || l.run <= 0) continue;
    const area = l.run * first!.bar.width; // mm²
    const pressed = ((down * UNEVEN + above) * 1000) / area;
    const stuff = stuffOf(m);
    if (first!.item.kind === 'member') {
      const a = crushing(code, grade, airOf(first!.item.id));
      check({ kind: 'crushing', value: pressed, allowed: a.value, how: a.how, ref: a.ref, ...(a.damp && { damp: a.damp }) });
    } else if (isMasonry(stuff)) {
      const { press, slide } = masonryHolds(stuff, first!.bar.width, l.high - l.low);
      check({ kind: 'compression', value: pressed, allowed: press.value, how: press.how, ref: press.ref });
      const holds = slide.value * first!.bar.width; // N/mm: kN per m
      check({
        kind: 'rack',
        value: (sideways * 1e3) / l.run,
        allowed: holds,
        how: `${slide.how} × ${first!.bar.width} mm`,
        ref: slide.ref,
      });
    }
  }
  const checks = [...worst.values()];
  const [first] = main.solids;
  return { kind: 'wall', material: first!.item.material, count: 1, id: first!.item.id, use: worstOf(checks), checks, span: height };
}
