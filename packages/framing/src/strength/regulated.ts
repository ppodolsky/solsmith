import type { FloorUse, Subject, Surface } from '@buildkit/norms';
import { dot, sub, unit, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { groundOf } from '../model/ground';
import { areaVector, isUpright, itemPoints, memberLength, panelArea, boundsOf, type Bounds } from '../model/geometry';
import type { Material } from '../materials/materials';
import type { Box, FramingModel, Item, Member, Panel } from '../model/model';
import { itemMass } from '../materials/weight';
import { terracesIn } from './terraces';
import { most } from './types';

/**
 * What of a model building codes regulate, and as what: panels that make one surface become one
 * `Regulated`, described the way `@buildkit/norms` wants it. The user says what a surface is
 * (`Panel.is`); where nobody has, its place says it.
 */
export interface Regulated {
  /** The same for the same panels. */
  readonly id: string;
  readonly subject: Subject;
  readonly surface: Surface;
  /** Panels it is made of, both slopes of a gable and all walls of a house together. */
  readonly ids: readonly string[];
  /** m², of the surface itself and of its plan. */
  readonly area: number;
  readonly plan: number;
  /** Between rafters, joists or studs, mm; null when there are none. */
  readonly spacing: number | null;
  /** The sticks right under it, and how wide a strip of it each of them carries, mm. */
  readonly bearers: readonly Bearer[];
  /** What a roof stands on; empty for anything else. */
  readonly supports: readonly Support[];
}

export interface Bearer {
  readonly id: string;
  readonly width: number;
}

/** A post with everything under it, or a container; `area` is the plan of the roof nearest to it, m². */
export interface Support {
  readonly kind: 'post' | 'box';
  readonly ids: readonly string[];
  readonly area: number;
}

type Find = (id: string) => Material | undefined;
type Part = Pick<FramingModel, 'items' | 'land'>;

const NEAR = 700; // mm between things that belong together
const SAME_WAY = 0.9995; // cosine: 1.8°
const STEEP = Math.cos((70 * Math.PI) / 180);
const LAYERS: readonly Panel['role'][] = ['membrane', 'insulation', 'vapour', 'lining', 'slab', 'cushion', 'window', 'door'];

const normalOf = (p: Panel): Vec3 => {
  const n = unit(areaVector(p.points)) ?? vec(0, 0, 1);
  return n.z < -1e-6 ? vec(-n.x, -n.y, -n.z) : n;
};
const gap = (a: Bounds, b: Bounds): number =>
  Math.max(...(['x', 'y', 'z'] as const).map((k) => Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k])));
