import type { KnownSoil } from '../types';
import { entry } from './entry';

/** Soil by what a thumb and a spade tell, for codes that leave its strength to a survey: the lower end of each kind. */
export const FEEL = {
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
  blade: entry('Terzaghi', 'of his Nq under the blade of a helical pile, as its makers do; Nc in clay', { nq: 0.6, nc: 9 }),
  frostGrip: entry('one season', 'part of the strength of the soil that holds a pile against frost', 0.5),
};
