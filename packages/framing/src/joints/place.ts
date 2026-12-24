import { hull, type Flat } from '@buildkit/geometry';
import { add, cross, dot, scale, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material, StickMaterial } from '../materials/materials';
import type { Solid } from '../model/solid';
import { connectorEye, connectorPlaced } from './connected';
import { APART, EDGE, isToed, sizesOf, STRAP, strappedOf, type Fixed, type Strapped } from './fixing';
import { besidePlaced } from './side';
import { blockIn, blockOf, reach, thickness, type Block, type Joint } from './touch';

/** One screw, nail or bolt where it goes, from its head to its end; mm. */
export interface Placed {
  readonly from: Vec3;
  readonly to: Vec3;
  readonly d: number;
}
/** A flat piece of steel, a strap or a side of a connector: its middle, half of its length up, half of its width across, and which way it faces. */
export interface PlacedPlate {
  readonly mid: Vec3;
  readonly up: Vec3;
  readonly across: Vec3;
  readonly out: Vec3;
  /** A block of wood instead. */
  readonly isWood?: boolean;
}
export interface Placement {
  readonly fasteners: readonly Placed[];
  readonly plates: readonly PlacedPlate[];
}

type Find = (id: string) => Material | undefined;
const CLOSEST = 1.25; // half of the way between two of them, in their Ø, however small the place
const LEAN = Math.PI / 6; // of a slanted nail to the side it goes in at

const spread = (n: number, half: number): number[] => (n < 2 ? [0] : Array.from({ length: n }, (_, i) => -half + (2 * half * i) / (n - 1)));
/** Half of the room for fasteners in a face `half` wide. */
const room = (half: number) => Math.max(half - EDGE, half * 0.4);

/** Places `n` in a patch: in two rows when there is room, else in one along its longer side, in turn left and right so that the wood does not split. */
function patch(n: number, d: number, a: number, b: number): [number, number][] {
  if (a < b) return patch(n, d, b, a).map(([p, q]) => [q, p]);
  const rows = n >= 4 && b >= 30 ? 2 : 1;
  const inRow = Math.ceil(n / rows);
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / inRow);
    const here = Math.min(inRow, n - row * inRow);
    return [
      spread(here, Math.max(room(a), CLOSEST * d * (here - 1)))[i % inRow]!,
      rows === 1 ? (n > 1 ? (i % 2 ? 1 : -1) * Math.min(8, 0.4 * b) : 0) : (row ? 1 : -1) * room(b),
    ];
  });
}

/** The place where two sticks really touch, in the face between them: its middle off `at`, and half its size. */
function contact(
  { at, dir: n, gap }: Joint,
  u: Vec3,
  v: Vec3,
  a: Block,
  b: Block,
): { mid: readonly [number, number]; half: readonly [number, number] } {
  const isIn = (k: Block, p: Vec3) => k.axes.every((x, i) => Math.abs(dot(sub(p, k.mid), x)) <= k.half[i]! + 0.5);
  const wide = [u, v].map((x) => Math.min(LOOK, 2 * Math.min(reach(a, x), reach(b, x)))) as [number, number];
  const [low, high]: [[number, number], [number, number]] = [
    [Infinity, Infinity],
    [-Infinity, -Infinity],
  ];
  for (let i = -STEPS; i <= STEPS; i++)
    for (let k = -STEPS; k <= STEPS; k++) {
      const spot = [(i / STEPS) * wide[0], (k / STEPS) * wide[1]] as const;
      const p = add(at, add(scale(u, spot[0]), scale(v, spot[1])));
      if (!isIn(a, sub(p, scale(n, 6))) || !isIn(b, add(p, scale(n, gap + 12)))) continue;
      spot.forEach((s, x) => ([low[x], high[x]] = [Math.min(low[x]!, s), Math.max(high[x]!, s)]));
    }
  if (low[0] > high[0]) return { mid: [0, 0], half: [wide[0] / 2, wide[1] / 2] };
  return { mid: [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2], half: [(high[0] - low[0]) / 2, (high[1] - low[1]) / 2] };
}
const LOOK = 250; // mm to each side
const STEPS = 12;

