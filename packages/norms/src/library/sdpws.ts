import { entry } from './entry';

/** AWC special design provisions for wind and seismic. */
export const SDPWS = {
  sheathed: entry(
    'T 4.3A',
    'a wall sheathed with boards of so many mm or more, nails every 150 mm, along itself: lb per ft for wind without its factor, the share of spruce, and that factor',
    { force: 240, spruce: 0.92, factor: 1.6, least: 9 },
  ),
  shape: entry('T 4.3.4', 'height over length of a piece of wall: from the first on it holds less, past the second nothing', {
    narrow: 2,
    narrowest: 3.5,
  }),
};
