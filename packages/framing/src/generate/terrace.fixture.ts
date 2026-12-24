import { add, cross, dot, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { findMaterial } from '../materials/presets';
import type { StickMaterial } from '../materials/materials';
import { isUpright, memberCorners, memberFrame, memberLength } from '../model/geometry';
import type { Item, Member } from '../model/model';
import { AS_MADE } from '../model/pose';
import type { Generated } from './builder';
import type { Obstacle } from './obstacles';
import { fieldsOf, type Field } from './region';
import { generateTerrace, type TerraceSpec } from './terrace';

export const find = (id: string) => findMaterial(id);
export const matOf = (m: Member) => find(m.material) as StickMaterial;

/** A deck of 6 × 3 m, 600 mm over level ground. */
export const deck = (patch: Partial<TerraceSpec> = {}): Generated =>
  generateTerrace(
    {
      pose: { ...AS_MADE, by: vec(0, 0, 600) },
      fields: rect(6000, 3000),
      obstacles: [],
      decking: 'ru-deck-larch-30x140',
      joist: 'ru-50x150',
      joistSpacing: 400,
      beam: 'ru-50x200',
      plies: 2,
      beams: 2,
      bay: 2000,
      piles: { material: 'ru-pile-screw-108x4', length: 2500, cap: 250 },
      trimmers: 1,
      frame: 'stacked',
      rail: null,
      steps: null,
      ground: () => -600,
      ...patch,
    },
    find,
    't',
    'Terrace',
  );
export const rect = (l: number, w: number): Field[] => fieldsOf([[0, 0], [l, 0], [l, w], [0, w]], 5); // prettier-ignore
/** Something upright over some heights, by its corners. */
export const thing = (id: string, ring: Obstacle['ring'], from = -600, to = 2000): Obstacle => ({ id, ring, from, to });
export const block = (id: string, x: number, y: number, a: number, b = a, from = -600, to = 2000): Obstacle =>
  thing(id, [[x, y], [x + a, y], [x + a, y + b], [x, y + b]], from, to); // prettier-ignore

/** The corners of convex pieces that an item is made of. */
function pieces(i: Item): Vec3[][] {
  if (i.kind !== 'member') return [];
  const mat = matOf(i);
  if (!i.notches) return [memberCorners(i, mat)];
  const f = memberFrame(i);
  const length = memberLength(i);
  const cuts = [...new Set([0, length, ...i.notches.flatMap((n) => [n.from, n.to])])]
    .filter((t) => t >= 0 && t <= length)
    .sort((a, b) => a - b);
  return cuts.slice(1).map((to, k) => {
    const from = cuts[k]!;
    const mid = (from + to) / 2;
    const deep = (sign: 1 | -1) =>
      Math.max(0, ...i.notches!.filter((n) => Math.sign(n.deep) === sign && n.from < mid && n.to > mid).map((n) => Math.abs(n.deep)));
    const [low, high] = [-mat.height / 2 + deep(-1), mat.height / 2 - deep(1)];
    return [from, to].flatMap((t) =>
      [low, high].flatMap((u) =>
        [-1, 1].map((s) => add(add(add(i.start, scale(f.dir, t)), scale(f.up, u)), scale(f.side, (s * mat.width) / 2))),
      ),
    );
  });
}
/** How deep two convex things are in each other, mm; none when it is not above 0. */
function depth(a: readonly Vec3[], b: readonly Vec3[]): number {
  const edges = (p: readonly Vec3[]) =>
    p.length === 8 ? [sub(p[1]!, p[0]!), sub(p[3]!, p[0]!), sub(p[2]!, p[1]!), sub(p[4]!, p[0]!)] : [];
  const [ea, eb] = [edges(a), edges(b)];
  const faces = (e: readonly Vec3[]) => e.flatMap((x, i) => e.slice(i + 1).map((y) => cross(x, y)));
  const axes = [vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1), ...faces(ea), ...faces(eb), ...ea.flatMap((x) => eb.map((y) => cross(x, y)))];
  let best = Infinity;
  for (const axis of axes) {
    const l = Math.hypot(axis.x, axis.y, axis.z);
    if (l < 1e-3) continue;
    const span = (p: readonly Vec3[]) => {
      const v = p.map((q) => dot(q, axis) / l);
      return [Math.min(...v), Math.max(...v)] as const;
    };
    const [[a0, a1], [b0, b1]] = [span(a), span(b)];
    best = Math.min(best, Math.min(a1, b1) - Math.max(a0, b0));
    if (best <= 0) return best;
  }
  return best;
}
/** Pairs of things that share space, more than a millimetre of it. */
export function overlaps(items: readonly Item[]): string[] {
  const all = items.flatMap((i) => pieces(i).map((p) => ({ i: i as Member, p, box: boxOf(p) })));
  const out: string[] = [];
  all.forEach((a, n) => {
    for (const b of all.slice(n + 1)) {
      if (a.i === b.i || !(['x', 'y', 'z'] as const).every((k) => a.box.min[k] < b.box.max[k] - 1 && b.box.min[k] < a.box.max[k] - 1))
        continue;
      if (depth(a.p, b.p) > 1) out.push(`${a.i.role} ${a.i.id} × ${b.i.role} ${b.i.id}`);
    }
  });
  return out;
}
/** Things of a deck that are where something else stands, in the axes of the deck. */
export function inTheWay(g: Generated, obstacles: readonly Obstacle[], up = 600): string[] {
  return obstacles.flatMap((o) => {
    const solid = o.ring.map(([x, y]) => [vec(x, y, o.from + up), vec(x, y, o.to + up)]);
    const prism = [...solid.map((p) => p[0]!), ...solid.map((p) => p[1]!)];
    return g.items.flatMap((i) =>
      i.kind === 'member' && i.role !== 'pile' && pieces(i).some((p) => depthOfRing(p, prism, o) > 1)
        ? [`${i.role} ${i.id} × ${o.id}`]
        : [],
    );
  });
}
function depthOfRing(a: readonly Vec3[], b: readonly Vec3[], o: Obstacle): number {
  const sides = o.ring.map((p, i) => {
    const q = o.ring[(i + 1) % o.ring.length]!;
    return vec(q[1] - p[1], p[0] - q[0], 0);
  });
  const e = [sub(a[1]!, a[0]!), sub(a[2]!, a[0]!), sub(a[4]!, a[0]!)];
  let best = Infinity;
  for (const axis of [vec(0, 0, 1), vec(1, 0, 0), vec(0, 1, 0), ...sides, ...e]) {
    const l = Math.hypot(axis.x, axis.y, axis.z);
    if (l < 1e-3) continue;
    const v = (p: readonly Vec3[]) => p.map((q) => dot(q, axis) / l);
    const [x, y] = [v(a), v(b)];
    best = Math.min(best, Math.min(Math.max(...x), Math.max(...y)) - Math.max(Math.min(...x), Math.min(...y)));
  }
  return best;
}
const boxOf = (p: readonly Vec3[]) => ({
  min: vec(Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.min(...p.map((q) => q.z))),
  max: vec(Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y)), Math.max(...p.map((q) => q.z))),
});

