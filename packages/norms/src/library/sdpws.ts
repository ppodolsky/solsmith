import { entry } from './entry';

/** AWC special design provisions for wind and seismic, edition 2015. */
export const SDPWS = {
  sheathed: entry(
    'T 4.3A',
    'a wall sheathed with boards of so many mm or more, nailed with 8d: Ø and length of the nail, mm; the share of spruce, note 3; and what half of the strength in the table is times for wind, 4.3.3',
    { least: 9, nail: [3.3, 64], spruce: 0.92, factor: 1.6 },
  ),
  /**
   * The column for wind goes with the American wind only. Other codes get that for earthquakes, which
   * comes out as EN 1995-1-1, 9.2.4.2 does for the same nails.
   */
  nailed: entry(
    'T 4.3A',
    'mm between nails at the edges of sheets, and half of what a wall holds along itself, lb per ft: 11 mm boards by the column for earthquakes, by that for wind, and 9.5 mm ones by that for wind',
    [
      [50, 585, 820, 742],
      [75, 450, 630, 575],
      [100, 350, 490, 447],
      [150, 240, 335, 307],
    ] as const,
  ),
  thick: entry('T 4.3A', 'mm of a board that counts as 7/16 in', 11),
  joined: entry('4.3.7.1, 5', 'nails this close or closer: sheets meet on two studs, or one twice as wide', 50),
  shape: entry('T 4.3.4', 'height over length of a piece of wall: from the first on it holds less, past the second nothing', {
    narrow: 2,
    narrowest: 3.5,
  }),
};
