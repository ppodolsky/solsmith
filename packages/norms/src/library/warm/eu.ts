import { entry } from '../entry';

/** Most heat through each part of a house, W/(m²·K). `timber`: a wall of solid timber, where the rule has one. */
export interface MostHeat {
  readonly wall: number;
  readonly timber?: number;
  readonly roof: number;
  readonly floor: number;
  readonly slab: number;
  readonly window: number;
  readonly door: number;
}
export const GEG = {
  most: entry('Anlage 1', 'the house others are compared with', { wall: 0.28, roof: 0.2, floor: 0.35, slab: 0.35, window: 1.3, door: 1.8 }),
  letters: entry('Anlage 10', 'kWh of energy brought to a house in a year for each m² of its useful area, at most', [
    ['A+', 30],
    ['A', 50],
    ['B', 75],
    ['C', 100],
    ['D', 130],
    ['E', 160],
    ['F', 200],
    ['G', 250],
    ['H', Infinity],
  ]),
  useful: entry('§ 82', 'useful area of a small house for each m² that people live on', 1.2),
  carbon: entry('Anlage 9', 'g of CO₂ and the like for a kWh by its lower heating value', { gas: 240, pellets: 20, district: 180 }),
} as const;
export const FI1010 = {
  most: entry('reference values', 'the house others are compared with', {
    wall: 0.17,
    timber: 0.4,
    roof: 0.09,
    floor: 0.17,
    slab: 0.16,
    window: 1,
    door: 1,
  }),
  recovery: entry('reference values', 'share of heat given back in the house others are compared with', 0.55),
} as const;
export const BFS = {
  most: entry('bilaga 2, T 6', 'what is aimed at when a house is altered', {
    wall: 0.18,
    roof: 0.13,
    floor: 0.15,
    slab: 0.15,
    window: 1.1,
    door: 1.1,
  }),
} as const;
export const WT = {
  most: entry('zał. 2, 1.1–1.2', 'rooms of 16 °C or more', { wall: 0.2, roof: 0.15, floor: 0.25, slab: 0.3, window: 0.9, door: 1.3 }),
} as const;
export const LBN002 = {
  most: entry('T 3', 'dwellings', { wall: 0.23, timber: 0.65, roof: 0.2, floor: 0.3, slab: 0.2, window: 1.1, door: 1.8 }),
} as const;

/** EN 16798-1 and what REHVA makes of it: air, category II. */
export const EN16798 = {
  air: entry('category II', 'l/s for every m² of a home, and for everybody in it', { metre: 0.42, person: 7 }),
  extract: entry('REHVA GB 25', 'l/s out of a kitchen, a bath and a toilet', { kitchen: 8, bath: 15, toilet: 10 }),
  warm: entry('category II', '°C of the rooms in winter', 20),
} as const;
export const DIN1946 = {
  air: entry('(8)', 'm³/h for a home by its floor: numbers before its square, itself and one; and its least m²', {
    of: [-0.002, 1.15, 11],
    least: 20,
  }),
} as const;
export const FI1009 = {
  air: entry('9 §', 'l/s for every m², for everybody, and at least', { metre: 0.35, person: 6, least: 18 }),
} as const;

export const EN17037 = {
  sun: entry('T A.6', 'hours of sun on one day from 1 February to 21 March: least, medium, high; and that day of the year', {
    hours: [1.5, 3, 4],
    day: 80,
  }),
  low: entry('T D.1', '° the sun has to stand high to count, in these latitudes: worked out by its annex D', [
    [47, 14],
    [50, 13],
    [52, 11],
    [56, 10],
    [57, 9],
    [60, 8],
  ]),
} as const;

/** What keeps recuperators going: Passive House Institute, ASHRAE. */
export const RECUPERATOR = {
  good: entry('PHI 2.2', 'share of heat a good one gives back', 0.75),
  power: entry('PHI 2.4', 'electricity for a m³ of air in and out, Wh', 0.45),
  frost: entry('ASHRAE HVAC S 26', '°C outside under which ice begins: plates that pass heat alone, and those that pass moisture as well', {
    heat: -5,
    moisture: -20,
  }),
  /** Share of heat and of moisture given back by new ones of their kind. */
  kinds: entry('ASHRAE HVAC S 26, T 3; DIN V 18599-6 for counterflow', 'usual share of heat, and of moisture, given back', {
    cross: { back: 0.6, moisture: 0 },
    counter: { back: 0.85, moisture: 0 },
    membrane: { back: 0.7, moisture: 0.45 },
    wheel: { back: 0.75, moisture: 0.65 },
  }),
  mild: entry('PHI 2.5', '°C of the air it gives to the rooms at least', 16.5),
} as const;

/** ISO 13788: damp in and on layers. */
export const ISO13788 = {
  excess: entry('annex A, class 3', 'Pa more vapour in the rooms than outside when it freezes, falling to none at 20 °C', {
    at: 810,
    none: 20,
  }),
  margin: entry('4.2', 'so much more of it, to be safe', 1.1),
  mould: entry('5.2', 'relative humidity at a surface at which mould begins', 0.8),
  /** The skin of a corner behind furniture. */
  corner: entry('T 2', 'resistance of the air at a surface for this, m²·K/W', 0.25),
} as const;
export const ISO6946 = {
  skin: entry('T 1', 'resistance of the air at a surface: inside, to heat going up, sideways and down; and outside, m²·K/W', {
    up: 0.1,
    side: 0.13,
    down: 0.17,
    outside: 0.04,
  }),
  vented: entry('6.9', 'mm² of openings to a metre: what is outside a vented gap does not count, and its face is as still as inside', 1500),
} as const;
