import { PRACTICE } from '@buildkit/norms';
import type { StuffId, UseClass } from '@buildkit/physics';
import { add, dot, RAD, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { floorOf } from '../assembly/steps';
import type { HouseSpec } from '../generate/walls';
import { housesOf } from '../heat/envelope';
import { blockOf, type Block } from '../joints/touch';
import { panelThickness, stuffOf, type Material, type PanelMaterial, type StickMaterial } from '../materials/materials';
import { boundsOf, itemPoints, panelFrame, type Bounds, type Frame } from '../model/geometry';
import { groundOf } from '../model/ground';
import type { FramingModel, Item, Panel } from '../model/model';

/**
 * Where each piece of wood stands, read off the model: whether rain reaches it, whether it lies on
 * concrete or near the ground, or stays in a dry room. Every face is looked at in a few spots: what is
 * right in front of a spot hides it, and what is over it keeps the rain off.
 */

/** Why a piece is in its class, the worst first. */
export const WHYS = ['ground', 'splash', 'stays', 'rain', 'concrete', 'masonry', 'crawl', 'cold', 'gap', 'roof', 'room', 'dry'] as const;
export type Why = (typeof WHYS)[number];
export const CLASS_OF: Readonly<Record<Why, UseClass>> = {
  ground: '4',
  splash: '3.2',
  stays: '3.2',
  rain: '3.1',
  concrete: '2',
  masonry: '2',
  crawl: '2',
  cold: '2',
  gap: '2',
  roof: '2',
  room: '1',
  dry: '1',
};

/** m². */
export interface Areas {
  readonly all: number;
  readonly ends: number;
  /** Open to view outside and inside. */
  readonly out: number;
  readonly in: number;
}
/** Which ways the rain and the sun come at it. */
export interface Sides {
  readonly sun: boolean;
  readonly shade: boolean;
  readonly flat: boolean;
}
export interface Place {
  readonly why: Why;
  readonly use: UseClass;
  /** What it would be a little higher; the same for what does not touch the ground. */
  readonly raised: UseClass;
  /** mm from the ground to its lowest point. */
  readonly above: number;
  /** Rain reaches some of it. */
  readonly wet: boolean;
  readonly areas: Areas;
  readonly sides: Sides;
}

type Find = (id: string) => Material | undefined;
type Spot = 'poured' | 'wet' | 'room' | 'cold' | 'roof' | 'gap' | 'crawl' | 'concrete' | 'masonry' | 'filled' | 'hidden';

/** A flat face of a piece: spots on it, its area in m², and whether it is an end. */
interface FaceOf {
  readonly n: Vec3;
  readonly at: readonly Vec3[];
  readonly area: number;
  readonly end: boolean;
  /** How wide it is, mm. */
  readonly wide: number;
}

/** Something that hides what is behind it. */
interface Body {
  readonly id: string;
  readonly what: 'concrete' | 'filled' | 'hidden';
  readonly box: Bounds;
  has: (p: Vec3) => boolean;
}
/** Something that keeps rain off. */
type Lid = (from: Vec3, dir: Vec3) => boolean;

const CLOSE = 3; // mm in front of a face where something that touches it is met
const MINERAL: readonly StuffId[] = ['concrete', 'stone', 'mortar', 'lime', 'gravel'];
const STEP = 700; // mm between spots along a face
const MOST = 6; // spots along a face at most

/** What of a model says where its wood stands. */
type Around = Pick<FramingModel, 'items' | 'land' | 'groups'> & Partial<Pick<FramingModel, 'heat'>>;

export function placesOf(model: Around, find: Find, wood: readonly Item[]): ReadonlyMap<string, Place> {
  const ground = groundOf(model);
  const bodies = model.items.flatMap((i) => bodyOf(i, find) ?? []);
  const near = gridOf(bodies);
  // roofs first: they are what most rays meet
  const lids = [...model.items].sort((a, b) => Number(isRoofing(b)) - Number(isRoofing(a))).flatMap((i) => lidOf(i, find) ?? []);
  const rooms = roomsOf(model, find);
  const isDry = (p: Vec3, dir: Vec3) => lids.some((l) => l(p, dir));

  const spotOf = (id: string, p: Vec3, n: Vec3): Spot => {
    const front = add(p, scale(n, CLOSE));
    const over = near(front).filter((b) => b.id !== id && b.has(front));
    // water rises into what lies on concrete; beside it, or with an end in a wall, wood is only damp
    if (over.some((b) => b.what === 'concrete')) return n.z < -0.5 ? 'concrete' : 'masonry';
    if (over.length) return over.find((b) => b.what === 'filled')?.what ?? 'hidden';
    if (n.z > 0.01 && !isDry(front, UP)) return 'poured';
    if (RAIN.some((d) => dot(d, n) > 0.01 && !isDry(front, d))) return 'wet';
    const room = rooms.find((r) => r.over(front));
    if (!room) return 'roof';
    return room.at(front);
  };

  return new Map(
    wood.flatMap((i): [string, Place][] => {
      const faces = facesOf(i, find);
      const points = itemPoints(i, find);
      if (!faces.length || !points.length) return [];
      const above = Math.min(...points.map((p) => p.z - ground(p.x, p.y)));
      return [[i.id, placeOf(faces, above, (p, n) => spotOf(i.id, p, n), model.heat?.north ?? 0)]];
    }),
  );
}

function placeOf(faces: readonly FaceOf[], above: number, spotOf: (p: Vec3, n: Vec3) => Spot, north: number): Place {
  const seen = new Set<Spot>();
  const areas = { all: 0, ends: 0, out: 0, in: 0 };
  const sides = { sun: false, shade: false, flat: false };
  const looked = faces.map((f) => ({ f, spots: f.at.map((p) => spotOf(p, f.n)) }));
  const isWet = (spots: readonly Spot[]) => spots.includes('wet') || spots.includes('poured');
  const wet = looked.some((l) => isWet(l.spots));
  // boards are painted on the side that rain sees, sticks all round
  const isFaced = (f: FaceOf, spots: readonly Spot[]) => f.wide < Infinity || !wet || isWet(spots);
  for (const { f, spots } of looked) {
    const share = (...of: readonly Spot[]) => (f.area * spots.filter((s) => of.includes(s)).length) / spots.length;
    for (const s of spots) seen.add(s);
    areas.all += f.area;
    if (f.end) areas.ends += f.area;
    areas.in += share('room');
    if (isFaced(f, spots)) areas.out += share('poured', 'wet', 'roof', 'gap', 'cold', 'crawl');
    if (!isWet(spots)) continue;
    if (f.n.z > 0.5 && f.wide >= PRACTICE.ledge.value) sides.flat ||= spots.includes('poured');
    else if (Math.abs(f.n.z) <= 0.5) sides[isSunny(f.n, north) ? 'sun' : 'shade'] = true;
  }
  const raised: Why =
    wet && above < PRACTICE.splash.value
      ? 'splash'
      : sides.flat
        ? 'stays'
        : wet
          ? 'rain'
          : (WHYS.find((w) => seen.has(w as Spot)) ?? (seen.has('filled') ? 'dry' : 'cold'));
  const why = above < TOUCHING ? 'ground' : raised;
  return { why, use: CLASS_OF[why], raised: CLASS_OF[raised], above, wet, areas, sides };
}
const TOUCHING = 10; // mm

/** Towards the side from where most sun and rain come. */
function isSunny(n: Vec3, north: number): boolean {
  const compass = Math.atan2(n.x, n.y) / RAD - north;
  const off = Math.abs(((compass - 225) % 360) + 360) % 360;
  return Math.min(off, 360 - off) <= PRACTICE.sunny.value;
}

const UP = vec(0, 0, 1);
/** Rain driven by wind from eight sides; as ways up to where it comes from. */
const RAIN: readonly Vec3[] = Array.from({ length: 8 }, (_, i) => {
  const [a, up] = [i * 45 * RAD, PRACTICE.rainSlope.value * RAD];
  return vec(Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up));
});