/** Across a stick where it is thinnest, of the ways that are not `n`. */
function thinWay(b: Block, n: Vec3): Vec3 {
  const [, up, side] = b.axes;
  const ways = [up, side].filter((a) => Math.abs(dot(a, n)) < 0.9);
  return ways.reduce((p, q) => (reach(b, q) < reach(b, p) ? q : p));
}

/** Where every fastener of a joint goes. */
export function placement({ joint: j, fixing: f }: Fixed, find: Find): Placement {
  const first = blockIn(j, j.first, find);
  const second = blockIn(j, j.second, find);
  if (!first) return { fasteners: [], plates: [] };
  const n = j.dir;
  const straight = (at: Vec3, out: number, length = f.length): Placed => {
    const from = sub(at, scale(n, out));
    return { from, to: add(from, scale(n, length)), d: f.d };
  };
  const through = sizesOf(j, find).through - j.gap; // of the first stick alone
  // two directions in the face where they touch: along the first stick when it lies there, and across
  const lying = Math.abs(dot(first.axes[0], n)) < 0.9 ? first : (second ?? first);
  const u = unit(sub(lying.axes[0], scale(n, dot(lying.axes[0], n)))) ?? vec(1, 0, 0);
  const v = cross(n, u);
  const free = { mid: [0, 0], half: [reach(first, u), reach(first, v)] } as const;
  const { mid, half } = second ? contact(j, u, v, first, second) : free;
  // of sticks that lie along each other the length is known, and longer than what was looked at
  const [midU, midV] = j.run > 0 ? [0, mid[1]] : mid;
  const middle = add(j.at, add(scale(u, midU), scale(v, midV)));
  const on = (a: number, b: number) => add(middle, add(scale(u, a), scale(v, b)));

  if (j.kind === 'side') return besidePlaced(j, f, find);
  if (f.by === 'connector') return connectorPlaced(j, f, middle, find);
  // clips sit in the grooves of the boards, out of sight
  if (f.by === 'clips') return { fasteners: [], plates: [] };
  if (f.by === 'straps') {
    const s = strappedOf(j, find);
    return s ? strapped(s, j.at, f) : { fasteners: [], plates: [] };
  }
  if (j.run > 0) {
    // along each other: one after another, from side to side when there is room
    const side = j.kind === 'plies' ? room(half[1]) : Math.min(20, half[1] * 0.4);
    return { plates: [], fasteners: spread(f.count, room(j.run / 2)).map((a, i) => straight(on(a, i % 2 ? side : -side), through)) }; // prettier-ignore
  }
  if (j.kind === 'pile') {
    // through the plate on its head, which is wider than the pile
    const boards = (axis: Vec3) => (second && Math.abs(dot(second.axes[0], axis)) < 0.5 ? (j.plies ?? 1) : 1);
    const plate = (axis: Vec3) =>
      Math.min(j.first.cap ? j.first.cap / 2 : reach(first, axis), second ? boards(axis) * reach(second, axis) : Infinity);
    const [head, other] = [plate(u), plate(v)];
    return {
      plates: [],
      fasteners: patch(f.count, f.d, head, other).map(([a, b]) => straight(add(j.at, add(scale(u, a), scale(v, b))), through)),
    };
  }
  if (!isToed({ joint: j, fixing: f })) {
    const out = f.by === 'bolts' ? through + 8 : through;
    return { plates: [], fasteners: patch(f.count, f.d, half[0], half[1]).map(([a, b]) => straight(on(a, b), out)) };
  }
  // slanted: from the sides of the first stick near its end, in turn from one and from the other
  const across = thinWay(first, n);
  const run = unit(cross(n, across))!;
  const start = (f.length / 3) * Math.cos(LEAN);
  // on the middle line of the first stick, so that they start at its sides
  const axisPoint = add(middle, scale(across, dot(sub(first.mid, middle), across)));
  const places = spread(Math.ceil(f.count / 2), room(Math.min(Math.abs(dot(run, u)) > 0.5 ? half[0] : half[1], 60)));
  const fasteners = Array.from({ length: f.count }, (_, i): Placed => {
    const s = i % 2 ? -1 : 1;
    const offset = places[Math.floor(i / 2)]! + (i % 2 ? 8 : -8);
    const from = add(add(axisPoint, scale(across, s * reach(first, across))), add(scale(run, offset), scale(n, -start)));
    const way = add(scale(n, Math.cos(LEAN)), scale(across, -s * Math.sin(LEAN)));
    return { from, to: add(from, scale(way, f.length)), d: f.d };
  });
  return { plates: [], fasteners };
}

