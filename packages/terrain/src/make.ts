import Delaunator from 'delaunator';
import type { Land } from './land';

/** What was measured, in the units of the file: X east, Y north, Z up. */
export interface Survey {
  /** x, y, z of every point. */
  readonly points: Float64Array;
  /** Triangles between them when the file has any. */
  readonly triangles: Uint32Array | null;
}

/** For files whose first column goes north. */
export function swapped(s: Survey): Survey {
  const points = new Float64Array(s.points.length);
  for (let i = 0; i < points.length; i += 3) points.set([s.points[i + 1]!, s.points[i]!, s.points[i + 2]!], i);
  return { points, triangles: s.triangles };
}

export class LandError extends Error {
  constructor(readonly code: 'fewPoints' | 'line' | 'huge') {
    super(code);
    this.name = 'LandError';
  }
}

/** Without the points that no triangle uses: a stray one would stretch the land to where it lies. */
function used({ points, triangles }: Survey): Survey {
  if (!triangles) return { points, triangles };
  const place = new Map<number, number>();
  for (const k of triangles) if (!place.has(k)) place.set(k, place.size);
  if (place.size === points.length / 3) return { points, triangles };
  const out = new Float64Array(place.size * 3);
  for (const [from, to] of place) out.set(points.subarray(from * 3, from * 3 + 3), to * 3);
  return { points: out, triangles: triangles.map((k) => place.get(k)!) };
}

const LINES = 120; // of the grid along the longer side: 15 000 levels at most are saved with the project
const FINEST = 100; // mm
/** The longest land there is, mm: 20 km is a wrong unit, not a plot. */
export const LONGEST = 20e6;
const DENSE = 60_000; // points a triangulation takes in a blink on a phone

const boundsOf = (p: Float64Array) => {
  const [min, max] = [
    [Infinity, Infinity],
    [-Infinity, -Infinity],
  ];
  for (let i = 0; i < p.length; i += 3)
    for (const k of [0, 1] as const) {
      min[k] = Math.min(min[k]!, p[i + k]!);
      max[k] = Math.max(max[k]!, p[i + k]!);
    }
  return { x: min[0]!, y: min[1]!, w: max[0]! - min[0]!, h: max[1]! - min[1]! };
};

/** One point for every cell of a fine grid, the mean of what is in it: a laser scan has millions. */
function thinned(points: Float64Array, cell: number): Float64Array {
  const { x, y, w } = boundsOf(points);
  const columns = Math.floor(w / cell) + 1;
  const cells = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < points.length; i += 3) {
    const key = Math.floor((points[i + 1]! - y) / cell) * columns + Math.floor((points[i]! - x) / cell);
    const c = cells.get(key);
    if (c) {
      for (const k of [0, 1, 2] as const) c[k] += points[i + k]!;
      c[3]++;
    } else cells.set(key, [points[i]!, points[i + 1]!, points[i + 2]!, 1]);
  }
  const out = new Float64Array(cells.size * 3);
  let at = 0;
  for (const c of cells.values()) for (const k of [0, 1, 2] as const) out[at++] = c[k] / c[3];
  return out;
}

const round = (raw: number) => {
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10] as const).map((k) => k * ten).find((s) => s >= raw - 1e-9)!;
};

export interface LandOptions {
  readonly name: string;
  /** mm in a unit of the file. */
  readonly unit: number;
}

/** A grid of levels from a survey. The middle of the land becomes the middle of the project, at its own level. */
export function makeLand(survey: Survey, { name, unit }: LandOptions): Land {
  const { points: raw, triangles } = used(survey);
  if (raw.length < 9) throw new LandError('fewPoints');
  let points: Float64Array = raw.map((v) => v * unit);
  const b = boundsOf(points);
  const long = Math.max(b.w, b.h);
  if (long > LONGEST) throw new LandError('huge');
  if (Math.min(b.w, b.h) < FINEST) throw new LandError('line');
  const step = Math.max(FINEST, round(long / LINES));
  if (!triangles && points.length / 3 > DENSE) points = thinned(points, step / 2);

  // from its own corner: survey coordinates are millions of metres, and plain numbers lose the millimetres
  const [columns, rows] = [Math.floor(b.w / step + 1e-6) + 1, Math.floor(b.h / step + 1e-6) + 1];
  if (columns < 2 || rows < 2) throw new LandError('line');
  const [x0, y0] = [b.x + (b.w - (columns - 1) * step) / 2, b.y + (b.h - (rows - 1) * step) / 2];
  const n = points.length / 3;
  const flat = new Float64Array(n * 2);
  for (let i = 0; i < n; i++) [flat[i * 2], flat[i * 2 + 1]] = [(points[i * 3]! - x0) / step, (points[i * 3 + 1]! - y0) / step];
  const faces = triangles ?? new Delaunator(flat).triangles;
  if (!faces.length) throw new LandError('line');

  const levels = new Array<number | null>(columns * rows).fill(null);
  for (let f = 0; f < faces.length; f += 3) {
    const [a, q, r] = [faces[f]!, faces[f + 1]!, faces[f + 2]!];
    const [ax, ay, bx, by, cx, cy] = [flat[a * 2]!, flat[a * 2 + 1]!, flat[q * 2]!, flat[q * 2 + 1]!, flat[r * 2]!, flat[r * 2 + 1]!];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const low = 1e-6; // a node on the line between two triangles belongs to both
    for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - low)); j <= Math.min(rows - 1, Math.max(ay, by, cy) + low); j++)
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - low)); i <= Math.min(columns - 1, Math.max(ax, bx, cx) + low); i++) {
        const u = ((bx - i) * (cy - j) - (cx - i) * (by - j)) / area;
        const v = ((cx - i) * (ay - j) - (ax - i) * (cy - j)) / area;
        const w = 1 - u - v;
        if (u < -low || v < -low || w < -low) continue;
        const z = Math.round(u * points[a * 3 + 2]! + v * points[q * 3 + 2]! + w * points[r * 3 + 2]!);
        const k = j * columns + i;
        // of a scanned shape its upper side is the ground
        if (levels[k] == null || z > levels[k]) levels[k] = z;
      }
  }
  if (levels.every((z) => z === null)) throw new LandError('line');
  const land: Land = { name, step, columns, rows, levels, at: { x: 0, y: 0 }, turn: 0, zero: 0 };
  return placed(land, { x: ((columns - 1) * step) / 2, y: ((rows - 1) * step) / 2 });
}

/** The nearest measured point of the land to `at` becomes 0, 0, 0 of the project. */
function placed(land: Land, at: { x: number; y: number }): Land {
  let [best, far] = [0, Infinity];
  land.levels.forEach((z, k) => {
    const d = ((k % land.columns) * land.step - at.x) ** 2 + (Math.floor(k / land.columns) * land.step - at.y) ** 2;
    if (z !== null && d < far) [best, far] = [k, d];
  });
  return {
    ...land,
    at: { x: (best % land.columns) * land.step, y: Math.floor(best / land.columns) * land.step },
    zero: land.levels[best]!,
  };
}
