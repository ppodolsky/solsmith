import { entry } from './entry';

/**
 * What wood stands where, and what the codes want of it there. A class is that of EN 335 in all of
 * them (see `USE_CLASSES` of `@buildkit/physics`): 1 dry, 2 under a roof, 3.1 rain that runs off and
 * dries, 3.2 rain that stays, 4 the ground.
 */

/** EN 335, as told by the Wood Protection Association and COFORD. */
export const EN335 = {
  means: entry('T 1', 'use classes, in words', {
    '1': 'inside, dry',
    '2': 'inside or under a roof, may get wet now and then',
    '3.1': 'outside, off the ground, does not stay wet for long',
    '3.2': 'outside, off the ground, stays wet for long',
    '4': 'in contact with the ground, or very near it',
  }),
} as const;

/** Wood Protection Association, guidance notes TW 8, TW 9 and TW 10, after BS 8417 and EN 351-1. */
export const WPA = {
  into: entry('TW 8, TW 9, TW 10: tables', 'class of penetration by EN 351-1 for pine that lets preservative in', {
    '1': '',
    '2': 'NP1',
    '3.1': 'NP5',
    '3.2': 'NP5',
    '4': 'NP5',
  }),
  lasts: entry('TW 8, TW 9', 'years treated wood is sold to last outside: as usual, and when it is asked for', { usual: 15, asked: 30 }),
} as const;

/** AWPA U1-25, as excerpted by the association, and its page for homeowners. */
export const AWPA = {
  names: entry('section 2', 'its use categories for the classes of EN 335', {
    '1': 'UC1',
    '2': 'UC2',
    '3.1': 'UC3A',
    '3.2': 'UC3B',
    '4': 'UC4A',
  }),
  near: entry('section 2, UC4A, note 1 (c)', 'mm above the ground, under which wood outside counts as in it', 152),
} as const;

/** IRC, protection against decay, as told by JLC and check lists of building departments; R317.3 as printed by ICC. */
export const IRC_WOOD = {
  joist: entry('R317.1 (1)', 'mm from the bare ground of a crawl space to joists that need no treatment', 457),
  girder: entry('R317.1 (1)', 'the same to girders', 305),
  sill: entry('R317.1 (2)', 'mm from the ground to plates and sills on concrete or masonry outside', 203),
  siding: entry('R317.1 (5)', 'mm from the ground to siding, sheathing and framing of outer walls', 152),
  slab: entry('R317.1 (3)', 'plates and sleepers on a slab on the ground are treated, unless a film keeps them apart', true),
  metal: entry('R317.3.1', 'fasteners in treated wood', 'hot-dip galvanized steel, stainless steel, silicon bronze or copper'),
} as const;

/** NBC of Canada, 9.3.2.9 by the archived intents of the 2005 code, 9.23.2.3 by the code of Ontario. */
export const NBC_WOOD = {
  near: entry('9.3.2.9 (3)', 'mm above the ground, under which structural wood is pressure-treated', 150),
  sill: entry('9.23.2.3', 'mm above the ground, under which wood on concrete is treated or kept apart by a film', 150),
  names: entry('CSA O80.1, from memory', 'use categories of Canada for the classes of EN 335', {
    '1': 'UC1',
    '2': 'UC2',
    '3.1': 'UC3.1',
    '3.2': 'UC3.2',
    '4': 'UC4.1',
  }),
} as const;

/** SP 28.13330.2017 with its amendments: protection of structures against corrosion. */
export const SP28 = {
  names: entry('T Р.1', 'its classes for a dry room, under a roof, in the open and in the ground', {
    '1': '1.2',
    '2': '3.1',
    '3.1': '3.3',
    '3.2': '3.3',
    '4': '4.1',
  }),
  brushed: entry('T С.1', 'preservative that water hardly washes out, put on the surface, kg/m² in all', { least: 0.4, most: 0.5 }),
  asks: entry('T Т.1', 'the sides of bearing timbers are treated in every class but that of a dry room', true),
} as const;

/** SP 2.13130.2020 with changes: fire resistance of buildings. */
export const SP2 = {
  free: entry('6.5.6 (а)', 'storeys of a house for one family of which nothing is asked', 2),
} as const;
