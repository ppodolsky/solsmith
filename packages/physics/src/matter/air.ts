import { entry } from './entry';

/** How air moves through openings, cracks and ducts, and what wind does to walls, for `air`. */
export const FLOW = {
  gas: entry('NISTIR 89-4072', 'density of dry air: kg·K/J by pressure and temperature, and Pa at the level of the sea', {
    perPascal: 0.0034838,
    sea: 101_325,
  }),
  viscosity: entry('NISTIR 89-4072', 'Pa·s at 0 °C, and more of it for each K', { cold: 1.71432e-5, perKelvin: 4.828e-8 }),
  crack: entry('EN 16798-7:2017, B.3.3.14', 'power of the pressure in the flow through leaks', 0.667),
  opening: entry('EN 16798-7:2017, 6.4.3.5', 'share of an open window that air goes through', 0.67),
  door: entry('NISTIR 89-4072', 'the same of a doorway or a hole in a thin wall', 0.6),
  tilted: entry('EN 15242:2007', 'share of a window hinged at the bottom that is open, by its angle, °', [
    [0, 0],
    [5, 0.09],
    [10, 0.17],
    [15, 0.25],
    [20, 0.33],
    [25, 0.39],
    [30, 0.46],
    [45, 0.62],
    [60, 0.74],
    [90, 0.9],
    [180, 1],
  ]),
  airing: entry('EN 15242:2007', 'a window on one side: what moves air without wind, by (m/s)² of wind, and by m of its height and K', {
    still: 0.01,
    wind: 0.001,
    warm: 0.0035,
  }),
  rough: entry('ASHRAE Fundamentals, ch. 21, T 1', 'mm of roughness of galvanized spiral duct: the middle of 0.06 to 0.12', 0.09),
};

/** Wind pressure over ½ρv². */
export const WIND = {
  wall: entry(
    'Swami and Chandra, FSEC-CR-163-86',
    'a wall of a low house that the wind blows straight at, and the terms by its angle and the sides of the house',
    {
      face: 0.6,
      base: 1.248,
      half: -0.703,
      square: -1.175,
      side: 0.131,
      cos: 0.769,
      ratio: 0.071,
      cos2: 0.717,
    },
  ),
  /** Below 10°, up to 30°, and steeper. */
  roof: entry('EN 16798-7:2017, T B.7', 'over a roof by its pitch: in the open, among trees and houses, and hidden behind them', {
    flat: [-0.7, -0.6, -0.5],
    pitched: [-0.6, -0.5, -0.4],
    steep: [-0.2, -0.2, -0.2],
  }),
  met: entry('ASHRAE Fundamentals, ch. 24, T 1', 'the field where wind is measured: power of the height, and m up to which it grows', {
    power: 0.14,
    layer: 270,
    height: 10,
  }),
  land: entry('ASHRAE Fundamentals, ch. 24, T 1', 'the same of the land around: open, with trees and houses, and a town', {
    open: { power: 0.14, layer: 270 },
    rough: { power: 0.22, layer: 370 },
    town: { power: 0.33, layer: 460 },
  }),
};
