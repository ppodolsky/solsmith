import {
  boundsOf,
  itemPoints,
  merge,
  prism,
  spike,
  v3,
  vec,
  type Flows,
  type FramingModel,
  type Solid,
  type Vec3,
} from '@buildkit/framing';
import { circle, type Flat } from '@buildkit/geometry';
import { findIn } from '@/project/store';
import type { Shape } from '@/stage/Stage';
import { seenThrough } from './through';

/** What is written over the picture: beside the tail of an arrow. */
export interface Spot {
  readonly id: string;
  readonly at: Vec3;
  readonly is: 'in' | 'out' | 'wind';
  /** m³/h, or m/s of wind. */
  readonly value: number;
}
export interface Picture {
  readonly shapes: readonly Shape[];
  readonly spots: readonly Spot[];
}

const GAP = 120; // mm from the face of a wall to an arrow
const LEAST = 0.1; // of the largest flow: less than that is only in the table
const BESIDE = 230; // mm from the end of an arrow to its number
const SIDES = 20;

const ring = (r: number): Flat[] => circle(r, [0, 0], SIDES);

/** An arrow from a tail to a tip. */
export function arrowSolid(tail: Vec3, tip: Vec3): Solid {
  const long = v3.dist(tail, tip);
  const way = v3.unit(v3.sub(tip, tail)) ?? vec(0, 0, 1);
  const u = v3.unit(v3.cross(way, Math.abs(way.z) > 0.9 ? vec(1, 0, 0) : vec(0, 0, 1))) ?? vec(1, 0, 0);
  const v = v3.cross(way, u);
  const neck = long * 0.62;
  const at = ([a, b]: Flat, along: number) => v3.add(v3.add(tail, v3.scale(way, along)), v3.add(v3.scale(u, a), v3.scale(v, b)));
  const shaft = prism(ring(long * 0.055), [], (p, end) => at(p, end ? neck : 0));
  return merge([shaft, spike(ring(long * 0.15), (p) => at(p, neck), tip)]);
}

/** Longer for more air, but not as much longer: an open window moves a hundred times what a vent does. */
const lengthOf = (flow: number) => Math.min(1900, 420 + 55 * Math.sqrt(flow));

function arrowShape(id: string, source: object, tail: Vec3, tip: Vec3, color: string, opacity = 1): Shape {
  return {
    id,
    source,
    geometry: () => {
      const { positions, triangles } = arrowSolid(tail, tip);
      return { positions: positions.flatMap((p) => [p.x, p.y, p.z]), triangles };
    },
    color,
    opacity,
  };
}

function flowArrows(flows: Flows): Picture {
  const { passages } = flows;
  const most = Math.max(0, ...passages.map((p) => Math.max(p.in, p.out)));
  const shapes: Shape[] = [];
  const spots: Spot[] = [];
  for (const p of passages)
    for (const is of ['in', 'out'] as const) {
      const flow = p[is];
      if (flow < Math.max(0.5, most * LEAST)) continue;
      const long = lengthOf(flow);
      // through one opening both ways: cold air low, warm air high
      const both = Math.min(p.in, p.out) >= most * LEAST;
      const beside = Math.abs(p.way.z) > 0.7 ? vec(1, 0, 0) : vec(0, 0, 1);
      const from = v3.add(p.at, v3.scale(beside, both ? (is === 'in' ? -1 : 1) * 260 : 0));
      const [near, far] = [GAP, GAP + long].map((d) => v3.add(from, v3.scale(p.way, d))) as [Vec3, Vec3];
      const id = `air-${is}-${p.id}`;
      shapes.push(arrowShape(id, p, is === 'in' ? far : near, is === 'in' ? near : far, `--air-${is}`, p.by === 'leak' ? 0.55 : 1));
      spots.push({ id, at: v3.add(far, v3.scale(p.way, BESIDE)), is, value: flow });
    }
  return { shapes, spots };
}

/** The wind over the ground, coming at what is drawn. */
function windArrow(model: FramingModel, flows: Flows): Picture {
  const { from, wind } = flows;
  const find = findIn(model);
  const bounds = boundsOf(model.items.flatMap((i) => [...itemPoints(i, find)]));
  if (from === null || !bounds) return { shapes: [], spots: [] };
  const { min, max } = bounds;
  const middle = vec((min.x + max.x) / 2, (min.y + max.y) / 2, min.z + (max.z - min.z) * 0.85);
  const a = (from * Math.PI) / 180;
  const comes = vec(Math.sin(a), Math.cos(a), 0);
  // out of the box round everything, and a step more
  const half = Math.min(...[[comes.x, max.x - min.x], [comes.y, max.y - min.y]].map(([c, s]) => (Math.abs(c!) > 1e-6 ? s! / 2 / Math.abs(c!) : Infinity))); // prettier-ignore
  const at = (d: number) => v3.add(middle, v3.scale(comes, half + d));
  return {
    shapes: [arrowShape('wind', flows, at(2500), at(600), '--muted-foreground', 0.75)],
    spots: [{ id: 'wind', at: at(2500 + BESIDE), is: 'wind', value: wind }],
  };
}

/** The model seen through, its ducts and vents in full, and arrows where air comes in and leaves. */
export function pictureOf(model: FramingModel, flows: Flows, shown: readonly string[]): Picture {
  const [air, wind] = [flowArrows(flows), windArrow(model, flows)];
  return { shapes: [...seenThrough(model, shown), ...air.shapes, ...wind.shapes], spots: [...wind.spots, ...air.spots] };
}