const over = (a: Bounds, b: Bounds): number => {
  const side = (k: 'x' | 'y') => Math.max(0, Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]));
  return side('x') * side('y');
};
const inPlan = (p: Vec3, b: Bounds): boolean => p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y;
const middle = (b: Bounds): Vec3 => vec((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
const isWallLike = (p: Panel): boolean => Math.abs(normalOf(p).z) < STEEP;

/**
 * What a panel is when nobody has said it; null for layers, which only add weight to the surface
 * they lie on. A roof with walls under it is a closed building, any other one stands in the wind on
 * both sides.
 */
export function guessSubject(p: Panel, model: Part, find: Find): Subject | null {
  if (LAYERS.includes(p.role)) return null;
  if (isWallLike(p)) return p.role === 'covering' ? null : 'wall';
  const roofing = p.role === 'covering' || find(p.material)?.kind === 'cover' || normalOf(p).z < Math.cos(Math.PI / 60);
  if (!roofing) return 'floor';
  const mine = boundsOf(p.points)!;
  const walls = model.items.some(
    (i) =>
      i.kind === 'panel' &&
      !LAYERS.includes(i.role) &&
      (i.is === 'wall' || (!i.is && isWallLike(i))) &&
      inPlan(middle(boundsOf(i.points)!), mine) &&
      boundsOf(i.points)!.min.z < mine.min.z,
  );
  return walls ? 'roof' : 'canopy';
}

/** What a panel counts as: what the user said, else the guess. */
export const subjectOf = (p: Panel, model: Part, find: Find): Subject | null =>
  p.is === 'none' ? null : (p.is ?? guessSubject(p, model, find));

interface Cluster {
  readonly subject: Subject;
  readonly use: FloorUse;
  readonly group: string | undefined;
  readonly normal: Vec3;
  panels: Panel[];
  bounds: Bounds;
}

const joined = (a: Bounds, b: Bounds): Bounds => boundsOf([a.min, a.max, b.min, b.max])!;
const levelOf = (c: Cluster, p: Panel) => dot(sub(p.points[0]!, c.panels[0]!.points[0]!), c.normal);

function clusters(model: Part, find: Find): Cluster[] {
  const all: Cluster[] = [];
  for (const p of model.items) {
    if (p.kind !== 'panel') continue;
    const subject = subjectOf(p, model, find);
    if (!subject) continue;
    const [normal, bounds, use] = [normalOf(p), boundsOf(p.points)!, p.use ?? 'home'];
    const fits = (c: Cluster) =>
      c.subject === subject &&
      c.use === use &&
      c.group === p.group &&
      dot(c.normal, normal) > SAME_WAY &&
      Math.abs(levelOf(c, p)) < NEAR &&
      gap(c.bounds, bounds) < NEAR;
    const [first, ...more] = all.filter(fits);
    if (!first) {
      all.push({ subject, use, group: p.group, normal, panels: [p], bounds });
      continue;
    }
    first.panels.push(p);
    first.bounds = joined(first.bounds, bounds);
    // a panel between two clusters makes them one
    for (const c of more) {
      first.panels.push(...c.panels);
      first.bounds = joined(first.bounds, c.bounds);
      all.splice(all.indexOf(c), 1);
    }
  }
  return all;
}

/** The layer that covers most: one of several sheets lying on each other. */
function face(c: Cluster): Panel[] {
  const levels = new Map<number, Panel[]>();
  for (const p of c.panels) {
    const at = Math.round(levelOf(c, p) / 5);
    const near = [at - 1, at, at + 1].find((k) => levels.has(k)) ?? at;
    levels.set(near, [...(levels.get(near) ?? []), p]);
  }
  const area = (ps: readonly Panel[]) => ps.reduce((s, p) => s + panelArea(p), 0);
  return [...levels.values()].reduce((a, b) => (area(b) > area(a) + 1 ? b : a));
}

const level = (normal: Vec3) => Math.abs(normal.z) > 0.9999;
/** Level direction along the surface, and the horizontal direction it climbs in. */
function axes(normal: Vec3): { along: Vec3; up: Vec3 } {
  const up = unit(vec(-normal.x, -normal.y, 0)) ?? vec(0, 1, 0);
  return level(normal) ? { along: vec(1, 0, 0), up: vec(0, 1, 0) } : { along: vec(up.y, -up.x, 0), up };
}
const extent = (points: readonly Vec3[], axis: Vec3): number => {
  const v = points.map((p) => dot(p, axis));
  return Math.max(...v) - Math.min(...v);
};
const inside = (p: { x: number; y: number }, ring: readonly { x: number; y: number }[]): boolean => {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  });
  return odd;
};

const median = (v: readonly number[]): number | null => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]! : null);
/** Runs along the surface, not through it: short packing pieces and ties do not. */
const lies = (m: Member, normal: Vec3): boolean => memberLength(m) >= 500 && Math.abs(dot(unit(sub(m.end, m.start))!, normal)) < 0.03;
/** How long two parallel sticks run side by side. */
function overlap(a: Member, b: Member): number {
  const d = unit(sub(b.end, b.start))!;
  const [p, q] = [dot(sub(a.start, b.start), d), dot(sub(a.end, b.start), d)];
  return Math.min(Math.max(p, q), memberLength(b)) - Math.max(Math.min(p, q), 0);
}
const BEARERS: readonly Member['role'][] = ['rafter', 'joist', 'stud', 'stick'];

