import { entry } from './entry';

export type Substance = 'wood' | 'steel' | 'concrete' | 'plastic';

/** What things are made of, whatever their size. */
export const SUBSTANCES = {
  /** Concrete with its bars. Timber is not here: it is bought by volume, and how heavy it is depends on how wet it is. */
  density: entry('makers’ tables', 'kg/m³', { steel: 7850, concrete: 2500, plastic: 950 }),
  steel: entry('EN 1993-1-1, 3.2.6; SP 16, T Б.1', 'modulus of elasticity, MPa: the lowest any code has', { e: 206_000 }),
};
export const DENSITY = SUBSTANCES.density.value;

/**
 * What parts of a building are usually reckoned to weigh, on the heavy side: timber as in service,
 * not freshly sawn; profiled steel sheet 0.5 mm thick.
 */
export const LOADING = {
  byVolume: entry('usual practice', 'kg/m³: timber; OSB and plywood; mineral wool', { timber: 500, boards: 650, wool: 40 }),
  byArea: entry('usual practice', 'kg/m²: steel roofing; shingles; a membrane', { roofSheet: 5.5, shingles: 12, membrane: 0.2 }),
};
