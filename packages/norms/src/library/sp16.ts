import { entry } from './entry';

/** SP 16.13330.2017. */
export const SP16 = {
  yield: entry('T В.3', 'С235, MPa', 230),
  share: entry('T 1', 'γc kept for all of it', 0.9),
  shear: entry('T 2', 'Rs of Ry', 0.58),
  column: entry('7.1.3, T 7', 'curve c: α, β, and past which slenderness it is Euler’s, 7.6 / λ²', {
    alpha: 0.04,
    beta: 0.14,
    stocky: 0.4,
    slender: 5.8,
    euler: 7.6,
  }),
};
