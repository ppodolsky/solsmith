import { CONTAINER_WIDTH, CONTAINERS, POCKETS, type ContainerType } from '@buildkit/pile-field';
import { circle, rect, type Flat } from '@buildkit/geometry';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Box } from '../model/model';
import { block, merge, placed, prism, slot, type Solid } from '../model/solid';

/**
 * Corner fitting, ISO 1161 (figures 1 and 3 of the 1984 edition), mm. The overall size is the
 * usual one, which the standard gives as an example. `x` runs from the end of the container, `y`
 * from its side, `z` from the top or the bottom face.
 */
export const FITTING = {
  length: 178,
  width: 162,
  height: 118,
  /** Centre of the holes from the end and from the side. */
  x: 101.5,
  y: 89,
  /** Side hole: 51 × 79.5, its edge 28.5 from the top or bottom face. */
  side: { width: 51, height: 79.5, z: 28.5 + 79.5 / 2 },
  /** End hole: 63.5 × 73, its edge 33.5 from that face. */
  end: { width: 63.5, height: 73, z: 33.5 + 73 / 2 },
  /** Top or bottom hole: a 124 circle cut to 63.5. */
  load: { diameter: 124, width: 63.5, thickness: 28.5 },
  wall: 19,
} as const;

/** The roof and its side rails lie this much below the top of the corner fittings, mm; usual, at least 6. */
export const ROOF_DROP = 6;
/** Doors at the end where x is longest, mm over the bottom: top of their sill, lower ends of their bars; and how far out a leaf swings, in round numbers. */
export const DOORS = { sill: 150, low: 70, swing: 1200 } as const;
/** Top side rail: a square tube, usual size. */
const RAIL = { size: 60, inset: 10 } as const;

/** Corrugated side wall: from the end of the container, and how deep its ridges and hollows lie behind the side. */
const WALL = { from: FITTING.length - 20, ridge: 14, hollow: 50 } as const;
/** How deep the walls of a container are, mm. */
export const WALL_DEPTH = WALL.hollow + 2;
/** One wave of a corrugated wall, a usual length, and where in it (0 to 1) the ridge ends and the hollow lies. */
const WAVE = { length: 278, ridge: 0.26, hollow: [0.5, 0.76] } as const;

/** Whole waves between two ends: where each starts, and their length. */
function waves(x0: number, x1: number): { readonly starts: readonly number[]; readonly length: number } {
  const n = Math.max(1, Math.round((x1 - x0) / WAVE.length));
  const length = (x1 - x0) / n;
  return { starts: Array.from({ length: n }, (_, i) => x0 + i * length), length };
}

/** Middles of the hollows of a container's side walls, from its end: only there is room under the top rail for what hooks behind it. */
export function wallHollows(containerLength: number): number[] {
  const { starts, length } = waves(WALL.from, containerLength - WALL.from);
  return starts.map((x) => x + (length * (WAVE.hollow[0] + WAVE.hollow[1])) / 2);
}

export interface ContainerKind {
  readonly type: ContainerType;
  /** Its long side runs along Y. */
  readonly turned: boolean;
}

/** Which ISO container a box is, by its size; null for any other box. */
export function containerKind(b: Pick<Box, 'size'>): ContainerKind | null {
  const near = (a: number, c: number) => Math.abs(a - c) < 1;
  if (b.size.z < 2000) return null;
  for (const turned of [false, true]) {
    const [l, w] = turned ? [b.size.y, b.size.x] : [b.size.x, b.size.y];
    const type = (Object.keys(CONTAINERS) as ContainerType[]).find((t) => near(CONTAINERS[t].length, l));
    if (type && near(w, CONTAINER_WIDTH)) return { type, turned };
  }
  return null;
}

/** From a container's own axes (length X, width Y, from its corner) to the drawing. */
const placeIn = (b: Box, turned: boolean) => (p: Vec3) =>
  turned ? vec(b.origin.x + b.size.x - p.y, b.origin.y + p.x, b.origin.z + p.z) : vec(b.origin.x + p.x, b.origin.y + p.y, b.origin.z + p.z);

