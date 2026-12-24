import { FOOT, inches } from '@buildkit/geometry/units';
import type { Material } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { LUMBER, LUMBER_DEFAULTS, NA_ROOFING } from './lumber';
import { US_PILES } from './piles';
import { NA_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * USA. Sheathing: the common Performance Categories named by APA (OSB Performance Rated Panels);
 * 4×8 ft. Thickness is the category as a fraction of an inch.
 */
const osb = (id: string, name: string, inch: number): Material => ({
  id,
  kind: 'sheet',
  label: { en: `OSB ${name}, 4×8 ft`, ru: `ОСП ${name}, 4×8 футов` },
  sized: true,
  length: 8 * FOOT,
  width: 4 * FOOT,
  thickness: inches(inch),
  basis: 'standard',
  source: 'APA, Performance Category',
});

export const us: StandardSizes = {
  id: 'us',
  name: { en: 'USA', ru: 'США' },
  grade: { en: 'No. 2', ru: 'No. 2' },
  units: 'ftin',
  currency: '$',
  priceUnit: 'pcs',
  materials: [
    ...LUMBER,
    osb('na-osb-716', '7/16"', 7 / 16),
    osb('us-osb-1532', '15/32"', 15 / 32),
    osb('na-osb-1932', '19/32"', 19 / 32),
    osb('na-osb-2332', '23/32"', 23 / 32),
    ...NA_ROOFING,
    ...NA_STEEL,
    ...US_PILES,
    ...SHELL_MATERIALS.us,
    ...DECK_BOARDS.us,
    ...PADS.us,
  ],
  shell: SHELL_DEFAULTS.us,
  defaults: {
    ...LUMBER_DEFAULTS,
    covering: 'na-metal-36',
    sheathing: 'na-osb-716',
    membrane: 'na-underlayment',
    insulation: 'na-batt-r19',
  },
};
