import { entry } from './entry';

/** How roofs of metal tile and profiled sheets are put on: a manual for the Monterrey profile. Clauses are its steps. */
export const METAL_TILE = {
  diagonals: entry('1', 'mm that the two diagonals of a slope may differ by', 10),
  membrane: entry('3', 'mm: sag of the membrane between rafters, and the lap of one strip over another', { sag: 20, lap: 150 }),
  screws: entry('14', 'roofing screws for each m² of the roof, at least and at most', { least: 6, most: 8 }),
} as const;
