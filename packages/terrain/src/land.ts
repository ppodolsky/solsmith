/** A point of a plan, mm. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

/** A level place made on the land, in the project: its sides along X and Y, mm. */
export interface Pad {
  readonly min: Place;
  readonly max: Place;
  readonly level: number;
  /** Its banks go out so far for every metre up or down. */
  readonly bank: number;
}

/**
 * Levels of the ground on a square grid, and how the project lies on it. The survey keeps its own
 * levels; `at`, `turn` and `zero` say which point and which level of it are 0, 0, 0 of the project.
 */
export interface Land {
  readonly name: string;
  /** Between the lines of the grid, mm. */
  readonly step: number;
  /** Lines of the grid from west to east, and from south to north. */
  readonly columns: number;
  readonly rows: number;
  /** As surveyed, mm, row by row from the south-west corner; null where nothing was measured. */
  readonly levels: readonly (number | null)[];
  /** The point of the land, from its south-west corner, that is 0, 0 of the project. */
  readonly at: Place;
  /** How far the land is turned about that point, degrees anticlockwise. */
  readonly turn: number;
  /** The surveyed level that is 0 of the project. */
  readonly zero: number;
  readonly pad?: Pad;
}

/** Level of the ground under a point of the project, mm. */
export type Ground = (x: number, y: number) => number;
export const LEVEL_GROUND: Ground = () => 0;

const RAD = Math.PI / 180;
const turned = ({ x, y }: Place, degrees: number): Place => {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  return { x: x * c - y * s, y: x * s + y * c };
};
/** From the project to the land's own corner, and back. */
export function toLand(land: Land, p: Place): Place {
  const q = turned(p, -land.turn);
  return { x: q.x + land.at.x, y: q.y + land.at.y };
}
export const fromLand = (land: Land, p: Place): Place => turned({ x: p.x - land.at.x, y: p.y - land.at.y }, land.turn);

export const landSize = (l: Land): Place => ({ x: (l.columns - 1) * l.step, y: (l.rows - 1) * l.step });

const node = (l: Land, i: number, j: number): number | null => l.levels[j * l.columns + i] ?? null;

/** Surveyed level at a point of the land itself; null off it and where nothing was measured. */
function surveyed(l: Land, { x, y }: Place): number | null {
  const [u, v] = [x / l.step, y / l.step];
  if (!(u >= 0 && v >= 0 && u <= l.columns - 1 && v <= l.rows - 1)) return null;
  const [i, j] = [Math.min(Math.floor(u), l.columns - 2), Math.min(Math.floor(v), l.rows - 2)];
  const [s, t] = [u - i, v - j];
  // the same two triangles that are drawn: split from the south-west to the north-east
  const [a, c] = [node(l, i, j), node(l, i + 1, j + 1)];
  const b = s >= t ? node(l, i + 1, j) : node(l, i, j + 1);
  if (a === null || b === null || c === null) return null;
  return s >= t ? a + (b - a) * s + (c - b) * t : a + (b - a) * t + (c - b) * s;
}

/** Surveyed level in the project, or null where the survey has none. */
export function levelAt(land: Land, p: Place): number | null {
  const z = surveyed(land, toLand(land, p));
  return z === null ? null : z - land.zero;
}

/** How far a point is from a level place. */
export const awayFrom = ({ min, max }: Pick<Pad, 'min' | 'max'>, { x, y }: Place): number =>
  Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.y - y, 0, y - max.y));

/** What is left of a level of the ground once a place is levelled: flat inside, banks round it. */
export function levelled(pad: Pad, p: Place, z: number): number {
  const out = awayFrom(pad, p);
  if (!out) return pad.level;
  const rise = pad.bank > 0 ? out / pad.bank : Infinity;
  return Math.min(pad.level + rise, Math.max(pad.level - rise, z));
}

/** The ground under a project, with the place that is levelled on it. */
export function groundUnder(land: Land): Ground {
  const natural = naturalGround(land);
  const { pad } = land;
  return pad ? (x, y) => levelled(pad, { x, y }, natural(x, y)) : natural;
}