/** Middles of the holes in the long sides of the corner fittings, on the face of the side; none for other boxes. */
export function fittingPoints(b: Box): Vec3[] {
  const kind = containerKind(b);
  if (!kind) return [];
  const [L, W] = [CONTAINERS[kind.type].length, CONTAINER_WIDTH];
  const at = placeIn(b, kind.turned);
  return [FITTING.x, L - FITTING.x].flatMap((x) =>
    [0, W].flatMap((y) => [FITTING.side.z, b.size.z - FITTING.side.z].map((z) => at(vec(x, y, z)))),
  );
}

/** A container as it looks: corner fittings with their holes, posts, rails, corrugated walls and doors. */
export function containerSolid(b: Box): Solid | null {
  const kind = containerKind(b);
  if (!kind) return null;
  return placed(shell(kind.type, b.size.z), placeIn(b, kind.turned));
}

const shells = new Map<string, Solid>();

function shell(type: ContainerType, H: number): Solid {
  const key = `${type} ${H}`;
  const known = shells.get(key);
  if (known) return known;
  const L = CONTAINERS[type].length;
  const W = CONTAINER_WIDTH;
  const F = FITTING;
  const parts: Solid[] = [];

  // a mirror would turn faces inside out, so the fitting is built for each corner by its own numbers
  for (const atEnd of [false, true])
    for (const far of [false, true])
      for (const top of [false, true]) {
        const X = (x: number) => (atEnd ? L - x : x);
        const Y = (y: number) => (far ? W - y : y);
        const Z = (z: number) => (top ? H - z : z);
        parts.push(...fitting(X, Y, Z));
      }

  // corner posts between the fittings
  for (const [x0, x1] of [
    [8, 158],
    [L - 158, L - 8],
  ] as const)
    for (const [y0, y1] of [
      [8, 98],
      [W - 98, W - 8],
    ] as const)
      parts.push(block(x0, x1, y0, y1, F.height, H - F.height));

  const roof = H - ROOF_DROP;
  const [from, to] = [F.length, L - F.length];
  // the bottom rail in pieces around the forklift pockets
  const pockets = CONTAINERS[type].pockets ? POCKETS.centers.map((c) => [c - POCKETS.length / 2, c + POCKETS.length / 2] as const) : [];
  const solidFrom = [from, ...pockets.map((p) => p[1])];
  const solidTo = [...pockets.map((p) => p[0]), to];
  for (const side of [0, 1]) {
    const Y = (a: number, c: number): [number, number] => (side ? [W - c, W - a] : [a, c]);
    parts.push(block(from, to, ...Y(RAIL.inset, RAIL.inset + RAIL.size), roof - RAIL.size, roof));
    const [y0, y1] = Y(8, 44);
    solidFrom.forEach((x, i) => parts.push(block(x, solidTo[i]!, y0, y1, 12, 170)));
    for (const [a, c] of pockets) parts.push(block(a, c, y0, y1, 12, 30), block(a, c, y0, y1, 145, 170));
    parts.push(corrugated(WALL.from, L - WALL.from, ...Y(WALL.ridge, WALL.hollow), 170, roof - RAIL.size, side === 1));
  }
  // front end: sill, header and a corrugated wall; the doors are at the other end
  const [y0, y1] = [F.width, W - F.width];
  for (const [x0, x1] of [
    [8, 68],
    [L - 68, L - 8],
  ] as const)
    parts.push(block(x0, x1, y0, y1, 12, DOORS.sill), block(x0, x1, y0, y1, roof - 90, roof));
  const front = corrugated(98, W - 98, 14, 58, 150, roof - 90, false);
  parts.push(placed(front, (p) => vec(p.y, W - p.x, p.z)));
  for (const leaf of [0, 1]) {
    const [a, c] = leaf ? [W / 2 + 6, W - 104] : [104, W / 2 - 6];
    parts.push(block(L - 74, L - 44, a, c, 152, roof - 92));
    for (const k of [0.3, 0.75]) {
      const y = leaf ? a + (1 - k) * (c - a) : a + k * (c - a);
      const rod = circle(17, [L - 25, y], 12);
      parts.push(prism(rod, [], ([x, v], end) => vec(x, v, end ? roof - 30 : DOORS.low)));
      for (const z of [90, 600, 1100, 1900, roof - 80]) parts.push(block(L - 44, L - 6, y - 40, y + 40, z, z + 40));
    }
  }
  parts.push(block(70, L - 76, 50, W - 50, 150, 178)); // floor
  for (let x = 400; x < L - 300; x += 610) parts.push(block(x, x + 45, 44, W - 44, 40, 150));
  parts.push(block(from - 100, to + 100, RAIL.inset + RAIL.size, W - RAIL.inset - RAIL.size, roof - 14, roof - 10)); // roof sheet
  const s = merge(parts);
  shells.set(key, s);
  return s;
}

