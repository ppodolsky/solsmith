import { add, dot, scale, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { areaVector, boundsOf, panelArea, panelExtent, panelFrame } from '../model/geometry';
import type { Material, UnitMaterial } from '../materials/materials';
import type { FramingModel, Group, Item, Panel, Role } from '../model/model';
import { ownWay } from '../model/pose';
import { coatsThickness } from '../generate/coats';
import { facingOf } from '../generate/place';
import { courseOf, type HouseSpec, type WallSide } from '../generate/walls';
import { lookAt, type Slice } from './stack';

/** What keeps the heat in: every surface between the rooms and the outside, read from the model. */
export const FACE_KINDS = ['wall', 'roof', 'ceiling', 'floor', 'slab'] as const;
export type FaceKind = (typeof FACE_KINDS)[number];

export interface Face {
  readonly id: string;
  readonly kind: FaceKind;
  readonly side?: WallSide;
  /** m² without windows and doors. */
  readonly area: number;
  /** Of `area`, what is over the walls under a roof: nothing is drawn there, it is taken for the wall below. */
  readonly above: number;
  /** ° the outside looks to, clockwise from the far side of the drawing; and from the sky, 90 for a wall. */
  readonly looks: number;
  readonly tilt: number;
  /** From the room outwards. */
  readonly slices: readonly Slice[];
}
export interface Unit {
  readonly id: string;
  readonly kind: 'window' | 'door';
  readonly side: WallSide;
  readonly material: UnitMaterial;
  /** m². */
  readonly area: number;
  readonly width: number;
  readonly height: number;
  readonly looks: number;
}
export type Missing = 'lid' | 'floor' | 'units' | 'walls';

export interface Envelope {
  readonly house: string;
  readonly name: string;
  readonly spec: HouseSpec;
  readonly faces: readonly Face[];
  readonly units: readonly Unit[];
  /** m² of openings with nothing in them. */
  readonly open: number;
  /** What a warm house has and this one does not. */
  readonly missing: readonly Missing[];
  /** m³ and m² of the rooms. */
  readonly volume: number;
  readonly floor: number;
  /** m of the edge of the floor. */
  readonly edge: number;
}

type Find = (id: string) => Material | undefined;
export type HouseGroup = Group & { readonly footprint: NonNullable<Group['footprint']>; readonly made: NonNullable<Group['made']> };

/** Houses whose heat can be counted. */
export const housesOf = (model: Pick<FramingModel, 'groups'>): readonly HouseGroup[] =>
  model.groups.filter((g): g is HouseGroup => g.made?.by === 'house' && !!g.footprint);

const sideOf = ({ x, y }: Vec3): WallSide => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'back' : 'front');
const LOOKS: Readonly<Record<WallSide, number>> = { back: 0, right: 90, front: 180, left: 270 };
const UP = vec(0, 0, 1);
/** Roles of layers a slope of a roof can be told by. */
const SLOPED: readonly Role[] = ['covering', 'sheathing', 'membrane', 'insulation', 'vapour', 'lining'];