/** The ground as surveyed; past the edges of the survey it goes on as at the nearest measured spot. */
export function naturalGround(land: Land): Ground {
  const nearest = (p: Place): number => {
    let [best, far] = [land.zero, Infinity];
    for (let j = 0; j < land.rows; j++)
      for (let i = 0; i < land.columns; i++) {
        const z = node(land, i, j);
        const d = (i * land.step - p.x) ** 2 + (j * land.step - p.y) ** 2;
        if (z !== null && d < far) [best, far] = [z, d];
      }
    return best;
  };
  return (x, y) => {
    const p = toLand(land, { x, y });
    return (surveyed(land, p) ?? nearest(p)) - land.zero;
  };
}

/** The land moved and turned so that the point of the project `from` stands where `to` was. */
export function shifted(land: Land, from: Place, to: Place, turn = land.turn): Land {
  const [spot, off] = [toLand(land, to), turned(from, -turn)];
  return { ...land, turn, at: { x: spot.x - off.x, y: spot.y - off.y } };
}

/** The highest, the lowest and the mean level of the ground under a rectangle. */
export function levelsUnder(ground: Ground, { min, max }: Pick<Pad, 'min' | 'max'>): { highest: number; lowest: number; average: number } {
  const steps = Array.from({ length: 13 }, (_, k) => k / 12);
  const z = steps.flatMap((i) => steps.map((j) => ground(min.x + (max.x - min.x) * i, min.y + (max.y - min.y) * j)));
  return { highest: Math.max(...z), lowest: Math.min(...z), average: z.reduce((a, b) => a + b, 0) / z.length };
}

export function levelRange(l: Land): { min: number; max: number } {
  let [min, max] = [Infinity, -Infinity];
  for (const z of l.levels)
    if (z !== null) {
      if (z < min) min = z;
      if (z > max) max = z;
    }
  return { min, max };
}

/** Its triangles in the project with the levelled place made, and lines of equal level `interval` apart, as pairs of points. */
export function landMesh(land: Land, interval = 0): { positions: Float64Array; triangles: Uint32Array; contours: Float64Array } {
  const { columns, rows, step } = land;
  const positions = new Float64Array(columns * rows * 3);
  const triangles: number[] = [];
  const contours: number[] = [];
  const levels = land.levels.slice(); // as surveyed, but for the levelled place
  const known = (k: number) => levels[k] != null;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const p = fromLand(land, { x: i * step, y: j * step });
      const k = j * columns + i;
      const z = levels[k] ?? null;
      if (z !== null && land.pad) levels[k] = levelled(land.pad, p, z - land.zero) + land.zero;
      positions.set([p.x, p.y, (levels[k] ?? land.zero) - land.zero], k * 3);
    }
  /** Where the plane of a level cuts a triangle. */
  const cut = (t: readonly [number, number, number]) => {
    const z = t.map((k) => levels[k]!);
    for (let level = Math.ceil(Math.min(...z) / interval) * interval; level <= Math.max(...z); level += interval) {
      const ends = t.flatMap((a, e) => {
        const b = t[(e + 1) % 3]!;
        const [za, zb] = [levels[a]!, levels[b]!];
        if (za < level === zb < level) return [];
        const s = (level - za) / (zb - za);
        return [0, 1, 2].map((k) => positions[a * 3 + k]! + s * (positions[b * 3 + k]! - positions[a * 3 + k]!));
      });
      if (ends.length === 6) contours.push(...ends);
    }
  };
  for (let j = 0; j + 1 < rows; j++)
    for (let i = 0; i + 1 < columns; i++) {
      const a = j * columns + i;
      const [b, c, d] = [a + 1, a + columns + 1, a + columns];
      for (const t of [
        [a, b, c],
        [a, c, d],
      ] as const) {
        if (!t.every(known)) continue;
        triangles.push(...t);
        if (interval > 0) cut(t);
      }
    }
  return { positions, triangles: Uint32Array.from(triangles), contours: Float64Array.from(contours) };
}

/** A round interval that gives a hillside some ten lines, mm. */
export function contourInterval(l: Land): number {
  const { min, max } = levelRange(l);
  return [100, 250, 500, 1000, 2500, 5000].find((s) => (max - min) / s <= 14) ?? 10_000;
}