// ---- faces

const spread = (half: number): number[] => {
  const n = Math.min(MOST, Math.max(1, Math.round((2 * half) / STEP)));
  return Array.from({ length: n }, (_, i) => -half + ((i + 0.5) * 2 * half) / n);
};

function facesOf(i: Item, find: Find): FaceOf[] {
  if (i.kind === 'member') {
    const mat = find(i.material);
    return mat?.kind === 'stick' ? stickFaces(blockOf(i, mat), mat) : [];
  }
  if (i.kind !== 'panel') return [];
  const mat = find(i.material);
  return mat && mat.kind !== 'stick' ? panelFaces(i, mat) : [];
}

function stickFaces({ mid, axes: [dir, up, side], half: [l, h, w] }: Block, mat: StickMaterial): FaceOf[] {
  // a round log has less of a surface than the square round it, by as much on every side
  const round = mat.profile?.shape === 'round' ? Math.PI / 4 : 1;
  const long = (n: Vec3, off: number, half: number): FaceOf => ({
    n,
    at: spread(l).map((s) => add(add(mid, scale(dir, s)), scale(n, off))),
    area: (round * 4 * l * half) / 1e6,
    end: false,
    wide: 2 * half,
  });
  const end = (n: Vec3): FaceOf => ({
    n,
    at: [add(mid, scale(n, l))],
    area: (round * 4 * h * w) / 1e6,
    end: true,
    wide: 2 * Math.min(h, w),
  });
  return [long(up, h, w), long(scale(up, -1), h, w), long(side, w, h), long(scale(side, -1), w, h), end(dir), end(scale(dir, -1))];
}

