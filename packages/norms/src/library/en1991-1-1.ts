import type { FloorUse } from '../types';
import { entry } from './entry';

/** EN 1991-1-1 with the recommended values. */
export const EN1991_1_1 = {
  floors: entry<Record<FloorUse, number>>('T 6.2', 'people on floors, kPa: A, B, C3 and C5, balconies, A; a loft as a roof of T 6.10, H', {
    home: 2,
    office: 3,
    crowd: 5,
    balcony: 2.5,
    attic: 2,
    loft: 0.4,
  }),
  roof: entry('T 6.10', 'people on a roof, kPa', 0.4),
};