/** Sticks of the frame, and boards, that rest on fewer than two things: under them, or beside their ends. */
export function loose(items: readonly Item[]): string[] {
  const sticks = items.filter((i): i is Member => i.kind === 'member');
  const boxes = new Map(sticks.map((m) => [m, boxOf(memberCorners(m, matOf(m)))]));
  const frame = sticks.filter((m) => ['joist', 'beam', 'pile'].includes(m.role));
  return sticks
    .filter((m) => ['decking', 'joist', 'beam'].includes(m.role))
    .flatMap((m) => {
      const a = boxes.get(m)!;
      const along = Math.abs(m.end.x - m.start.x) > Math.abs(m.end.y - m.start.y) ? 'x' : 'y';
      const across = along === 'x' ? 'y' : 'x';
      const places = frame.flatMap((o) => {
        const b = boxes.get(o)!;
        if (o === m || !(b.min[across] < a.max[across] - 1 && b.max[across] > a.min[across] + 1)) return [];
        if (o.role !== 'pile' && !isUpright(o)) {
          const same = Math.abs(o.end.x - o.start.x) > Math.abs(o.end.y - o.start.y) ? 'x' : 'y';
          if (same === along) return [];
        }
        const isUnder = Math.abs(b.max.z - a.min.z) < 1 && b.min[along] < a.max[along] - 1 && b.max[along] > a.min[along] + 1;
        const isBeside = m.role !== 'decking' && b.min.z < a.max.z - 20 && b.max.z > a.min.z + 20 && (Math.abs(b.max[along] - a.min[along]) < 1 || Math.abs(b.min[along] - a.max[along]) < 1); // prettier-ignore
        return isUnder || isBeside ? [Math.round((b.min[along] + b.max[along]) / 2)] : [];
      });
      return new Set(places).size < 2 ? [`${m.role} ${m.id}: ${JSON.stringify([m.start, m.end])}`] : [];
    });
}
