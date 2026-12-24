import { entry } from './entry';

/**
 * What makers of joist hangers, angles and ties declare for them. Only sizes whose page was read are
 * here. European ones are characteristic values, kN; American ones allowable loads, lb. `joints/connectors`
 * turns both into what the code of a site compares with.
 */

/** A hanger: its inner width and its height, mm, nails in the beam and in the joist, and what it holds downwards. */
export interface HangerEntry {
  readonly wide: number;
  readonly tall: number;
  readonly nails: readonly [inBeam: number, inJoist: number];
}
type HangerEu = HangerEntry & { readonly holds: number };
type HangerUs = HangerEntry & { readonly firm: number; readonly light: number };

/** Rothoblaas BSA, pages 128 and 129: metal hangers with flanges outside, 2 mm, all their holes filled up to where the page says "partial". */
export const BSA = {
  hangers: entry<Readonly<Record<string, HangerEu>>>(
    'p. 128, 129',
    'BSA: inner width and height, mm, nails in the beam and in the joist, Rv,k in kN with LBA nails 4 × 40, from 100 mm wide 4 × 60',
    {
      '40x110': { wide: 40, tall: 110, nails: [8, 4], holds: 8.7 },
      '46x117': { wide: 46, tall: 117, nails: [8, 4], holds: 9 },
      '46x137': { wide: 46, tall: 137, nails: [10, 6], holds: 11.8 },
      '46x207': { wide: 46, tall: 207, nails: [14, 8], holds: 16.9 },
      '51x105': { wide: 51, tall: 105, nails: [8, 4], holds: 8.1 },
      '51x135': { wide: 51, tall: 135, nails: [10, 6], holds: 11.5 },
      '60x100': { wide: 60, tall: 100, nails: [8, 4], holds: 7.6 },
      '70x125': { wide: 70, tall: 125, nails: [10, 6], holds: 10.5 },
      '70x155': { wide: 70, tall: 155, nails: [12, 6], holds: 15 },
      '80x120': { wide: 80, tall: 120, nails: [10, 6], holds: 9.9 },
      '80x150': { wide: 80, tall: 150, nails: [12, 6], holds: 14.8 },
      '80x180': { wide: 80, tall: 180, nails: [14, 8], holds: 18.8 },
      '90x145': { wide: 90, tall: 145, nails: [12, 6], holds: 14.2 },
      '100x140': { wide: 100, tall: 140, nails: [12, 6], holds: 18.9 },
      '100x170': { wide: 100, tall: 170, nails: [14, 8], holds: 23.6 },
      '120x120': { wide: 120, tall: 120, nails: [10, 6], holds: 15.3 },
      '120x160': { wide: 120, tall: 160, nails: [14, 8], holds: 23.6 },
      '140x140': { wide: 140, tall: 140, nails: [12, 6], holds: 18.9 },
      '140x180': { wide: 140, tall: 180, nails: [16, 8], holds: 23.6 },
      // of the large size, of 2.5 mm steel
      '160x160': { wide: 160, tall: 160, nails: [16, 10], holds: 21.2 },
    },
  ),
  steel: entry('p. 128', 'mm: how thick it is', 2),
} as const;

/** Rothoblaas BSI: the same with the flanges folded in. */
export const BSI = {
  hangers: entry<Readonly<Record<string, HangerEu>>>('Structural values', 'BSI: as BSA, nails 4 × 40', {
    '60x160': { wide: 60, tall: 160, nails: [12, 6], holds: 15 },
  }),
} as const;

/** Rothoblaas WBR: angle brackets with a rib, wood to wood. */
export const WBR = {
  angles: entry(
    'WBR 90 and WBR 100, R1',
    'by width, mm: legs, steel, holes in the upright and in the lying leg, and characteristic kN one holds upwards with LBS screws 5 × 60',
    {
      '65': { leg: 90, steel: 1.5, up: 8, flat: 10, holds: 5.4 },
      '90': { leg: 105, steel: 2, up: 10, flat: 14, holds: 11 },
    },
  ),
} as const;

/** Rothoblaas LBS: round-head screws for plates. */
export const LBS = {
  screws: entry('Structural values', 'characteristic kN of 5 mm screws: across them, and pulled out of the wood', {
    '40': { across: 1, out: 2.25 },
    '60': { across: 1.23, out: 3.5 },
  }),
} as const;

/** Simpson Strong-Tie C-C-2021, LUS: double-shear hangers, 18 gauge; wood of G 0.50 and more, and lighter. */
export const LUS = {
  single: entry<Readonly<Record<string, HangerUs>>>(
    'LUS, floor (100)',
    'for one 2-by joist, 0.148" × 3" nails: inner width and height, mm, nails in the beam and in the joist, allowable lb on DF/SP and on SPF/HF',
    {
      LUS24: { wide: 39.7, tall: 79, nails: [4, 2], firm: 670, light: 575 },
      LUS26: { wide: 39.7, tall: 121, nails: [4, 4], firm: 865, light: 745 },
      LUS28: { wide: 39.7, tall: 168, nails: [6, 4], firm: 1100, light: 945 },
      LUS210: { wide: 39.7, tall: 198, nails: [8, 4], firm: 1335, light: 1150 },
    },
  ),
  double: entry<Readonly<Record<string, HangerUs>>>('LUS, floor (100)', 'for two 2-by joists, 0.162" × 3 1/2" nails: the same', {
    'LUS26-2': { wide: 79.4, tall: 121, nails: [4, 4], firm: 1030, light: 885 },
    'LUS28-2': { wide: 79.4, tall: 178, nails: [6, 4], firm: 1315, light: 1130 },
    'LUS210-2': { wide: 79.4, tall: 229, nails: [8, 6], firm: 1830, light: 1575 },
  }),
} as const;

/** Simpson Strong-Tie C-C-2024, H and TSP: ties of rafters against the wind. */
export const H_TIES = {
  h25a: entry('H2.5A, uplift (160)', '0.131" × 2 1/2" nails in the rafter and in the plate, allowable lb on DF/SP and on SPF/HF', {
    nails: [5, 5],
    firm: 700,
    light: 615,
  }),
  /** Ties opposite each other split a thin rafter. */
  twice: entry('H and TSP, notes', 'mm: rafters thinner than this take two ties only across from each other at a slant', 63.5),
} as const;

/** Simpson Strong-Tie C-C-2024, AC: post caps, a pair, 18 gauge. */
export const POST_CAPS = {
  ac6: entry('AC6, uplift (160)', '0.162" × 3 1/2" nails in the beam and in the post, all the holes; allowable lb on DF/SP; width, mm', {
    nails: [14, 14],
    firm: 2815,
    wide: 139.7,
  }),
  light: entry('general notes', 'the part of it on SPF/HF', 0.86),
} as const;
