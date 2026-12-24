import { entry, type Line } from './entry';

type Exposure = 'B' | 'C' | 'D';
/** Net coefficients of the windward and the leeward half by slope, one pair per load case. */
export type Halves = readonly [slope: number, ...cases: readonly (readonly [number, number])[]];

/**
 * ASCE 7-22. The standard itself is sold; see `DOCS` for where each number was read. Published
 * calculation sheets confirm the pitched open roof and the single slope at 0, 15 and 30°; its rows at
 * 7.5 and 22.5° are unconfirmed, though they lie close to a line between those.
 */
export const ASCE7 = {
  byHeight: entry<Record<Exposure, Line>>('T 26.10-1', 'Kz by height in feet and exposure', {
    B: [
      [15, 0.57],
      [20, 0.62],
      [25, 0.66],
      [30, 0.7],
      [40, 0.74],
      [50, 0.79],
      [60, 0.83],
    ],
    C: [
      [15, 0.85],
      [20, 0.9],
      [25, 0.94],
      [30, 0.98],
      [40, 1.04],
      [50, 1.09],
      [60, 1.13],
    ],
    D: [
      [15, 1.03],
      [20, 1.08],
      [25, 1.12],
      [30, 1.16],
      [40, 1.22],
      [50, 1.27],
      [60, 1.31],
    ],
  }),
  pressure: entry('(26.10-1)', 'psf per mph²', 0.00256),
  direction: entry('T 26.6-1', 'Kd', 0.85),
  gust: entry('26.11.1', 'G', 0.85),
  inside: entry('T 26.13-1', 'GCpi of a closed building', 0.18),
  least: entry('27.1.5', 'least wind on walls and open roofs, psf', 16),
  wall: entry('F 27.3-1', 'Cp of a wall facing the wind, and beside it', { push: 0.8, pull: -0.7 }),
  roofUp: entry('F 27.3-1', 'windward slope, most suction: slope °, at h/L up to 0.25, 0.5, from 1', [
    [10, -0.7, -0.9, -1.3],
    [15, -0.5, -0.7, -1],
    [20, -0.3, -0.4, -0.7],
    [25, -0.2, -0.3, -0.5],
    [30, -0.2, -0.2, -0.3],
    [35, 0, -0.2, -0.2],
    [45, 0, 0, 0],
  ]),
  roofDown: entry('F 27.3-1', 'the same, most pressure', [
    [10, 0, 0, 0],
    [15, 0, 0, 0],
    [20, 0.2, 0, 0],
    [25, 0.3, 0.2, 0],
    [30, 0.3, 0.2, 0.2],
    [35, 0.4, 0.3, 0.2],
    [45, 0.4, 0.4, 0.3],
    [60, 0.6, 0.6, 0.6],
  ]),
  roofLee: entry('F 27.3-1', 'leeward slope, the same columns', [
    [10, -0.3, -0.5, -0.7],
    [15, -0.5, -0.5, -0.6],
    [20, -0.6, -0.6, -0.6],
  ]),
  roofAlong: entry<Line>('F 27.3-1', 'wind along the ridge: h/L, suction', [
    [0.5, 0.9],
    [1, 1.3],
  ]),
  monoOpen: entry<readonly Halves[]>(
    'F 27.3-4',
    'open roof with one slope, clear flow: cases A and B, wind from the low and from the high side',
    [
      [0, [1.2, 0.3], [-1.1, -0.1]],
      [7.5, [-0.6, -1], [-1.4, 0], [0.9, 1.5], [1.6, 0.3]],
      [15, [-0.9, -1.3], [-1.9, 0], [1.3, 1.6], [1.8, 0.6]],
      [22.5, [-1.5, -1.6], [-2.4, -0.3], [1.7, 1.8], [2.2, 0.7]],
      [30, [-1.8, -1.8], [-2.5, -0.5], [2.1, 2.1], [2.6, 1]],
    ],
  ),
  monoBlocked: entry<readonly Halves[]>('F 27.3-4', 'the same with something under it', [
    [0, [-0.5, -1.2], [-1.1, -0.6]],
    [7.5, [-1, -1.5], [-1.7, -0.8], [-0.2, -1.2], [0.8, -0.3]],
    [15, [-1.1, -1.5], [-2.1, -0.6], [0.4, -1.1], [1.2, -0.3]],
    [22.5, [-1.5, -1.7], [-2.3, -0.9], [0.5, -1], [1.3, 0]],
    [30, [-1.5, -1.8], [-2.3, -1.1], [0.6, -1], [1.6, 0.1]],
  ]),
  duoOpen: entry<readonly Halves[]>('F 27.3-5', 'open roof with two slopes, clear flow', [
    [7.5, [1.1, -0.3], [0.2, -1.2]],
    [15, [1.1, -0.4], [0.1, -1.1]],
    [22.5, [1.1, 0.1], [-0.1, -0.8]],
    [30, [1.3, 0.3], [-0.1, -0.9]],
    [37.5, [1.3, 0.6], [-0.2, -0.6]],
    [45, [1.1, 0.9], [-0.3, -0.5]],
  ]),
  duoBlocked: entry<readonly Halves[]>('F 27.3-5', 'the same with something under it', [
    [7.5, [-1.6, -1], [-0.9, -1.7]],
    [15, [-1.2, -1], [-0.6, -1.6]],
    [22.5, [-1.2, -1.2], [-0.8, -1.7]],
    [30, [-0.7, -0.7], [-0.2, -1.1]],
    [37.5, [-0.6, -0.6], [-0.3, -0.9]],
    [45, [-0.5, -0.5], [-0.3, -0.7]],
  ]),
  openAlong: entry('F 27.3-7', 'open roof, wind along the eaves: down and up, clear and blocked', {
    clear: { down: 0.8, up: -0.8 },
    blocked: { down: 0.5, up: -1.2 },
  }),
  fence: entry('F 29.3-1', 'free-standing wall on the ground: length over height, Cf in cases A and B', [
    [1, 1.45],
    [2, 1.4],
    [4, 1.35],
    [10, 1.3],
  ]),
  fenceEnd: entry('F 29.3-1', 'the same at the windward end, case C, and what is left of it for a wall on the ground', {
    ground: 0.8,
    rows: [
      [2, 2.25],
      [3, 2.6],
      [4, 2.9],
      [5, 3.1],
      [6, 3.3],
      [7, 3.4],
      [8, 3.55],
      [9, 3.65],
      [10, 3.75],
      [13, 4],
      [45, 4.3],
    ],
  }),
  snow: entry('(7.3-1)', 'pf = 0.7 Ce Ct pg: Ce, and Ct of a roof that is not heated', { flat: 0.7, exposure: 1, cold: 1.2 }),
  snowSlides: entry('7.4', 'Cs when nothing says that snow slides off: 1 up to one slope, 0 from the other, °', { all: 45, none: 70 }),
  snowLeast: entry('7.3.3', 'least snow on a low roof, psf, and up to which slope, °', { most: 30, slope: 15 }),
  snowDrift: entry('7.6.1', 'slopes of a gable that snow drifts over, °, and how wide a half the simple rule is for, ft', {
    from: 2.38,
    to: 30.2,
    wide: 20,
  }),
  combine: entry('2.3.1', 'factors: own weight pressing, alone, holding; people; the second load', {
    dead: 1.2,
    deadAlone: 1.4,
    holds: 0.9,
    live: 1.6,
    second: 0.5,
    snowSecond: 0.3,
    crowdSecond: 1,
  }),
  both: entry('2.4.1', 'of people and of snow when both bend something; from memory', 0.75),
};
