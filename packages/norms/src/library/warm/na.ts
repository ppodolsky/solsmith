import { entry } from '../entry';

/** W/(m²·K) in a Btu/(h·ft²·°F). */
export const BTU = 5.678;

/** IECC 2024, houses; values shared by the states that adopted it. Zones: 0, 1, 2, 3, 4, 5 and 4C, 6, 7 and 8. */
export const IECC = {
  zones: entry('T R402.1.2', 'columns of the tables', ['0', '1', '2', '3', '4', '5', '6', '7']),
  most: entry('T R402.1.2', 'most heat through a surface, Btu/(h·ft²·°F), by zone', {
    window: [0.5, 0.5, 0.4, 0.3, 0.3, 0.28, 0.28, 0.27],
    level: [0.035, 0.035, 0.03, 0.03, 0.026, 0.026, 0.026, 0.026],
    roof: [0.039, 0.039, 0.039, 0.039, 0.032, 0.032, 0.032, 0.028],
    frame: [0.084, 0.084, 0.084, 0.06, 0.045, 0.045, 0.045, 0.045],
    mass: [0.197, 0.197, 0.165, 0.098, 0.098, 0.082, 0.06, 0.057],
    floor: [0.064, 0.064, 0.064, 0.047, 0.047, 0.033, 0.033, 0.028],
  }),
  slab: entry('T R402.1.3', 'insulation at the edge of a slab: R in h·ft²·°F/Btu, and feet of it, by zone', {
    r: [0, 0, 0, 10, 10, 10, 10, 10],
    feet: [0, 0, 0, 2, 3, 3, 4, 4],
  }),
  recovery: entry('R403.6.1', 'zones where heat of the air has to be given back, and the least share at 0 °C', {
    zones: ['6', '7', '8'],
    share: 0.65,
  }),
} as const;

/** IRC 2021: vapour retarders and air. */
export const IRC_AIR = {
  whole: entry('M1505.4.3', 'air for a house, l/s: for every m² of floor, and for every bedroom and one more', {
    metre: 0.0508,
    bedroom: 3.54,
  }),
  balanced: entry('M1505.4.3', 'less of it when it comes and goes through ducts in balance', 0.3),
  extract: entry('T M1505.4.4', 'l/s out of a kitchen, a bath and a toilet, when needed', { kitchen: 47.2, bath: 23.6, toilet: 23.6 }),
  retarder: entry('R702.7', 'zones where a film as tight as polyethylene has no place on the room side', ['0', '1', '2', '3', '4']),
} as const;

/** NBC of Canada 2020, 9.36, 9.32 and 9.25. Columns: zones 4, 5, 6, 7A, 7B, 8. Effective resistance, m²·K/W. */
export const NBC936 = {
  zones: entry('9.36.2.6', 'columns of the tables', ['4', '5', '6', '7A', '7B', '8']),
  plain: entry('T 9.36.2.6.-A, T 9.36.2.8.-A', 'without a recuperator', {
    level: [6.91, 8.67, 8.67, 10.43, 10.43, 10.43],
    roof: [4.67, 4.67, 4.67, 5.02, 5.02, 5.02],
    wall: [2.78, 3.08, 3.08, 3.08, 3.85, 3.85],
    floor: [4.67, 4.67, 4.67, 5.02, 5.02, 5.02],
    slab: [1.96, 1.96, 1.96, 3.72, 3.72, 4.59],
  }),
  recovered: entry('T 9.36.2.6.-B, T 9.36.2.8.-B', 'with one', {
    level: [6.91, 6.91, 8.67, 8.67, 10.43, 10.43],
    roof: [4.67, 4.67, 4.67, 5.02, 5.02, 5.02],
    wall: [2.78, 2.97, 2.97, 2.97, 3.08, 3.08],
    floor: [4.67, 4.67, 4.67, 5.02, 5.02, 5.02],
    slab: [1.96, 1.96, 1.96, 2.84, 2.84, 3.72],
  }),
  heated: entry('T 9.36.2.8.-A', 'under a floor with heating in it', [2.32, 2.32, 2.32, 2.84, 2.84, 2.84]),
  window: entry('T 9.36.2.7.-A', 'most heat through windows and doors, W/(m²·K)', [1.84, 1.84, 1.61, 1.61, 1.44, 1.44]),
  recovery: entry('9.36.3.9', 'least share of heat given back at 0 °C; and at -25 °C where January is colder than so many °C', {
    share: 0.6,
    deep: 0.55,
    under: -10,
  }),
  air: entry('9.32.3.3', 'l/s for a house at least, by bedrooms from one to five', [16, 18, 22, 26, 30]),
  extract: entry('9.32.3.7', 'l/s out of a kitchen, a bath and a toilet, when needed', { kitchen: 50, bath: 25, toilet: 25 }),
  warm: entry('9.32.3.4', '°C of the rooms', 22),
} as const;
