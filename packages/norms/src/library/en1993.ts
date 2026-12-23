import { entry } from './entry';

/** EN 1993-1-1 with the recommended values. */
export const EN1993 = {
  yield: entry('T 3.1', 'S235, MPa', 235),
  share: entry('6.1', '1 / γM', 1),
  shear: entry('6.2.6', '1 / √3', 0.58),
  column: entry('T 6.1, T 6.2', 'curve c: α, and the slenderness from which it buckles', { alpha: 0.49, from: 0.2 }),
  containerWall: entry(
    '6.3.1',
    'side wall of a container as a column, kN per m: 1.6 mm sheet, folds 36 mm deep, 2.4 m high, curve c: 1.6 × 50 MPa',
    {
      sheet: 1.6,
      stress: 50,
    },
  ),
};
