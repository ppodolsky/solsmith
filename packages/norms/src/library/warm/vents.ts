import { entry } from '../entry';

/** Openings that keep closed spaces dry: under floors, in attics, over the insulation of roofs and behind cladding. */

/** SP 54.13330.2022, blocks of flats; the code for houses, SP 55, has no numbers of its own. */
export const SP54 = {
  under: entry('7.8', 'openings of a space under the floor, over its area, all round it; and one of them at least, m²', {
    share: 1 / 400,
    each: 0.05,
  }),
} as const;

/** SP 17.13330.2017, roofs. */
export const SP17 = {
  attic: entry('4.4', 'openings of a cold attic over its area in plan', 1 / 300),
  gap: entry('4.5', 'mm of air over the insulation; cm² for a metre of eaves where it comes in, and of the ridge where it leaves', {
    high: 50,
    eaves: 200,
    ridge: 100,
  }),
} as const;

/** IRC 2021, chapters 4 and 8. */
export const IRC_VENTS = {
  under: entry('R408.2', 'openings over the area of the floor; mm from every corner to one of them, at most', {
    share: 1 / 150,
    corner: 915,
  }),
  attic: entry(
    'R806.2',
    'openings over the area; the same when 40 to 50 % are high up, but for the cold zones without a retarder; mm under the ridge',
    {
      share: 1 / 150,
      balanced: 1 / 300,
      cold: ['6', '7', '8'],
      high: 0.4,
      ridge: 914,
    },
  ),
  gap: entry('R806.3', 'mm of air over the insulation', 25),
} as const;

/** NBC of Canada 2020, part 9. */
export const NBC_VENTS = {
  under: entry('9.18.3.1', 'openings over the area of the floor, on opposite sides', 0.1 / 50),
  attic: entry(
    '9.19.1.2',
    'openings over the area of the ceiling, also of roofs flatter than 1 in 6 and of those between joists; at the top and the bottom at least',
    {
      share: 1 / 300,
      flat: 1 / 150,
      slope: 1 / 6,
      end: 0.25,
    },
  ),
  gap: entry('9.19.1.3', 'mm of air over the insulation', 63),
} as const;

/** Germany: what DIN 68800-2 asks of a crawl space, as TU Munich has it. */
export const CRAWL_DE = {
  under: entry('p. 2', 'cm² of openings for every m² of the floor, covers counted; how many at least', { least: 10, usual: 20, count: 2 }),
} as const;
/** Germany: vented roofs, as roofers are taught. */
export const ROOF_DE = {
  gap: entry('LF 8', 'mm of air; cm² for a metre of eaves and of ridge; openings at both over the area of the slope', {
    high: 20,
    eaves: 200,
    ridge: 50,
    low: 0.002,
    top: 0.0005,
  }),
} as const;
/** DIN 18516-1 as the guideline of the IFD has it: vented cladding. */
export const FACADE_DE = {
  gap: entry('IFD 2018', 'mm of air behind cladding; cm² for a metre of wall where it comes in and where it leaves', {
    deep: 20,
    ends: 50,
  }),
} as const;
/** SP 522.1325800.2023, as a maker of facades quotes it. */
export const SP522 = {
  gap: entry('Grand Line, 2026', 'mm of air behind cladding: usual, and at least', { usual: 60, least: 40 }),
} as const;
