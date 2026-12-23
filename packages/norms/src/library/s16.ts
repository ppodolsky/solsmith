import { entry } from './entry';

/** CSA S16. */
export const S16 = {
  yield: entry('5.1.3', 'the weakest plain steel sold, MPa', 248),
  share: entry('13.1', 'φ', 0.9),
  shear: entry('13.4', 'of the yield stress', 0.58),
  column: entry('13.3', '(1 + λ^2n)^(−1/n), n', 1.34),
};
