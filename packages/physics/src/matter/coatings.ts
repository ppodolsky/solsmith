import { entry, type Entry } from './entry';

/**
 * What is put on wood, and in it, against water, sun and rot: how much of it goes, how it dries, where
 * it lasts. A litre on a square metre is a layer of a millimetre, so rates are mm of wet layer.
 */

/** How wet the place of a piece of wood is, by EN 335: 3.1 dries soon, 3.2 stays wet, 4 is the ground. */
export const USE_CLASSES = ['1', '2', '3.1', '3.2', '4'] as const;
export type UseClass = (typeof USE_CLASSES)[number];

export interface Coating {
  /** mm of wet layer a coat takes, on sawn and on planed wood. */
  readonly sawn: number;
  readonly planed: number;
  readonly coats: number;
  /** Hours to the next coat, and until rain and hands do no harm. */
  readonly between: number;
  readonly ready: number;
  /** °C at least, and kg of water to a kg of dry wood at most. */
  readonly cold: number;
  readonly wet: number;
  /** kg/m³. */
  readonly density: number;
  /** The wettest place it is made for, and the driest. */
  readonly upTo: UseClass;
  readonly from: UseClass;
}
const coating = (clause: string, what: string, value: Coating): Entry<Coating> => entry(clause, what, value);

export const COATINGS = {
  antiseptic: coating(
    'Neomid 440 and 445 data sheets; wood moisture and first dry hours: own estimate',
    'water-borne preservative for brushing or dipping, that stays in the wood: 250–350 g/m² sawn, 150–250 planed in all',
    { sawn: 0.15, planed: 0.1, coats: 2, between: 2, ready: 24, cold: 5, wet: 0.25, density: 1000, from: '1', upTo: '3.1' },
  ),
  fire: coating(
    'Kedr Ognebio data sheet; density: own estimate',
    'against fire (group II of GOST R 53292) and rot together, 450 g/m² in all, under a roof only',
    { sawn: 0.2, planed: 0.2, coats: 2, between: 2, ready: 24, cold: 5, wet: 0.3, density: 1150, from: '1', upTo: '2' },
  ),
  ends: coating(
    'CopperCoat label: 100–300 ft² to a gallon; the rest: own estimate',
    'preservative for cut ends, flooded on: end grain drinks several times more than the sides',
    { sawn: 0.2, planed: 0.2, coats: 2, between: 2, ready: 24, cold: 5, wet: 0.2, density: 1000, from: '2', upTo: '4' },
  ),
  stain: coating('Tikkurila Valtti Plus Color data sheet, 2022', 'stain that lets the grain be seen: 4–8 m²/l sawn, 8–12 planed', {
    sawn: 0.167,
    planed: 0.1,
    coats: 2,
    between: 24,
    ready: 24,
    cold: 5,
    wet: 0.2,
    density: 1000,
    from: '2',
    upTo: '3.2',
  }),
  primer: coating('own estimate, after primers of the same maker', 'oil primer under house paint', {
    sawn: 0.15,
    planed: 0.1,
    coats: 1,
    between: 24,
    ready: 24,
    cold: 5,
    wet: 0.15,
    density: 900,
    from: '1',
    upTo: '3.2',
  }),
  paint: coating(
    'Tikkurila Ultra Classic data sheet, 2021; wood moisture: Adler ARL 504',
    'opaque house paint: 4–6 m²/l sawn, 7–9 planed, over a primer',
    { sawn: 0.2, planed: 0.125, coats: 2, between: 4, ready: 24, cold: 5, wet: 0.15, density: 1300, from: '2', upTo: '3.2' },
  ),
  oil: coating('own estimate', 'pigmented oil for wood outside', {
    sawn: 0.12,
    planed: 0.07,
    coats: 2,
    between: 24,
    ready: 48,
    cold: 5,
    wet: 0.18,
    density: 920,
    from: '2',
    upTo: '3.2',
  }),
  tar: coating('Auson Black-Brown Pine Tar data sheet, 2020; wood moisture: own estimate', 'pine tar: 5–8 m²/l, dries for days or weeks', {
    sawn: 0.2,
    planed: 0.125,
    coats: 2,
    between: 36,
    ready: 168,
    cold: 10,
    wet: 0.18,
    density: 1030,
    from: '2',
    upTo: '3.2',
  }),
  varnish: coating(
    'Tikkurila Paneeli-Ässä 20 data sheet, 2020; on sawn wood and moisture: own estimate',
    'clear water-borne lacquer for walls and ceilings: 8–12 m²/l planed',
    { sawn: 0.15, planed: 0.1, coats: 2, between: 3, ready: 24, cold: 10, wet: 0.15, density: 1000, from: '1', upTo: '1' },
  ),
  white: coating(
    'as the clear one: it is tinted; the same data sheet',
    'the same tinted white, so that the grain shows a little',
    { sawn: 0.15, planed: 0.1, coats: 2, between: 3, ready: 24, cold: 10, wet: 0.15, density: 1000, from: '1', upTo: '1' }, // prettier-ignore
  ),
  floorOil: coating('Osmo Polyx-Oil Original, product information, 2020; °C: own estimate', 'hard wax oil for floors: 24 m²/l', {
    sawn: 0.06,
    planed: 0.042,
    coats: 2,
    between: 10,
    ready: 24,
    cold: 10,
    wet: 0.18,
    density: 915,
    from: '1',
    upTo: '1',
  }),
  floorLacquer: coating('own estimate', 'water-borne lacquer for floors', {
    sawn: 0.12,
    planed: 0.1,
    coats: 3,
    between: 4,
    ready: 24,
    cold: 10,
    wet: 0.12,
    density: 1040,
    from: '1',
    upTo: '1',
  }),
} as const satisfies Readonly<Record<string, Entry<Coating>>>;
export type CoatingId = keyof typeof COATINGS;

