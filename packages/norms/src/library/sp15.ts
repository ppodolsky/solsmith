import { entry, type Line } from './entry';

/**
 * SP 15.13330.2020 with amendment 1: masonry, on mortar M50. It says of blocks on glue that tests
 * tell; mortar is taken for them too, which is on the safe side.
 */
export const SP15 = {
  strength: entry('T 6.1, T 6.2, T 6.3, T 6.6, T 6.9', 'MPa pressed: aerated concrete B2 and B2.5, brick M100, large blocks M75, hollow stones M50, rubble M100', {
    aac400: 0.8,
    aac500: 1,
    brick: 1.5,
    brickHollow: 1.5,
    ceramic: 1.4,
    claydite: 1.1 * 0.8,
    stone: 0.6 * 0.8,
  }), // prettier-ignore
  slide: entry('T 6.11', 'MPa along the joints', 0.16),
  /** Of the slowest of the kinds above, α = 750. */
  slender: entry<Line>('T 7.1', 'what is left of the strength when a wall is so many times higher than thick', [
    [4, 1],
    [6, 0.95],
    [8, 0.9],
    [10, 0.84],
    [12, 0.79],
    [14, 0.73],
    [16, 0.68],
    [18, 0.63],
    [22, 0.53],
    [26, 0.45],
  ]),
};
