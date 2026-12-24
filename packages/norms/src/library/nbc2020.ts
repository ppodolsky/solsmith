import type { KnownSoil } from '@buildkit/physics';
import type { FloorUse } from '../types';
import { entry, type Line } from './entry';

/** NBC 2020, division B, buildings of normal importance (Is = Iw = 1). */
export const NBC2020 = {
  exposure: entry('4.1.7.3.(5)', 'Ce = (h / over)^power, not below the least nor below the value at 6 m', {
    open: { over: 10, power: 0.2, factor: 1, least: 0.9 },
    rough: { over: 12, power: 0.3, factor: 0.7, least: 0.7 },
    from: 6,
  }),
  across: entry('T 4.1.7.6', 'CpCg by slope, wind across the ridge: surfaces 1 to 4, and the end zone', [
    [5, 0.75, -1.3, -0.7, -2],
    [20, 1, -1.3, -0.9, -2],
    [30, 1.05, 0.4, -0.8, -1],
    [45, 1.05, 0.4, -0.8, -1],
    [90, 1.05, 1.05, -0.7, -0.9],
  ]),
  pressed: entry<Line>('T 4.1.7.6', 'the part of surface 2 that presses, by slope', [
    [20, 0],
    [30, 0.4],
    [90, 1.05],
  ]),
  alongRidge: entry('T 4.1.7.6', 'wind along the ridge at any slope, and in the end zone', { all: -1.3, end: -2 }),
  wall: entry('T 4.1.7.6', 'on a wall facing the wind, and beside it', { push: 1.15, pull: -0.9 }),
  inside: entry('T 4.1.7.7', 'Cgi 2 with the middle row: pressure, and suction', { push: 2 * 0.3, pull: 2 * 0.45 }),
  gust: entry('4.1.7.3.(8)', 'Cg', 2),
  floors: entry<Record<FloorUse, number>>('T 4.1.5.3', 'people on floors, kPa', {
    home: 1.9,
    office: 4.8,
    crowd: 4.8,
    balcony: 4.8,
    attic: 1.4,
    loft: 0.5,
    terrace: 1.9,
  }),
  roof: entry('T 4.1.5.3', 'people on a roof, kPa', 1),
  snowBasic: entry('4.1.6.2', 'Cb, and depth of the snow, m, that can bury a roof: Ss over its weight, kN/m³', {
    cb: 0.8,
    buried: 1,
    density: { most: 4, grows: 0.43, from: 2.2 },
  }),
  snowSlides: entry('4.1.6.2', 'Cs: all of it up to one slope, none from the other, °', { all: 30, none: 70 }),
  snowDrift: entry('4.1.6.9', 'Ca on one slope of a gable: from this slope on, °', { from: 15, base: 0.25, per: 20, most: 1.25 }),
  combine: entry('4.1.3.2', 'factors: own weight pressing, alone, holding; snow and people; wind; the second load', {
    dead: 1.25,
    deadAlone: 1.4,
    holds: 0.9,
    live: 1.5,
    wind: 1.4,
    windSecond: 0.4,
    snowSecond: 0.5,
    withLive: 1,
  }),
  sag: entry('T 9.4.3.1', 'span over the sag allowed, and how much of the snow bends it', { limit: 180, ofSnow: 0.9 }),
  sagFloor: entry(
    'T 9.4.3.1',
    'span over the sag allowed of floors and of ceilings under gypsum, and of decks; own weight does not count',
    {
      all: 360,
      deck: 240,
    },
  ),
  footing: entry<Record<KnownSoil, number>>('T 9.4.4.1', 'under a footing, kPa', {
    gravel: 75,
    sand: 50,
    sandyLoam: 50,
    firm: 75,
    soft: 40,
  }),
  pileShare: entry('4.2.4.1', 'part of the strength of the soil used by a pile that is pressed, and pulled', { down: 0.4, up: 0.3 }),
};