/** Years a coat outside lasts: upright in the sun and rain, upright in shade or under eaves, and lying in the open. */
export interface Renewal {
  readonly sun: number;
  readonly shade: number;
  readonly flat: number;
}
/** Years until the coat has to be renewed. */
export const RENEWAL = {
  stain: entry('Adler ARL 504, T 1.1', 'years: stain of middle thickness, middling to dark, by side', { sun: 3, shade: 7, flat: 2 }),
  paint: entry('Adler ARL 504, T 1.1', 'years: opaque paint, light, by side', { sun: 10, shade: 15, flat: 5 }),
  oil: entry('Adler ARL 504, T 1.1, as thin stains', 'years: oil, by side', { sun: 2, shade: 3, flat: 1 }),
  tar: entry('own estimate', 'years: pine tar, by side', { sun: 3, shade: 6, flat: 2 }),
} as const satisfies Readonly<Partial<Record<CoatingId, Entry<Renewal>>>>;

/** Wood that needs nothing put on it: how wet a place it stands. */
export const DURABLE = {
  durable: entry('EN 350, from memory', 'heartwood of durability class 1 to 3: larch, oak, red cedar; its sapwood rots like any', {
    from: '1' as UseClass,
    upTo: '3.2' as UseClass,
  }),
  modified: entry('makers, from memory', 'thermally modified pine and spruce: not for the ground, nor to carry loads', {
    from: '1' as UseClass,
    upTo: '3.2' as UseClass,
  }),
  pressure: entry('AWPA U1; EN 335', 'pine treated under pressure for the class it is sold for', {
    from: '1' as UseClass,
    upTo: '4' as UseClass,
  }),
} as const;

/** What plain pine or spruce does without any of it in the ground. */
export const UNTREATED = entry(
  'FD P 20-651, as told by ATIBT: band N; that pine and spruce fall into it in the ground is an own reading',
  'years at most, in contact with the ground',
  10,
);
