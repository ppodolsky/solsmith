import type { Material } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { LUMBER, LUMBER_DEFAULTS, NA_ROOFING } from './lumber';
import { US_PILES } from './piles';
import { NA_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * Canada: the same lumber as the USA, metric sheets. OSB: Canadian Wood Council, "OSB Sizes",
 * table 1 (CSA O325). Plywood: CWC, "Plywood Sizes", tables 2 and 3 (unsanded). CWC also notes
 * lengths up to 6.1 m (20 ft) as common in the west and 4.9 m (16 ft) in the east; 16 ft is used.
 */
const sheet = (id: string, en: string, ru: string, t: number, source: string): Material => ({
  id,
  kind: 'sheet',
  label: { en, ru },
  length: 2440,
  width: 1220,
  thickness: t,
  basis: 'standard',
  source,
});
const osb = (t: number) => sheet(`ca-osb-${t}`, 'OSB', 'ОСП (OSB)', t, 'CWC, OSB Sizes, table 1 (CSA O325)');
const ply = (t: number): Material => ({ ...sheet(`ca-ply-${t}`, 'Plywood', 'Фанера', t, 'CWC, Plywood Sizes, table 2'), stuff: 'plywood' });

export const ca: StandardSizes = {
  id: 'ca',
  name: { en: 'Canada', ru: 'Канада' },
  grade: { en: 'SPF No. 2', ru: 'SPF No. 2' },
  units: 'mm',
  currency: 'C$',
  priceUnit: 'pcs',
  materials: [
    ...LUMBER,
    osb(9.5),
    osb(11),
    osb(12),
    osb(15),
    osb(18),
    osb(22),
    ply(9.5),
    ply(12.5),
    ply(15.5),
    ply(18.5),
    ...NA_ROOFING,
    ...NA_STEEL,
    ...US_PILES,
    ...SHELL_MATERIALS.ca,
    ...DECK_BOARDS.ca,
    ...PADS.ca,
  ],
  shell: SHELL_DEFAULTS.ca,
  defaults: {
    ...LUMBER_DEFAULTS,
    covering: 'na-metal-36',
    sheathing: 'ca-osb-11',
    membrane: 'na-underlayment',
    insulation: 'na-batt-r19',
  },
};