/** Surfaces of the model that codes regulate, roofs first. */
export function regulated(model: Part, find: Find): Regulated[] {
  const all = clusters(model, find);
  const decks = terracesIn(model, find);
  const carried = new Map<Cluster, Item[]>(all.map((c) => [c, [...c.panels]]));
  // layers, rafters, battens and studs weigh on the surface next to them
  for (const i of model.items) {
    if (i.kind !== 'member' && i.kind !== 'panel') continue;
    if (i.kind === 'panel' && (i.is === 'none' || subjectOf(i, model, find))) continue;
    if (i.kind === 'member' && (i.role === 'post' || i.role === 'pile' || decks.taken.has(i.id))) continue;
    const b = boundsOf(itemPoints(i, find))!;
    const at = middle(b);
    interface Near {
      readonly c: Cluster;
      readonly far: number;
    }
    let [best, floor]: [Near | null, Near | null] = [null, null];
    for (const c of all) {
      if (i.kind === 'member' && isUpright(i) && Math.abs(c.normal.z) > STEEP) continue;
      const far = Math.abs(dot(sub(at, c.panels[0]!.points[0]!), c.normal));
      if (far > NEAR || gap(c.bounds, { min: at, max: at }) > NEAR / 2) continue;
      if (!best || far < best.far) best = { c, far };
      if (c.subject === 'floor' && (!floor || far < floor.far)) floor = { c, far };
    }
    // the outer joists of a floor are right under its walls, and still carry the floor
    if (best?.c.subject === 'wall' && i.kind === 'member' && i.role === 'joist') best = floor ?? best;
    if (best) carried.get(best.c)!.push(i);
  }

  const boxes = model.items.filter((i): i is Box => i.kind === 'box');
  const used = new Set<Cluster>();
  const result: Regulated[] = [];
  for (const c of all) {
    if (used.has(c)) continue;
    used.add(c);
    const slope = slopeOf(c);
    const { up } = axes(c.normal);
    const parts = [c];
    let shape: Surface['shape'] = 'mono';
    if (c.subject === 'roof' || c.subject === 'canopy') {
      const other = all.find(
        (o) =>
          !used.has(o) &&
          o.subject === c.subject &&
          o.group === c.group &&
          slope > 1 &&
          Math.abs(o.normal.z - c.normal.z) < 0.02 &&
          dot(axes(o.normal).up, up) < -0.99 &&
          gap(o.bounds, c.bounds) < NEAR,
      );
      if (other) {
        used.add(other);
        parts.push(other);
        // climbing towards each other they meet in a ridge
        shape = dot(sub(middle(other.bounds), middle(c.bounds)), up) > 0 ? 'gable' : 'valley';
      }
    } else if (c.subject === 'wall' && c.group) {
      for (const o of all)
        if (!used.has(o) && o.subject === 'wall' && o.group === c.group) {
          used.add(o);
          parts.push(o);
        }
    }

    result.push(described(model, find, boxes, parts, shape, (p) => carried.get(p)!));
  }
  result.push(...ceilings(model, find, new Set([...decks.taken, ...result.flatMap((r) => (r.subject === 'wall' ? [] : r.bearers.map((x) => x.id)))])).map(({ c, things }) => described(model, find, boxes, [c], 'mono', () => things))); // prettier-ignore
  result.push(...decks.surfaces);
  const order: readonly Subject[] = ['roof', 'canopy', 'wall', 'floor', 'fence'];
  return result.sort((a, b) => order.indexOf(a.subject) - order.indexOf(b.subject) || b.area - a.area);
}

const boxBounds = (b: Box): Bounds => ({ min: b.origin, max: vec(b.origin.x + b.size.x, b.origin.y + b.size.y, b.origin.z + b.size.z) });
const slopeOf = (c: Cluster) => (Math.acos(Math.min(1, Math.abs(c.normal.z))) * 180) / Math.PI;

