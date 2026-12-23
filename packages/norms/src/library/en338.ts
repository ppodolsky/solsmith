import { entry } from './entry';

type Grade = 'C16' | 'C18' | 'C24' | 'C30';
/** EN 338:2016. */
export const EN338 = {
  grades: entry<Record<Grade, { bending: number; along: number; shear: number; e: number; e05: number; across: number }>>(
    'T 1',
    'MPa: bending, compression along the grain, shear, mean and 5 % modulus, compression across the grain',
    {
      C24: { bending: 24, along: 21, shear: 4, e: 11_000, e05: 7400, across: 2.5 },
      C16: { bending: 16, along: 17, shear: 3.2, e: 8000, e05: 5400, across: 2.2 },
      C18: { bending: 18, along: 18, shear: 3.4, e: 9000, e05: 6000, across: 2.2 },
      C30: { bending: 30, along: 24, shear: 4, e: 12_000, e05: 8000, across: 2.7 },
    },
  ),
};