export function envelopeOf(model: Pick<FramingModel, 'items' | 'groups'>, house: HouseGroup, find: Find): Envelope {
  const spec = house.made.with as unknown as HouseSpec;
  const items = model.items.filter((i) => i.group === house.id);
  const { origin: o, length: L, width: W, top } = house.footprint;
  const { depth, skin, floor, low, lid } = levelsOf(items, spec, top, find);
  const missing = new Set<Missing>();
  const faces: Face[] = [];
  const units: Unit[] = [];
  let open = 0;

  // ---- walls: seen between the corners, counted from corner to corner
  // named as the house has them, however it stands in the drawing
  const facing = facingOf(spec.place);
  const planes: { side: WallSide; at: Vec3; u: Vec3; out: Vec3; run: number }[] = [
    { side: 'front', at: vec(o.x, o.y, floor), u: vec(1, 0, 0), out: vec(0, -1, 0), run: L },
    { side: 'right', at: vec(o.x + L, o.y, floor), u: vec(0, 1, 0), out: vec(1, 0, 0), run: W },
    { side: 'back', at: vec(o.x + L, o.y + W, floor), u: vec(-1, 0, 0), out: vec(0, 1, 0), run: L },
    { side: 'left', at: vec(o.x, o.y + W, floor), u: vec(0, -1, 0), out: vec(-1, 0, 0), run: W },
  ];
  const roof = spec.ceiling ? null : roofOver(model, house, find);
  for (const p of planes) {
    const side = sideOf(ownWay(facing, p.out));
    const seen = lookAt(items, { ...p, v: UP, from: [depth, 0], to: [p.run - depth, lid - floor], deep: [-depth - skin - 1, 1000] }, find);
    const mine = items.flatMap((i): Unit[] => {
      if (i.kind !== 'panel' || (i.role !== 'window' && i.role !== 'door')) return [];
      const m = find(i.material);
      const n = unit(areaVector(i.points));
      if (m?.kind !== 'unit' || !n || dot(n, p.out) < 0.99) return [];
      const { across, along } = panelExtent(i);
      return [{ id: i.id, kind: i.role, side, material: m, area: panelArea(i) / 1e6, width: across, height: along, looks: LOOKS[p.side] }];
    });
    units.push(...mine);
    const gross = (p.run * (lid - floor)) / 1e6;
    const above = roof ? gap(roof, p, top) / 1e6 : 0;
    const holes = mine.reduce((s, u) => s + u.area, 0);
    const empty = (seen?.open ?? 0) * (((p.run - 2 * depth) * (lid - floor)) / 1e6);
    open += empty;
    if (!seen) {
      missing.add('walls');
      continue;
    }
    faces.push({
      id: side,
      kind: 'wall',
      side,
      area: Math.max(0, gross - holes - empty) + above,
      above,
      looks: LOOKS[p.side],
      tilt: 90,
      slices: seen.slices,
    });
  }
  if (open > 0.05) missing.add('units');

  // ---- over the rooms
  const [x0, x1, y0, y1] = [o.x + depth, o.x + L - depth, o.y + depth, o.y + W - depth];
  const plan = (L * W) / 1e6;
  const level = (z: number, out: Vec3, deep: readonly [number, number]) =>
    lookAt(items, { at: vec(0, 0, z), out, u: vec(1, 0, 0), v: out.z > 0 ? vec(0, 1, 0) : vec(0, -1, 0), from: out.z > 0 ? [x0, y0] : [x0, -y1], to: out.z > 0 ? [x1, y1] : [x1, -y0], deep }, find); // prettier-ignore
  let more = 0;
  if (spec.ceiling) {
    const seen = level(top, UP, [-low - 1, 1000]);
    if (seen) faces.push({ id: 'ceiling', kind: 'ceiling', area: plan, above: 0, looks: 0, tilt: 0, slices: seen.slices });
    else missing.add('lid');
  } else if (roof?.length) {
    roof.forEach((s, i) => {
      faces.push({ id: `roof${i + 1}`, kind: 'roof', area: s.area, above: 0, looks: s.looks, tilt: s.tilt, slices: s.slices });
      more += s.volume;
    });
  } else missing.add('lid');

  // ---- under them
  if (spec.base || spec.joist) {
    const down = vec(0, 0, -1);
    const seen = level(floor, down, [-coatsThickness(spec.over ?? [], find) - 1, 1500]);
    const slices = spec.base ? untilSoil(seen?.slices ?? []) : (seen?.slices ?? []);
    if (slices.length) faces.push({ id: 'floor', kind: spec.base ? 'slab' : 'floor', area: plan, above: 0, looks: 0, tilt: 180, slices });
    else missing.add('floor');
  } else missing.add('floor');

  const inner = ((L - 2 * (depth + skin)) * (W - 2 * (depth + skin))) / 1e6;
  return {
    house: house.id,
    name: house.name,
    spec,
    faces,
    units,
    open,
    missing: [...missing],
    floor: inner,
    volume: (inner * (lid - floor)) / 1000 + more * (inner / plan),
    edge: (2 * (L + W)) / 1000,
  };
}

/** Levels of the floor the walls stand on and of what is over the rooms, and how far the rooms are from the outside of what bears the walls. */
export function levelsOf(items: readonly Item[], spec: HouseSpec, top: number, find: Find) {
  const low = spec.ceiling ? hangs(spec, find) : 0;
  return {
    depth: depthOf(spec, find),
    skin: coatsThickness(spec.inside ?? [], find),
    floor: levelOfFloor(items, spec, top, find),
    low,
    lid: top - low,
  };
}

/** Cushions and geotextile count with the ground. */
const untilSoil = (slices: readonly Slice[]): readonly Slice[] => {
  const at = slices.findIndex((s) => s.role === 'cushion');
  const own = at === -1 ? slices : slices.slice(0, at);
  let end = own.length;
  while (end > 0 && (own[end - 1]!.material === null || own[end - 1]!.role === 'membrane')) end--;
  return own.slice(0, end);
};