/** Two straps over the sides of a beam and a post, whichever of them is on top. */
function strapped({ beam, post, thick, columns }: Strapped, at: Vec3, f: { d: number; length: number; count: number }): Placement {
  const [along, up3, side] = beam.axes;
  const out = Math.abs(up3.z) > Math.abs(side.z) ? side : up3;
  const isUnder = post.mid.z < beam.mid.z ? 1 : -1;
  const rows = Math.ceil(f.count / columns);
  const across = room(reach(post, along));
  // from the edge that touches: the farthest row first
  const top = Math.min(thickness(beam, vec(0, 0, 1)) - EDGE, STRAP.end + APART * (rows - 1));
  const bottom = -STRAP.end - APART * (rows - 1);
  const head = thick / 2 + STRAP.thick + 8;
  const fasteners = [1, -1].flatMap((way) =>
    Array.from({ length: f.count }, (_, i): Placed => {
      const row = Math.floor(i / columns);
      const here = Math.min(columns, f.count - row * columns);
      const z = way > 0 ? top - APART * row : bottom + APART * row;
      const mid = add(at, add(scale(along, spread(here, across)[i % columns]!), vec(0, 0, z * isUnder)));
      return { from: add(mid, scale(out, head)), to: add(mid, scale(out, head - f.length)), d: f.d };
    }),
  );
  const [high, low] = [top + EDGE, bottom - EDGE];
  const plates = [1, -1].map((s): PlacedPlate => ({
    mid: add(at, add(scale(out, s * (thick / 2 + STRAP.thick / 2)), vec(0, 0, (isUnder * (high + low)) / 2))),
    up: vec(0, 0, (high - low) / 2),
    across: scale(along, Math.min(f.count, columns) > 1 ? across + EDGE : STRAP.width / 2),
    out: scale(out, STRAP.thick / 2),
  }));
  return { fasteners, plates };
}

/** Fasteners and steel plates as one body, to be seen between the sticks. */
export function placementSolid(all: readonly Placement[]): Solid {
  const positions: Vec3[] = [];
  const triangles: number[] = [];
  const skin = (a: readonly Vec3[], b: readonly Vec3[]) => {
    const [at, k] = [positions.length, a.length];
    positions.push(...a, ...b);
    for (let i = 0; i < k; i++) {
      const next = (i + 1) % k;
      triangles.push(at + i, at + next, at + k + i, at + next, at + k + next, at + k + i);
      if (i > 1) triangles.push(at, at + i, at + i - 1, at + k, at + k + i - 1, at + k + i);
    }
  };
  for (const { fasteners, plates } of all) {
    for (const { from, to, d } of fasteners) {
      const n = unit(sub(to, from))!;
      const u = unit(cross(n, Math.abs(n.z) > 0.9 ? vec(1, 0, 0) : vec(0, 0, 1)))!;
      const v = cross(n, u);
      const ring = (p: Vec3, r: number) =>
        Array.from({ length: 6 }, (_, i) =>
          add(p, add(scale(u, r * Math.cos((i * Math.PI) / 3)), scale(v, r * Math.sin((i * Math.PI) / 3)))),
        );
      skin(ring(from, d / 2), ring(to, d / 2));
      skin(ring(sub(from, scale(n, d / 2)), d), ring(from, d)); // the head
    }
    for (const { mid, up, across, out } of plates) {
      const face = (s: number) =>
        ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).map(([a, b]) => add(add(mid, scale(out, s)), add(scale(across, a), scale(up, b)))); // prettier-ignore
      skin(face(-1), face(1));
    }
  }
  return { positions, triangles };
}

export interface JointDrawing {
  /** Outlines of the sticks and of the steel, what is sawn out, and the fasteners, on a sheet whose y goes up; mm from the joint. */
  readonly sticks: readonly { readonly id: string; readonly outline: readonly Flat[] }[];
  readonly plates: readonly (readonly Flat[])[];
  readonly cuts: readonly (readonly Flat[])[];
  readonly fasteners: readonly { readonly from: Flat; readonly to: Flat; readonly d: number }[];
}