/** Both sides of a surface; the edges of its boards are added with the amounts. */
function panelFaces(p: Panel, mat: PanelMaterial): FaceOf[] {
  const flat = flatOf(p);
  const thick = panelThickness(p, mat);
  const { u, v } = flat.size;
  const at = spread((u[1] - u[0]) / 2).flatMap((s) =>
    spread((v[1] - v[0]) / 2).flatMap((t) => {
      const [x, y] = [(u[0] + u[1]) / 2 + s, (v[0] + v[1]) / 2 + t];
      return flat.inside(x, y) ? [add(add(scale(flat.frame.dir, x), scale(flat.frame.up, y)), scale(flat.frame.side, flat.level))] : [];
    }),
  );
  if (!at.length) return [];
  const face = (n: Vec3, off: number): FaceOf => ({
    n,
    at: at.map((q) => add(q, scale(flat.frame.side, off))),
    area: flat.area / 1e6,
    end: false,
    wide: Infinity,
  });
  return [face(flat.frame.side, thick), face(scale(flat.frame.side, -1), 0)];
}

// ---- what is in front, and what is over

interface FlatPanel {
  readonly frame: Frame;
  readonly level: number;
  readonly size: { readonly u: readonly [number, number]; readonly v: readonly [number, number] };
  /** mm². */
  readonly area: number;
  inside: (u: number, v: number) => boolean;
}
type Ring = readonly (readonly [number, number])[];
function flatOf(p: Panel): FlatPanel {
  const frame = panelFrame(p);
  const ring = (r: readonly Vec3[]): Ring => r.map((q) => [dot(q, frame.dir), dot(q, frame.up)] as const);
  const [outer, ...holes] = [p.points, ...p.holes].map(ring) as [Ring, ...Ring[]];
  const range = (k: 0 | 1) => [Math.min(...outer.map((q) => q[k])), Math.max(...outer.map((q) => q[k]))] as const;
  const size = { u: range(0), v: range(1) };
  return {
    frame,
    level: dot(p.points[0]!, frame.side),
    size,
    area: Math.max(0, shoelace(outer) - holes.reduce((s, h) => s + shoelace(h), 0)),
    inside: (u, v) =>
      u >= size.u[0] && u <= size.u[1] && v >= size.v[0] && v <= size.v[1] && isIn(outer, u, v) && !holes.some((h) => isIn(h, u, v)),
  };
}
const shoelace = (r: Ring): number =>
  Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * y, 0)) / 2;