/** Joists of a floor may run either way; its strips lie next to each other square to most of them. */
function alongFloor(bearers: readonly Member[]): Vec3 {
  const run = (k: 'x' | 'y') => bearers.filter((m) => !isUpright(m)).reduce((s, m) => s + Math.abs(m.end[k] - m.start[k]), 0);
  return run('x') > run('y') ? vec(0, 1, 0) : vec(1, 0, 0);
}

/** One surface made of `parts`, with the things that weigh on each of them. */
function described(
  model: Part,
  find: Find,
  boxes: readonly Box[],
  parts: readonly Cluster[],
  shape: Surface['shape'],
  carried: (c: Cluster) => readonly Item[],
): Regulated {
  const c = parts[0]!;
  const flat = Math.abs(c.normal.z) > STEEP;
  const slope = slopeOf(c);
  const { up } = axes(c.normal);
  const faces = parts.map(face);
  const panels = faces.flat();
  const points = panels.flatMap((p) => p.points);
  const area = panels.reduce((s, p) => s + panelArea(p), 0) / 1e6;
  const things = parts.flatMap(carried);
  const kg = things.map((i) => itemMass(i, find));
  const kPa = (of: 'steel' | 'wood' | 'other') => (kg.reduce((s, m) => s + m[of], 0) * 9.81) / 1000 / area;
  const bounds = parts.map((p) => p.bounds).reduce(joined);
  const sizes = parts.map((p, k) => extent(faces[k]!.flatMap((q) => q.points), axes(p.normal).along)); // prettier-ignore
  const [top, bottom] = [Math.max(...points.map((p) => p.z)), Math.min(...points.map((p) => p.z))];
  // wind grows with the height: it counts from the lowest ground under the surface
  const base = lowestGround(model, bounds);
  const bearers = things.filter((i): i is Member => i.kind === 'member' && BEARERS.includes(i.role));
  const ofFloor = c.subject === 'floor' && level(c.normal) ? alongFloor(bearers) : null;
  const lineOf = (p: Cluster) => ofFloor ?? axes(p.normal).along;
  const across = (m: Member) => {
    const d = unit(sub(m.end, m.start))!;
    const l = lineOf(c);
    return flat ? !isUpright(m) && Math.abs(d.x * l.x + d.y * l.y) < 0.1 : isUpright(m);
  };
  const steps: number[] = [];
  const strips = parts.flatMap((p, k) => {
    const line = lineOf(p);
    const own = new Set(carried(p));
    const mine = bearers.filter((m) => own.has(m) && across(m) && lies(m, p.normal)).map((m) => ({ m, at: dot(m.start, line) }));
    const rows: (typeof mine)[] = [];
    for (const b of mine.sort((x, y) => x.at - y.at)) {
      const last = rows.at(-1);
      if (last && b.at - last.at(-1)!.at <= 60) last.push(b);
      else rows.push([b]);
    }
    const at = rows.map((row) => row.reduce((s, b) => s + b.at, 0) / row.length);
    steps.push(...at.slice(1).map((x, i) => x - at[i]!));
    const v = faces[k]!.flatMap((q) => q.points).map((q) => dot(q, line));
    const edges = [Math.min(...v), ...at.slice(1).map((x, i) => (x + at[i]!) / 2), Math.max(...v)];
    return rows.flatMap((row, i) =>
      row.map(({ m }) => {
        // sticks side by side share a strip, one after another each carry all of it
        const beside = row.filter((o) => overlap(o.m, m) > 0.5 * memberLength(m)).length;
        return { id: m.id, width: Math.max(0, edges[i + 1]! - edges[i]!) / beside };
      }),
    );
  });
  const plan = flat ? area * Math.abs(c.normal.z) : 0;
  const roof = c.subject === 'roof' || c.subject === 'canopy';
  let supports: readonly Support[] | undefined;
  return {
    id: panels.map((p) => p.id).sort()[0]!, // prettier-ignore
    subject: c.subject,
    ids: parts.flatMap((p) => p.panels.map((q) => q.id)),
    area,
    plan,
    spacing: median(steps),
    bearers: strips,
    // only shown, and slow to find: not before somebody asks
    get supports() {
      return (supports ??= roof ? supportsOf(model, panels, bounds, boxes, plan) : []);
    },
    surface: {
      subject: c.subject,
      use: c.use,
      shape,
      slope: flat ? slope : 90,
      top: Math.max(0.1, (top - base) / 1000),
      mid: Math.max(0.1, (top + bottom - 2 * base) / 2000),
      length: Math.min(...sizes) / 1000,
      depth: flat ? extent(points, up) / 1000 : 0,
      blocked: boxes.some((b) => {
        const own = boxBounds(b);
        return own.max.z < top && over(own, bounds) > 0.2 * extent(points, vec(1, 0, 0)) * extent(points, vec(0, 1, 0));
      }),
      weight: { steel: kPa('steel'), wood: kPa('wood'), other: kPa('other') },
    },
  };
}

