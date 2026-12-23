import { entry, type Rows } from './entry';

type Terrain = '0' | 'I' | 'II' | 'III' | 'IV';

/** EN 1991-1-4 with the recommended values. Roofs: cpe,10 of the strips F, G, H and on; F1 is cpe,1 of F, for fasteners. */
export const EN1991_1_4 = {
  terrain: entry<Record<Terrain, readonly [z0: number, zmin: number]>>('T 4.1', 'roughness length and least height, m', {
    '0': [0.003, 1],
    I: [0.01, 1],
    II: [0.05, 2],
    III: [0.3, 5],
    IV: [1, 10],
  }),
  profile: entry('(4.5), (4.7)', 'kr = 0.19 (z0 / z0,II)^0.07; density of air, kg/m³; turbulence', {
    kr: 0.19,
    power: 0.07,
    air: 1.25,
    gusts: 7,
  }),
  wall: entry('T 7.1', 'wind on a wall facing it; suction beside it, and at its edge', { push: 0.8, pull: -0.8, edge: -1.4 }),
  inside: entry('7.2.9', 'pressure and suction inside when the openings are not known', { push: 0.2, pull: 0.3 }),
  flat: entry('T 7.2', 'level roof with sharp eaves; what presses on it', { F: -1.8, G: -1.2, H: -0.7, F1: -2.5, down: 0.2 }),
  monoLow: entry('T 7.3a', 'one slope, wind on the low side: slope °, F, G, H, F1; two slopes have the same in T 7.4a', [
    [5, -1.7, -1.2, -0.6, -2.5],
    [15, -0.9, -0.8, -0.3, -2],
    [30, -0.5, -0.5, -0.2, -1.5],
    [45, 0, 0, 0, 0],
  ]),
  monoHigh: entry('T 7.3a', 'one slope, wind on the high side: slope °, F, G, H, F1', [
    [5, -2.3, -1.3, -0.8, -2.5],
    [15, -2.5, -1.3, -0.9, -2.8],
    [30, -1.1, -0.8, -0.8, -2.3],
    [45, -0.6, -0.5, -0.7, -1.3],
    [60, -0.5, -0.5, -0.5, -1],
  ]),
  leeward: entry('T 7.4a', 'the slope behind the ridge: slope °, I, J', [
    [5, -0.6, -0.6],
    [15, -0.4, -1],
    [30, -0.4, -0.5],
    [45, -0.2, -0.3],
  ]),
  roofDown: entry('T 7.3a, T 7.4a', 'what presses on a slope: slope °, F, G, H', [
    [5, 0, 0, 0],
    [15, 0.2, 0.2, 0.2],
    [30, 0.7, 0.7, 0.4],
    [45, 0.7, 0.7, 0.6],
    [60, 0.7, 0.7, 0.7],
    [75, 0.8, 0.8, 0.8],
  ]),
  along: entry('T 7.4b', 'two slopes, wind along the ridge: slope °, F, G, H, F1', [
    [5, -1.6, -1.3, -0.7, -2.2],
    [15, -1.3, -1.3, -0.6, -2],
    [30, -1.1, -1.4, -0.8, -1.5],
    [45, -1.1, -1.4, -0.9, -1.5],
    [60, -1.1, -1.2, -0.8, -1.5],
  ]),
  alongMono: entry('T 7.3b', 'one slope, wind along the eaves: slope °, the worse of F up and F low, G, H, F1', [
    [5, -2.1, -1.8, -0.6, -2.6],
    [15, -2.4, -1.9, -0.8, -2.9],
    [30, -2.1, -1.5, -1, -2.9],
    [45, -1.5, -1.4, -1, -2.4],
    [60, -1.2, -1.2, -1, -2],
  ]),
  canopyMono: entry<Rows>(
    'T 7.6',
    'open roof with one slope: slope °; all of it down, up when open below, up when blocked; the worst zone of each',
    [
      [0, 0.2, -0.5, -1.3, 1.8, -1.4, -2.2],
      [5, 0.4, -0.7, -1.4, 2.1, -1.8, -2.5],
      [10, 0.5, -0.9, -1.4, 2.4, -2.1, -2.7],
      [15, 0.7, -1.1, -1.4, 2.7, -2.5, -3],
      [20, 0.8, -1.3, -1.4, 2.9, -2.9, -3],
      [25, 1, -1.6, -1.4, 3.1, -3.2, -2.8],
      [30, 1.2, -1.8, -1.4, 3.2, -3.8, -2.7],
    ],
  ),
  canopyDuo: entry<Rows>('T 7.7', 'open roof with two slopes, a valley below zero: the same columns', [
    [-20, 0.7, -0.7, -1.3, 1.7, -1.6, -2.4],
    [-15, 0.5, -0.6, -1.4, 1.5, -1.6, -2.7],
    [-10, 0.4, -0.6, -1.4, 1.4, -1.5, -2.7],
    [-5, 0.3, -0.5, -1.3, 1.5, -1.6, -2.4],
    [5, 0.3, -0.6, -1.3, 1.8, -1.4, -2],
    [10, 0.4, -0.7, -1.3, 1.8, -1.5, -2],
    [15, 0.4, -0.8, -1.3, 1.9, -1.8, -2.2],
    [20, 0.6, -0.9, -1.3, 1.9, -2, -2.2],
    [25, 0.7, -1, -1.3, 1.9, -2, -2],
    [30, 0.9, -1, -1.3, 1.9, -2, -2],
  ]),
  canopyUneven: entry('F 7.16', 'what the windward row of posts gets: the force on one slope stands a quarter of the depth from its edge', {
    mono: 1.5,
    duo: 1,
  }),
  fence: entry('T 7.9', 'solid, no return corners: length over height, A, B, C, D', [
    [3, 2.3, 1.4, 1.2, 1.2],
    [5, 2.9, 1.8, 1.4, 1.2],
    [10, 3.4, 2.1, 1.7, 1.2],
  ]),
  fenceZones: entry('F 7.19', 'where the zones A, B, C, D end, heights from the end of the fence', [0.3, 2, 4, Infinity]),
};
