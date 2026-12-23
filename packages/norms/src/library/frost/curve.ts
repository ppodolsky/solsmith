import { entry } from '../entry';

/** From the cold of a winter to the depth of frost, where no rule gives it. */
export const FROST_CURVE = {
  depth: entry(
    'CBD-26, F 1',
    'design curve of the US Corps of Engineers, read off the figure: m at an index of so many °F-days, and the power it grows with',
    { metres: 0.508, at: 200, power: 0.486 },
  ),
  coldest: entry('Horne 1987', 'index of the coldest winter in ten from that of a usual one, °C-days', { base: 100, times: 1.29 }),
  never: entry('own estimate', 'index past which the ground may never thaw, °F-days', 5000),
};