const isIn = (r: Ring, x: number, y: number): boolean =>
  r.reduce((odd, [x1, y1], i) => {
    const [x0, y0] = r[(i || r.length) - 1]!;
    return y1 > y !== y0 > y && x < ((x0 - x1) * (y - y1)) / (y0 - y1) + x1 ? !odd : odd;
  }, false);

function bodyOf(i: Item, find: Find): Body | null {
  if (i.kind === 'part') return null;
  if (i.kind === 'box') {
    const max = add(i.origin, i.size);
    return { id: i.id, what: 'hidden', box: { min: i.origin, max }, has: () => true };
  }
  const mat = find(i.material);
  if (!mat) return null;
  const what = mat.kind === 'block' || MINERAL.includes(stuffOf(mat)) ? 'concrete' : i.role === 'insulation' ? 'filled' : 'hidden';
  if (i.kind === 'member') {
    if (mat.kind !== 'stick') return null;
    const { mid, axes, half } = blockOf(i, mat);
    const reach = (k: 'x' | 'y' | 'z') => axes.reduce((s, a, n) => s + Math.abs(a[k]) * half[n]!, 0);
    const r = vec(reach('x'), reach('y'), reach('z'));
    return {
      id: i.id,
      what,
      box: { min: sub(mid, r), max: add(mid, r) },
      has: (p) => axes.every((a, n) => Math.abs(dot(sub(p, mid), a)) <= half[n]! + 0.5),
    };
  }
  if (mat.kind === 'stick') return null;
  const flat = flatOf(i);
  const thick = panelThickness(i, mat);
  const box = boundsOf([...i.points, ...i.points.map((p) => add(p, scale(flat.frame.side, thick)))])!;
  return {
    id: i.id,
    what,
    box,
    has: (p) => {
      const d = dot(p, flat.frame.side) - flat.level;
      // films are thinner than the way to them
      return d >= -CLOSE && d <= thick + CLOSE && flat.inside(dot(p, flat.frame.dir), dot(p, flat.frame.up));
    },
  };
}

/** Bodies near a place: sticks by the cells they are in, the few large surfaces one by one. */
function gridOf(bodies: readonly Body[]): (p: Vec3) => readonly Body[] {
  const cells = new Map<string, Body[]>();
  const large: Body[] = [];
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const cell = (v: number) => Math.floor(v / CELL);
  for (const b of bodies) {
    const from = [cell(b.box.min.x - CLOSE), cell(b.box.min.y - CLOSE), cell(b.box.min.z - CLOSE)] as const;
    const to = [cell(b.box.max.x + CLOSE), cell(b.box.max.y + CLOSE), cell(b.box.max.z + CLOSE)] as const;
    if ((to[0] - from[0] + 1) * (to[1] - from[1] + 1) * (to[2] - from[2] + 1) > 60) {
      large.push(b);
      continue;
    }
    for (let x = from[0]; x <= to[0]; x++)
      for (let y = from[1]; y <= to[1]; y++)
        for (let z = from[2]; z <= to[2]; z++) cells.set(key(x, y, z), [...(cells.get(key(x, y, z)) ?? []), b]);
  }
  return (p) => [...(cells.get(key(cell(p.x), cell(p.y), cell(p.z))) ?? []), ...large].filter((b) => isWithin(b.box, p));
}
const CELL = 600; // mm
const isWithin = ({ min, max }: Bounds, p: Vec3): boolean =>
  p.x >= min.x - CLOSE &&
  p.x <= max.x + CLOSE &&
  p.y >= min.y - CLOSE &&
  p.y <= max.y + CLOSE &&
  p.z >= min.z - CLOSE &&
  p.z <= max.z + CLOSE;

