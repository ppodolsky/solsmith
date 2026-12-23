import { entry } from './entry';

/** AWC special design provisions for wind and seismic. */
export const SDPWS = {
  sheathed: entry(
    'T 4.3A',
    'a wall sheathed with 9 mm boards or thicker, nails every 150 mm, along itself: lb per ft for wind without its factor, and the share of spruce',
    { force: 240, spruce: 0.92 },
  ),
};
