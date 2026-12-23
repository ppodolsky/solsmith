import { entry } from './entry';

/** AISC 360-22. */
export const AISC360 = {
  yield: entry('A3.1', 'A36, MPa', 248),
  share: entry('E1, F1', 'φ', 0.9),
  shear: entry('G2', 'of the yield stress', 0.58),
  column: entry('E3', '0.658^λ² up to λ 1.5, then 0.877 / λ²', { base: 0.658, to: 1.5, slender: 0.877 }),
};
