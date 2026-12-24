import { entry } from '../entry';

/** SP 50.13330.2024, thermal protection of buildings: dwellings. */
export const SP50 = {
  /** Resistance = a × degree-days + b, m²·K/W. */
  wants: entry('T 3', 'resistance of a surface: a and b by degree-days of the season, m²·K/W', {
    wall: [0.00035, 1.4],
    roof: [0.0005, 2.2],
    level: [0.00045, 1.9],
  }),
  window: entry('T 3', 'resistance of windows and glazed doors by degree-days', [
    [1000, 0.49],
    [2000, 0.49],
    [4000, 0.63],
    [6000, 0.73],
    [8000, 0.75],
    [10000, 0.77],
    [12000, 0.8],
  ]),
  door: entry('5.4', 'of what a wall needs so as not to sweat, for the entrance', 0.6),
  drop: entry('T 5', 'K between the air of the rooms and the surface, at most', { wall: 4, roof: 3, floor: 2 }),
  inside: entry('T 4', 'W/(m²·K) from the air to walls, floors and even ceilings', 8.7),
  outside: entry('T 6', 'W/(m²·K) from a surface to the air: outside, and to a ventilated gap or an attic', { open: 23, sheltered: 12 }),
  damp: entry('5.7', 'relative humidity in dwellings for the dew point', 0.55),
  cold: entry('5.2', 'the season: days whose mean is under this, °C', 8),
  /** Heat for a house over the season, by annex Б. */
  spends: entry('T 14', 'W/(m³·°C) a house for one family may take: m² of floor; with one storey, two, three, four', [
    [50, 0.579, 0.579, 0.579, 0.579],
    [100, 0.517, 0.558, 0.558, 0.558],
    [150, 0.455, 0.496, 0.538, 0.538],
    [250, 0.414, 0.434, 0.455, 0.476],
    [400, 0.372, 0.372, 0.393, 0.414],
    [600, 0.359, 0.359, 0.359, 0.372],
    [1000, 0.336, 0.336, 0.336, 0.336],
  ]),
  steers: entry('(Б.2)', 'part of the free heat that heating with thermostats and a boiler that minds the weather makes use of', 0.9),
  lives: entry('Б.5', 'W for every m² of living rooms: with so many m² of floor for each person, and between', [
    [20, 17],
    [45, 10],
  ]),
  aired: entry('Б.3', 'part of the volume that is air, walls inside counted', 0.85),
} as const;

/** SP 50.13330.2012, the edition before: the only one with letters for how much a house takes. */
export const SP50_2012 = {
  letters: entry('T 15', '% more or less than the norm, at most', [
    ['A++', -60],
    ['A+', -50],
    ['A', -40],
    ['B+', -30],
    ['B', -15],
    ['C+', -5],
    ['C', 5],
    ['C-', 15],
    ['D', 50],
    ['E', Infinity],
  ]),
} as const;

/** GOST 30494-2011: air in dwellings. */
export const GOST30494 = {
  warm: entry('T 1', '°C of a living room: the least of the best range, and where the coldest five days are -31 °C or below', {
    usual: 20,
    cold: 21,
    from: -31,
  }),
} as const;

/** SP 55.13330.2016, houses for one family, and SP 60.13330.2020, heating and ventilation: air, m³/h. */
export const SP55 = {
  extract: entry('9.7', 'air out of a kitchen; and of a bath, a toilet or a shower, m³/h', { kitchen: 60, bath: 25, toilet: 25 }),
  idle: entry('9.7', 'changes of air an hour in rooms nobody is in', 0.2),
} as const;
export const SP60 = {
  person: entry('T В.1', 'm³/h for everybody, and changes of air an hour at least, with more than 20 m² for each', {
    each: 30,
    changes: 0.35,
  }),
  crowded: entry('T В.1', 'm³/h for every m² of living space, with less than that', { under: 20, metre: 3 }),
  speed: entry('T Л.1', 'm/s in ducts of dwellings: at the rooms, and along corridors', { branch: 2, trunk: 3 }),
} as const;

/** SanPiN 1.2.3685-21, table 5.58: direct sun in dwellings. */
export const SANPIN = {
  sun: entry('T 5.58', 'from which latitude; hours a day in at least one room; from day to day of the year, both included', [
    { from: 58, hours: 2.5, first: 112, last: 234 },
    { from: 48, hours: 2, first: 112, last: 234 },
    { from: 0, hours: 1.5, first: 53, last: 295 },
  ]),
  broken: entry('п. 166', 'with breaks: hours more, and the longest piece at least', { more: 0.5, piece: 1 }),
  /** GOST R 57795-2017. */
  dawn: entry('GOST R 57795, 5.3', 'hours after sunrise and before sunset that do not count: south and north of 58°', {
    south: 1,
    north: 1.5,
  }),
} as const;