type Along = (v: number) => number;

/** One corner fitting; the three maps place it, mirrored where the corner is. */
function fitting(X: Along, Y: Along, Z: Along): Solid[] {
  const F = FITTING;
  const t = F.load.thickness;
  // one mirrored axis turns faces over: swapping the ends of a prism puts them right
  const flip = (X(0) > X(1) !== Y(0) > Y(1)) !== Z(0) > Z(1);
  const plate = (outline: Flat[], holes: Flat[][], at: (a: number, b: number, d: 0 | 1) => Vec3) =>
    prism(outline, holes, ([a, b], end) => at(a, b, flip ? ((1 - end) as 0 | 1) : end));
  const r = F.load.diameter / 2;
  // two arcs of the circle joined by the straight sides it is cut to
  const open = Math.asin(F.load.width / 2 / r);
  const mouth = [0, Math.PI].flatMap((mid) =>
    Array.from({ length: 9 }, (_, i): Flat => {
      const a = mid + open * (i / 4 - 1);
      return [F.x + r * Math.cos(a), F.y + r * Math.sin(a)];
    }),
  );
  const thin = 6;
  const lap = t - 8; // the side hole reaches down to the inside of the thick face; let the plates run into it
  return [
    plate(rect(0, F.length, 0, F.width), [mouth], (x, y, d) => vec(X(x), Y(y), Z(d ? t : 0))),
    // the long side: x × z faces −y
    plate(rect(0, F.length, lap, F.height), [slot(F.side.width, F.side.height, [F.x, F.side.z])], (x, z, d) =>
      vec(X(x), Y(d ? 0 : F.wall), Z(z)),
    ),
    // the end: y × z faces +x
    plate(rect(F.wall, F.width, t, F.height), [slot(F.end.width, F.end.height, [F.y, F.end.z])], (y, z, d) =>
      vec(X(d ? F.wall : 0), Y(y), Z(z)),
    ),
    plate(rect(F.wall, F.width, t, F.height), [], (y, z, d) => vec(X(d ? F.length : F.length - thin), Y(y), Z(z))),
    plate(rect(F.wall, F.length - thin, t, F.height), [], (x, z, d) => vec(X(x), Y(d ? F.width - thin : F.width), Z(z))),
    plate(rect(F.wall, F.length - thin, F.wall, F.width - thin), [], (x, y, d) => vec(X(x), Y(y), Z(d ? F.height : F.height - thin))),
  ];
}

/** Upright corrugated sheet along X between two depths; `back` starts it at the far one. */
function corrugated(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, back: boolean): Solid {
  const { starts, length: w } = waves(x0, x1);
  const [out, deep] = back ? [y1, y0] : [y0, y1];
  const line: Flat[] = [];
  const [a, b] = WAVE.hollow;
  for (const x of starts) line.push([x, out], [x + w * WAVE.ridge, out], [x + w * a, deep], [x + w * b, deep]);
  line.push([x1, out]);
  const sheet = 3;
  const other = line.map(([x, y]): Flat => [x, y + sheet]).reverse();
  return prism([...line, ...other], [], ([x, y], end) => vec(x, y, end ? z1 : z0));
}
