import { entry } from './entry';

/**
 * Soil by a kind anybody can tell with a spade. Every kind stands for the weaker half of what is
 * called so, and the ground water is taken to reach the surface: both can only be better.
 */
export const SOILS = ['gravel', 'sand', 'sandyLoam', 'firm', 'soft', 'bad'] as const;
/** `bad`: peat, mud, fill: nobody can say what they bear. */
export type SoilId = (typeof SOILS)[number];
export type KnownSoil = Exclude<SoilId, 'bad'>;

/** How wet the ground is before winter, by where it lies: high up, on the level, in a hollow. Frost lifts the more the wetter it is. */
export const GROUND_WATER = ['dry', 'usual', 'wet'] as const;
export type GroundWater = (typeof GROUND_WATER)[number];

/** What a thumb and a spade tell of it: the lower end of each kind. */
export const SOIL = {
  strength: entry<Record<KnownSoil, { phi: number } | { cu: number }>>(
    'field identification',
    'friction of sands, °; strength of clays without drainage, kPa',
    {
      gravel: { phi: 34 },
      sand: { phi: 28 },
      sandyLoam: { phi: 26 },
      firm: { cu: 50 },
      soft: { cu: 12 },
    },
  ),
  underWater: entry('buoyant weight', 'what a soil weighs in water, kN/m³', 10),
  moist: entry('usual values', 'what it weighs above the water, kN/m³: the lower end', 17),
  blade: entry('Terzaghi', 'of his Nq under the blade of a helical pile, as its makers do; Nc in clay', { nq: 0.6, nc: 9 }),
  adhesion: entry('Chance, helical piles against frost heave', 'part of the strength of clay that holds on to a steel shaft', 0.8),
};

/** How the cold of a winter goes into the ground. */
export const FREEZING = {
  depth: entry(
    'CBD-26, F 1',
    'design curve of the US Corps of Engineers, read off the figure: m at an index of so many °F-days, and the power it grows with',
    { metres: 0.508, at: 200, power: 0.486 },
  ),
  coldest: entry('Horne 1987', 'index of the coldest winter in ten from that of a usual one, °C-days', { base: 100, times: 1.29 }),
  never: entry('own estimate', 'index past which the ground may never thaw, °F-days', 5000),
};