export function depthOf(spec: HouseSpec, find: Find): number {
  if (spec.wall === 'masonry') return spec.thick ?? 0;
  const m = find(spec.wall === 'timber' ? (spec.log ?? '') : spec.stud);
  return m?.kind === 'stick' ? (spec.wall === 'timber' ? m.width : m.height) : 150;
}
/** How far the ceiling hangs below the top of the walls. */
const hangs = (spec: HouseSpec, find: Find): number => {
  const m = find(spec.ceiling!.joist);
  return (m?.kind === 'stick' ? m.height : 0) + coatsThickness(spec.ceiling!.below, find);
};
/** Where the walls begin: the underside of the lowest of what stands in them. */
function levelOfFloor(items: readonly Item[], spec: HouseSpec, top: number, find: Find): number {
  const feet = items.flatMap((i) => {
    if (i.kind === 'panel')
      return i.role === 'masonry' && boundsOf(i.points)!.max.z > spec.origin.z + 1000 ? [boundsOf(i.points)!.min.z] : [];
    if (i.kind !== 'member' || (i.role !== 'plate' && i.role !== 'course')) return [];
    const m = find(i.material);
    // plates lie flat, timbers stand on their narrow side
    return m?.kind === 'stick' ? [Math.min(i.start.z, i.end.z) - (i.role === 'course' ? courseOf(m) : m.width) / 2] : [];
  });
  return feet.length ? Math.min(...feet) : top - spec.height;
}

interface Slope {
  readonly area: number;
  readonly volume: number;
  readonly looks: number;
  readonly tilt: number;
  readonly slices: readonly Slice[];
  /** Level of its inner face at a place. */
  level: (x: number, y: number) => number;
}

/** The slopes of the roof on a house, as far as they are over it. */
function roofOver(model: Pick<FramingModel, 'items' | 'groups'>, house: HouseGroup, find: Find): Slope[] {
  const on = new Set(model.groups.filter((g) => g.made?.by === 'roof' && g.made.with.on === house.id).map((g) => g.id));
  const items = model.items.filter((i) => i.group && on.has(i.group));
  const panels = items.filter((i): i is Panel => i.kind === 'panel' && SLOPED.includes(i.role));
  const ways: { n: Vec3; panels: Panel[] }[] = [];
  for (const p of panels) {
    let n = unit(areaVector(p.points));
    if (!n || Math.abs(n.z) < 0.2) continue;
    if (n.z < 0) n = scale(n, -1);
    const way = ways.find((w) => dot(w.n, n) > 0.999);
    if (way) way.panels.push(p);
    else ways.push({ n, panels: [p] });
  }
  const { origin: o, length: L, width: W, top } = house.footprint;
  return ways.flatMap(({ n, panels: own }): Slope[] => {
    const biggest = own.reduce((a, b) => (panelArea(b) > panelArea(a) ? b : a));
    const f = panelFrame({ points: dot(areaVector(biggest.points), n) < 0 ? [...biggest.points].reverse() : biggest.points });
    const at = biggest.points[0]!;
    const spans = [f.dir, f.up].map((axis) => biggest.points.map((p) => dot(sub(p, at), axis)));
    const [us, vs] = spans as [number[], number[]];
    const [from, to] = [[Math.min(...us), Math.min(...vs)], [Math.max(...us), Math.max(...vs)]] as [[number, number], [number, number]]; // prettier-ignore
    const fits = (p: Vec3) => p.x > o.x && p.x < o.x + L && p.y > o.y && p.y < o.y + W;
    const seen = lookAt(items, { at, out: n, u: f.dir, v: f.up, from, to, deep: [-1000, 400], fits }, find);
    if (!seen) return [];
    const area = (seen.counted * (to[0] - from[0]) * (to[1] - from[1])) / 1e6;
    const inner = add(at, scale(n, seen.start));
    const level = (x: number, y: number) => inner.z - (n.x * (x - inner.x) + n.y * (y - inner.y)) / n.z;
    const flat = unit(vec(n.x, n.y, 0));
    // under it: its plan times the height over the walls at the middle of what is over the house
    const mid = middleOver(biggest, o, L, W);
    const plan = area * n.z;
    return [
      {
        area,
        volume: (plan * Math.max(0, level(mid.x, mid.y) - top)) / 1000,
        looks: flat ? ((Math.atan2(flat.x, flat.y) * 180) / Math.PI + 360) % 360 : 0,
        tilt: (Math.acos(Math.min(1, n.z)) * 180) / Math.PI,
        slices: seen.slices,
        level,
      },
    ];
  });
}
function middleOver(p: Panel, o: Vec3, L: number, W: number): { x: number; y: number } {
  const b = boundsOf(p.points)!;
  const clamp = (v: number, a: number, c: number) => Math.min(c, Math.max(a, v));
  return {
    x: (clamp(b.min.x, o.x, o.x + L) + clamp(b.max.x, o.x, o.x + L)) / 2,
    y: (clamp(b.min.y, o.y, o.y + W) + clamp(b.max.y, o.y, o.y + W)) / 2,
  };
}

/** mm² between the top of a wall and the roof over it. */
function gap(roof: readonly Slope[], wall: { at: Vec3; u: Vec3; run: number }, top: number): number {
  if (!roof.length) return 0;
  const N = 40;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const p = add(wall.at, scale(wall.u, ((i + 0.5) * wall.run) / N));
    // where slopes meet the lower one is the roof
    sum += Math.max(0, Math.min(...roof.map((s) => s.level(p.x, p.y))) - top);
  }
  return (sum * wall.run) / N;
}
