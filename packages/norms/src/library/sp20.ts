import type { FloorUse } from '../types';
import { entry, type Line, type Rows } from './entry';

type Terrain = 'A' | 'B' | 'C';
/** Quarters of the depth from the windward edge, or its two ends for one slope. */
interface OpenRoofs {
  readonly gable: Rows;
  readonly valley: Rows;
  readonly down: Rows;
  readonly up: Rows;
}

/** SP 20.13330.2016 with amendments 1–5. The source shows 0.9 (7.3) and ψ 1, 0.9 (6.4) as pictures. */
export const SP20 = {
  snowDistricts: entry('T 10.1', 'weight of snow by district, kPa', [
    ['I', 0.5],
    ['II', 1],
    ['III', 1.5],
    ['IV', 2],
    ['V', 2.5],
    ['VI', 3],
    ['VII', 3.5],
    ['VIII', 4],
  ]),
  windDistricts: entry('T 11.1', 'wind pressure by district, kPa', [
    ['Ia', 0.17],
    ['I', 0.23],
    ['II', 0.3],
    ['III', 0.38],
    ['IV', 0.48],
    ['V', 0.6],
    ['VI', 0.73],
    ['VII', 0.85],
  ]),
  windByHeight: entry<Record<Terrain, Line>>('T 11.2', 'k by height in m and terrain', {
    A: [
      [5, 0.75],
      [10, 1],
      [20, 1.25],
      [40, 1.5],
    ],
    B: [
      [5, 0.5],
      [10, 0.65],
      [20, 0.85],
      [40, 1.1],
    ],
    C: [
      [5, 0.4],
      [10, 0.4],
      [20, 0.55],
      [40, 0.8],
    ],
  }),
  gusts: entry<Record<Terrain, Line>>('T 11.4', 'ζ by height in m and terrain', {
    A: [
      [5, 0.85],
      [10, 0.76],
      [20, 0.69],
      [40, 0.62],
    ],
    B: [
      [5, 1.22],
      [10, 1.06],
      [20, 0.92],
      [40, 0.8],
    ],
    C: [
      [5, 1.78],
      [10, 1.78],
      [20, 1.5],
      [40, 1.26],
    ],
  }),
  correlation: entry('T 11.6', 'ν by the sizes ρ (rows) and χ (columns) of the surface, m', {
    chi: [5, 10, 20, 40, 80, 160, 350],
    rows: [
      [0.1, 0.95, 0.92, 0.88, 0.83, 0.76, 0.67, 0.56],
      [5, 0.89, 0.87, 0.84, 0.8, 0.73, 0.65, 0.54],
      [10, 0.85, 0.84, 0.81, 0.77, 0.71, 0.64, 0.53],
      [20, 0.8, 0.78, 0.76, 0.73, 0.68, 0.61, 0.51],
      [40, 0.72, 0.72, 0.7, 0.67, 0.63, 0.57, 0.48],
      [80, 0.63, 0.63, 0.61, 0.59, 0.56, 0.51, 0.44],
      [160, 0.53, 0.53, 0.52, 0.5, 0.47, 0.44, 0.38],
    ],
  }),
  roofAcrossUp: entry('T В.3а', 'closed roofs, wind across the ridge, most suction: slope °, F, G, H, I, J', [
    [0, -1.8, -1.3, -0.7, -0.5, -0.5],
    [15, -0.9, -0.8, -0.3, -0.4, -1],
    [30, -0.5, -0.5, -0.2, -0.4, -0.5],
    [45, 0, 0, 0, -0.2, -0.3],
  ]),
  roofAcrossDown: entry('T В.3а', 'the same, most pressure: slope °, F, G, H', [
    [0, 0, 0, 0],
    [15, 0.2, 0.2, 0.2],
    [30, 0.7, 0.7, 0.4],
    [45, 0.7, 0.7, 0.6],
    [60, 0.7, 0.7, 0.7],
    [75, 0.8, 0.8, 0.8],
  ]),
  roofAlong: entry('T В.3б', 'closed roofs, wind along the ridge: slope °, F, G, H', [
    [0, -1.8, -1.3, -0.7],
    [15, -1.3, -1.3, -0.6],
    [30, -1.1, -1.4, -0.8],
    [45, -1.1, -1.4, -0.9],
    [60, -1.1, -1.2, -0.8],
  ]),
  roofCorner: entry('T В.12', 'peak suction at the corner of a flat roof', -3.4),
  wall: entry('T В.2', 'wind on a wall facing it, and suction beside it', { push: 0.8, pull: -0.8 }),
  wallEdge: entry('T В.12', 'peak suction at the edge of a wall', -2.2),
  inside: entry('В.1.9', 'pressure inside a closed building with small openings', 0.2),
  openRoofs: entry<OpenRoofs>('T В.4', 'open roofs by slope, °: ce1–ce4 of two slopes; ce1, ce2 of one', {
    gable: [
      [10, 0.5, -1.3, -1.1, 0],
      [20, 1.1, 0, 0, -0.4],
      [30, 2.1, 0.9, 0.6, 0],
    ],
    valley: [
      [10, 0, -1.1, -1.5, 0],
      [20, 1.5, 0.5, 0, 0],
      [30, 2, 0.8, 0.4, 0.4],
    ],
    down: [
      [10, 1.4, 0.4],
      [20, 1.8, 0.5],
      [30, 2.2, 0.6],
    ],
    up: [
      [10, 1.3, 0.2],
      [20, 1.4, 0.3],
      [30, 1.6, 0.4],
    ],
  }),
  fence: entry('T В.1', 'solid fence: up to so many heights from its end, cx', [
    [0.3, 2.1],
    [2, 1.8],
    [4, 1.4],
    [Infinity, 1.2],
  ]),
  floors: entry<Record<FloorUse, number>>('T 8.3', 'people on floors, kPa; a balcony by the strip along its railing', {
    home: 1.5,
    office: 2,
    crowd: 4,
    balcony: 4,
    attic: 0.7,
    loft: 0.7,
    terrace: 1.5,
  }),
  roofLive: entry('T 8.3 (9в)', 'people on a roof, kPa', 0.7),
  terraceSpot: entry('8.3.4 (б)', 'one load on a square of 10 cm of a terrace or a balcony, kN', 1),
  railing: entry('8.2.6 (а)', 'level push at the handrail of a dwelling, kN/m', 0.5),
  floorFactor: entry('8.2.7', 'safety factor of people on floors: below 2 kPa, and from there', { light: 1.3, heavy: 1.2 }),
  weightFactor: entry('T 7.1', 'safety factors of own weight; layers put on at the site get the largest', {
    steel: 1.05,
    wood: 1.1,
    other: 1.3,
  }),
  weightHolds: entry('7.3', 'of own weight where it helps', 0.9),
  snowFactor: entry('10.12', 'safety factor of snow', 1.4),
  windFactor: entry('11.4', 'safety factor of wind', 1.4),
  second: entry('6.4', 'of the second short-term load', 0.9),
  third: entry('6.4', 'of the third short-term load and the rest', 0.7),
  snowMelts: entry('T Б.1', 'no snow from this slope on, all of it up to the other, °', { none: 60, all: 30 }),
  drift: entry('Б.1', 'snow blown to one slope of a gable, and at which slopes, °', { mu: 1.25, from: 15, to: 40 }),
  sag: entry<Line>('T Д.1', 'span in m, and what part of it the sag may be: 1 / n', [
    [1, 120],
    [3, 150],
    [6, 200],
    [12, 250],
    [24, 300],
  ]),
  sagFloor: entry('T Д.1', 'how much of the people on a floor, and of the snow, bends it', { live: 0.35, snow: 0.5 }),
  shake: entry(
    'Д.2.2, T Д.2',
    'floors that people feel: p by use, kPa; part of the live load; steps a second; weight of a person, kN; b = k √(Q / pal)',
    {
      people: 0.25,
      crowd: 0.5,
      live: 0.35,
      steps: 1.5,
      person: 0.8,
      k: 125,
      sag: 30,
    },
  ),
};