const isRoofing = (i: Item): boolean => i.kind === 'panel' && i.role === 'covering';

/** Surfaces, containers and walls of timber keep rain off; other sticks are too narrow. */
function lidOf(i: Item, find: Find): Lid | null {
  if (i.kind === 'box') return boxLid({ min: i.origin, max: add(i.origin, i.size) });
  if (i.kind === 'member') {
    const mat = find(i.material);
    if (i.role !== 'course' || mat?.kind !== 'stick') return null;
    return boxLid(bodyOf(i, find)!.box);
  }
  if (i.kind !== 'panel') return null;
  const flat = flatOf(i);
  const { side, dir, up } = flat.frame;
  const mid = [(flat.size.u[0] + flat.size.u[1]) / 2, (flat.size.v[0] + flat.size.v[1]) / 2] as const;
  // ridge caps and the trims of its edges are not drawn
  const more = isRoofing(i) ? PRACTICE.trims.value : 0;
  const inward = (v: number, to: number) => (Math.abs(v - to) <= more ? to : v - Math.sign(v - to) * more);
  return (from, d) => {
    const toward = dot(d, side);
    if (Math.abs(toward) < 1e-6) return false;
    const t = (flat.level - dot(from, side)) / toward;
    if (t <= 0) return false;
    const p = add(from, scale(d, t));
    return flat.inside(inward(dot(p, dir), mid[0]), inward(dot(p, up), mid[1]));
  };
}
const boxLid =
  ({ min, max }: Bounds): Lid =>
  (from, d) => {
    let [near, far] = [0, Infinity];
    for (const k of ['x', 'y', 'z'] as const) {
      if (Math.abs(d[k]) < 1e-9) {
        if (from[k] < min[k] || from[k] > max[k]) return false;
        continue;
      }
      const [a, b] = [(min[k] - from[k]) / d[k], (max[k] - from[k]) / d[k]];
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return near < far;
  };

// ---- rooms

interface Room {
  /** Whether a place is over the plan of the house, or right beside it. */
  over: (p: Vec3) => boolean;
  at: (p: Vec3) => 'room' | 'cold' | 'roof' | 'gap' | 'crawl';
}
const BESIDE = 400; // mm: the layers outside the frame

function roomsOf(model: Around, find: Find): Room[] {
  const wool = model.items.filter((i): i is Panel => i.kind === 'panel' && i.role === 'insulation');
  const flats = wool.map((p) => ({ p, flat: flatOf(p) }));
  return housesOf(model).map((h) => {
    const { origin: o, length: L, width: W, top } = h.footprint;
    const floor = floorOf(model.items, h.id, h.made.with as unknown as HouseSpec, find);
    const isWarm = wool.some((i) => i.group === h.id);
    const isInside = (p: Vec3, by = 0) => p.x > o.x - by && p.x < o.x + L + by && p.y > o.y - by && p.y < o.y + W + by;
    // insulation between here and the rooms below
    const under = (p: Vec3) =>
      flats.some(({ flat: f }) => Math.abs(f.frame.side.z) > 0.2 && levelAt(f, p) < p.z && levelAt(f, p) > floor && isUnder(f, p));
    return {
      over: (p) => isInside(p, BESIDE),
      at: (p) => {
        if (p.z < floor) return 'crawl';
        if (!isInside(p)) return p.z > top ? 'roof' : 'gap';
        return isWarm && !(p.z > top && under(p)) ? 'room' : 'cold';
      },
    };
  });
}
/** Where a slope is right above or below a place. */
const levelAt = (f: FlatPanel, p: Vec3): number => (f.level - f.frame.side.x * p.x - f.frame.side.y * p.y) / f.frame.side.z;
const isUnder = (f: FlatPanel, p: Vec3): boolean => {
  const q = vec(p.x, p.y, levelAt(f, p));
  return f.inside(dot(q, f.frame.dir), dot(q, f.frame.up));
};
