import type { KnownSoil } from '@buildkit/physics';
import type { FloorUse } from '../types';
import { entry } from './entry';

/** IBC 2024, chapters 16 and 18. */
export const IBC2024 = {
  floors: entry<Record<FloorUse, number>>('T 1607.1', 'people on floors, psf', {
    home: 40,
    office: 50,
    crowd: 100,
    balcony: 60,
    attic: 20,
    loft: 10,
    terrace: 40,
  }),
  roof: entry('T 1607.1', 'people on a roof, psf', 20),
  sag: entry('T 1604.3', 'span over the sag allowed: under snow, and under all of it; how much of a strength-level snow bends it', {
    snow: 180,
    all: 120,
    ofSnow: 0.7,
  }),
  sagFloor: entry(
    'T 1604.3',
    'span over the sag allowed of a floor and of a ceiling: under people, and with the part of own weight that creeps',
    {
      live: 360,
      all: 240,
      ceiling: 240,
      ceilingAll: 180,
      creep: 0.5,
    },
  ),
  footing: entry<Partial<Record<KnownSoil, number>>>('T 1806.2', 'under a footing, psf', {
    gravel: 3000,
    sand: 2000,
    sandyLoam: 1500,
    firm: 1500,
  }),
  pileShare: entry('1810.3.3.1.9', 'part of the strength of the soil used by a helical pile', 0.5),
};