/**
 * Joists under a roof with a lining under them or wool between them, and no boards to walk on: an attic
 * that nobody keeps things in, unless the user says so. What lies on them weighs on them here, and on
 * the roof next to it as well.
 */
function ceilings(model: Part, find: Find, taken: ReadonlySet<string>): { readonly c: Cluster; readonly things: readonly Item[] }[] {
  const joists = model.items.filter(
    (i): i is Member => i.kind === 'member' && i.role === 'joist' && !taken.has(i.id) && lies(i, UP) && isHigh(i, model, find),
  );
  const rows: { joists: Member[]; bounds: Bounds }[] = [];
  for (const m of joists) {
    const bounds = boundsOf(itemPoints(m, find))!;
    const row = rows.find((r) => r.joists[0]!.group === m.group && Math.abs(r.joists[0]!.start.z - m.start.z) < 50 && gap(r.bounds, bounds) < 2 * NEAR); // prettier-ignore
    if (row) {
      row.joists.push(m);
      row.bounds = joined(row.bounds, bounds);
    } else rows.push({ joists: [m], bounds });
  }
  return rows.flatMap(({ joists: own, bounds }) => {
    const layers = model.items.filter((i): i is Panel => {
      if (i.kind !== 'panel' || i.is || !level(normalOf(i)) || !LAYERS.includes(i.role)) return false;
      const b = boundsOf(i.points)!;
      return b.max.z > bounds.min.z - NEAR / 2 && b.min.z < bounds.max.z + NEAR / 2 && inPlan(middle(b), bounds);
    });
    if (!layers.length) return [];
    const alike = [...new Set(layers.map((p) => p.material))].map((id) => layers.filter((p) => p.material === id));
    const panels = most(alike, (of) => of.reduce((sum, p) => sum + panelArea(p), 0));
    const c: Cluster = { subject: 'floor', use: layers.find((p) => p.use)?.use ?? 'loft', group: own[0]!.group, normal: UP, panels, bounds }; // prettier-ignore
    return [{ c, things: [...own, ...layers] }];
  });
}
const UP = vec(0, 0, 1);

/** In the upper half of what it was made with, or with walls under it: not the floor somebody lives on. */
function isHigh(m: Member, model: Part, find: Find): boolean {
  const plates = model.items.filter((i) => i.group === m.group && (i.kind === 'panel' ? isWallLike(i) : i.kind === 'member' && (i.role === 'plate' || i.role === 'course'))); // prettier-ignore
  const b = boundsOf(plates.flatMap((i) => itemPoints(i, find)));
  return !!b && m.start.z > (b.min.z + b.max.z) / 2;
}

function lowestGround(model: Part, { min, max }: Bounds): number {
  const ground = groundOf(model);
  const steps = [0, 1, 2, 3, 4].map((k) => k / 4);
  return Math.min(...steps.flatMap((i) => steps.map((j) => ground(min.x + (max.x - min.x) * i, min.y + (max.y - min.y) * j))));
}

