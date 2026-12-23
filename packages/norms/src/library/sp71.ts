import { entry } from './entry';

/** SP 71.13330.2017: insulation and finishes. */
export const SP71 = {
  vapour: entry('5.2.4, 5.2.5', 'mm a vapour barrier laps at its sides, at its ends, and that end joints are apart', {
    side: 100,
    end: 150,
    apart: 300,
  }),
};