/** A joint as seen from `eye`, square to the paper. */
export function drawing(fixed: Fixed, find: Find, eye: Vec3): JointDrawing {
  const { at } = fixed.joint;
  const flatUp = Math.abs(eye.z) > 0.9 ? vec(0, 1, 0) : vec(0, 0, 1);
  const up = unit(sub(flatUp, scale(eye, dot(flatUp, eye))))!;
  const right = cross(up, eye);
  const flat = (p: Vec3): Flat => [dot(sub(p, at), right), dot(sub(p, at), up)];
  const box = (mid: Vec3, axes: readonly Vec3[]) =>
    hull([0, 1, 2, 3, 4, 5, 6, 7].map((k) => flat(axes.reduce((p, a, i) => add(p, scale(a, k & (1 << i) ? 1 : -1)), mid))));
  const sticks = [fixed.joint.second, fixed.joint.first].flatMap((m) => {
    const b = blockIn(fixed.joint, m, find);
    if (!m || !b) return [];
    return [{ id: m.id, outline: box(b.mid, b.axes.map((a, i) => scale(a, b.half[i]!))) }]; // prettier-ignore
  });
  const { fasteners, plates } = placement(fixed, find);
  const shapes = plates.map(({ mid, up: u, across, out, isWood }) => ({ isWood, outline: box(mid, [u, across, out]) }));
  return {
    sticks: [...sticks, ...shapes.flatMap((s, i) => (s.isWood ? [{ id: `block-${i}`, outline: s.outline }] : []))],
    cuts: cutsIn(fixed, find).map((ring) => hull(ring.map(flat))),
    plates: shapes.flatMap((s) => (s.isWood ? [] : [s.outline])),
    fasteners: fasteners.map((f) => ({ from: flat(f.from), to: flat(f.to), d: f.d })),
  };
}

/** What is sawn out, on the middle of each stick. */
function cutsIn({ joint: j, cut }: Fixed, find: Find): readonly (readonly Vec3[])[] {
  if (!cut?.isMade) return [];
  return cut.sawn.flatMap(({ id, cutout: { outline, face } }) => {
    const m = [j.first, j.second].find((x) => x?.id === id);
    const mat = m && (find(m.material) as StickMaterial | undefined);
    if (!m || !mat) return [];
    const b = blockOf(m, mat);
    const up = b.axes[(face === 'wide') === mat.height >= mat.width ? 1 : 2];
    return [outline.map(([x, y]) => add(b.mid, add(scale(b.axes[0], x - b.half[0]), scale(up, y))))];
  });
}

/** From where a joint shows best: along the stick that something lies across, so that both and the fastener are seen. */
export function bestEye(fixed: Fixed, find: Find): Vec3 {
  const { joint: j } = fixed;
  const first = find(j.first.material) as StickMaterial;
  // into a hanger from the side of the joist, where its nails are
  if (fixed.fixing.part) return fromFront(connectorEye(fixed, find));
  // bolts from their heads: how far apart they are is what matters
  if (fixed.fixing.by === 'bolts') return fromFront(j.dir);
  // a block beside its post, with the beam on it
  if (fixed.fixing.by === 'block') return fromFront(j.along);
  // slanted ones along the face they lean in
  if (isToed(fixed)) return fromFront(cross(j.dir, thinWay(blockOf(j.first, first), j.dir)));
  const mat = j.second && find(j.second.material);
  const axes = [...(j.second && mat?.kind === 'stick' ? blockOf(j.second, mat).axes : []), j.along];
  const side = axes.find((a) => Math.abs(dot(a, j.dir)) < 0.3) ?? cross(j.dir, j.along);
  return fromFront(j.run > 0 ? cross(j.dir, side) : side);
}
/** From the front or the right, not from behind. */
function fromFront(way: Vec3): Vec3 {
  const eye = unit(way)!;
  return eye.y > 1e-6 || (Math.abs(eye.y) <= 1e-6 && eye.x < 0) ? scale(eye, -1) : eye;
}