/** Shares a roof out: every spot of its plan goes to the post, or the beam on a container, nearest to it. */
function supportsOf(model: Part, panels: readonly Panel[], roof: Bounds, boxes: readonly Box[], plan: number): Support[] {
  interface At {
    readonly x: number;
    readonly y: number;
    readonly s: { kind: 'post' | 'box'; ids: string[]; area: number };
  }
  const places: At[] = [];
  const members = model.items.filter((i): i is Member => i.kind === 'member');
  const head = (m: Member) => (m.end.z > m.start.z ? m.end : m.start);
  const foot = (m: Member) => Math.min(m.start.z, m.end.z);
  const uprights = members
    .filter((m) => m.role !== 'stud' && isUpright(m) && memberLength(m) >= 300 && inPlan(head(m), roof) && head(m).z < roof.max.z)
    .sort((a, b) => head(b).z - head(a).z);
  // a post and the pile under it are one support; pieces hung on a container belong to the container
  for (const m of uprights) {
    const h = head(m);
    const above = places.find((p) => Math.hypot(p.x - h.x, p.y - h.y) < 200);
    if (above) above.s.ids.push(m.id);
    else places.push({ x: h.x, y: h.y, s: { kind: 'post', ids: [m.id], area: 0 } });
  }
  const lowest = (ids: readonly string[]) => Math.min(...uprights.filter((m) => ids.includes(m.id)).map(foot));
  for (const b of boxes) {
    const top = b.origin.z + b.size.z;
    const near = (p: { x: number; y: number }, by: number) =>
      p.x > b.origin.x - by && p.x < b.origin.x + b.size.x + by && p.y > b.origin.y - by && p.y < b.origin.y + b.size.y + by;
    const s: At['s'] = { kind: 'box', ids: [b.id], area: 0 };
    for (const p of places)
      if (p.s.kind === 'post' && near(p, 200) && lowest(p.s.ids) > b.origin.z + 300) places[places.indexOf(p)] = { ...p, s };
    const beams = members.filter(
      (m) =>
        !isUpright(m) &&
        m.role !== 'rafter' &&
        Math.abs(m.start.z - m.end.z) < 1 &&
        m.start.z > top - 1 &&
        m.start.z < top + 400 &&
        near(m.start, 100) &&
        near(m.end, 100),
    );
    const lines = beams.map((m) => [m.start, m.end] as const);
    const corner = (x: 0 | 1, y: 0 | 1) => vec(b.origin.x + x * b.size.x, b.origin.y + y * b.size.y, top);
    // rafters straight on the container bear on its long sides
    if (!lines.length && !places.some((p) => near(p, 300)) && roof.min.z < top + 400 && inPlan(middle({ min: corner(0, 0), max: corner(1, 1) }), roof))
      lines.push(...(b.size.x >= b.size.y ? ([[corner(0, 0), corner(1, 0)], [corner(0, 1), corner(1, 1)]] as const) : ([[corner(0, 0), corner(0, 1)], [corner(1, 0), corner(1, 1)]] as const))); // prettier-ignore
    for (const [from, to] of lines) {
      const n = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 300));
      for (let i = 0; i <= n; i++) places.push({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n, s });
    }
  }
  if (!places.length) return [];

  const N = 80;
  const [dx, dy] = [(roof.max.x - roof.min.x) / N, (roof.max.y - roof.min.y) / N];
  let hits = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const at = { x: roof.min.x + (i + 0.5) * dx, y: roof.min.y + (j + 0.5) * dy };
      if (!panels.some((p) => inside(at, p.points))) continue;
      hits++;
      let best = places[0]!;
      for (const p of places) if (Math.hypot(p.x - at.x, p.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y)) best = p;
      best.s.area++;
    }
  return [...new Set(places.map((p) => p.s))].filter((s) => s.area).map((s) => ({ ...s, area: (s.area / hits) * plan }));
}
