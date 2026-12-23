import { entry } from './entry';

/** ISO 1496-1:1990: what every container has been tested with. */
export const ISO1496 = {
  cornerPost: entry('6.2', 'stacking test: kN on a corner post; what is kept in hand', { test: 848, spare: 1.8 }),
  racking: entry('6.10, 6.11', 'kN on an end or a side frame from the side; what is kept in hand', { test: 150, spare: 1.5 }),
  rating: entry('ISO 668', 'most it weighs with what is in it, t', 30.48),
};
