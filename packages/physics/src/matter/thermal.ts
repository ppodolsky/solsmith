import { entry, type Entry } from './entry';

/**
 * How things hold heat and vapour. What a layer does depends on where it is counted: Russian codes
 * reckon with walls as damp as they get in use, European ones with a mean over the year.
 */
export interface Thermal {
  /** kg/m³, and J/(kg·K). */
  readonly density: number;
  readonly heat: number;
  /** W/(m·K): the design value of EN ISO 10456, or what makers declare. */
  readonly lambda: number;
  /** How many times harder than air it is for vapour. */
  readonly mu: number;
  /** By SP 50.13330: W/(m·K) in dry and in damp use (А and Б), and what it lets through, mg/(m·h·Pa). */
  readonly sp50?: readonly [dry: number, damp: number, through: number];
}
/** A thin sheet, whose thickness says nothing about it. */
export interface Film {
  /** m of still air that would hold vapour back as much. */
  readonly sd: number;
  /** kg/m². */
  readonly mass: number;
  /** Water runs off it, and does not come through. */
  readonly tight?: boolean;
}

const EN = '10456, T 3';
const RU = 'SP 50, T Т.1';
const solid = (
  clause: string,
  what: string,
  density: number,
  heat: number,
  lambda: number,
  mu: number,
  sp50?: Thermal['sp50'],
): Entry<Thermal> => entry(clause, what, { density, heat, lambda, mu, ...(sp50 && { sp50 }) });
const film = (clause: string, what: string, sd: number, mass: number, tight = false): Entry<Film> =>
  entry(clause, what, { sd, mass, ...(tight && { tight }) });

export const SOLIDS = {
  // wood
  softwood: solid(`${EN}; ${RU}`, 'pine and spruce across the grain', 500, 1600, 0.13, 50, [0.14, 0.18, 0.06]),
  osb: solid(EN, 'OSB', 650, 1700, 0.13, 50),
  plywood: solid(`${EN}; ${RU}`, 'plywood', 600, 1600, 0.17, 220, [0.15, 0.18, 0.02]),
  woodFibre: solid(`makers; ${RU}`, 'soft wood fibre board', 200, 2100, 0.047, 5, [0.07, 0.08, 0.24]),
  woodWool: solid('makers', 'flexible mats of wood fibre', 50, 2100, 0.04, 3),
  // boards of plaster
  gypsum: solid(`${EN}; ${RU}`, 'plasterboard', 800, 1000, 0.25, 10, [0.19, 0.21, 0.075]),
  cementBoard: solid(EN, 'cement-bonded particle board', 1200, 1500, 0.23, 50),
  // insulation: Russian values by SP 50, the others as makers declare them
  wool: solid(`makers; ${RU}`, 'stone wool between sticks', 35, 1030, 0.037, 1, [0.041, 0.046, 0.37]),
  woolFirm: solid(`makers; ${RU}`, 'stone wool of facades', 130, 1030, 0.038, 1, [0.041, 0.046, 0.31]),
  glassWool: solid(`makers; ${RU}`, 'glass wool', 18, 1030, 0.037, 1, [0.043, 0.048, 0.52]),
  cellulose: solid('makers', 'blown cellulose', 50, 2100, 0.04, 2),
  hemp: solid('makers', 'mats of hemp or flax', 40, 1600, 0.04, 2),
  straw: solid('makers', 'straw bales', 100, 2000, 0.065, 2),
  eps: solid(`makers; ${RU}`, 'expanded polystyrene', 20, 1450, 0.038, 60, [0.041, 0.051, 0.05]),
  epsGrey: solid(`makers; ${RU}`, 'expanded polystyrene with graphite', 18, 1450, 0.032, 60, [0.035, 0.04, 0.05]),
  xps: solid(`makers; ${RU}`, 'extruded polystyrene', 32, 1450, 0.034, 150, [0.034, 0.035, 0.005]),
  pir: solid(`makers; ${RU}`, 'polyisocyanurate between foils', 35, 1400, 0.023, 10000, [0.026, 0.027, 0.004]),
  foam: solid(`makers; ${RU}`, 'closed-cell spray foam', 40, 1400, 0.028, 60, [0.031, 0.033, 0.05]),
  foamGlass: solid(`${EN}; ${RU}`, 'foam glass', 110, 1000, 0.045, 1e6, [0.047, 0.047, 0.006]),
  leca: solid(RU, 'expanded clay, loose', 400, 840, 0.13, 3, [0.13, 0.145, 0.24]),
  // masonry
  brick: solid(`${EN}; ${RU}`, 'solid clay brick on cement mortar', 1800, 1000, 0.69, 16, [0.7, 0.81, 0.11]),
  brickHollow: solid(`${EN}; ${RU}`, 'hollow clay brick on cement mortar', 1400, 1000, 0.5, 16, [0.52, 0.58, 0.16]),
  aac400: solid(`${EN}; ${RU}`, 'aerated concrete D400', 400, 1000, 0.125, 10, [0.128, 0.136, 0.12]),
  aac500: solid(`${EN}; ${RU}`, 'aerated concrete D500', 500, 1000, 0.16, 10, [0.152, 0.162, 0.11]),
  ceramic: solid('GOST 530; makers', 'large hollow clay blocks', 800, 1000, 0.18, 10, [0.18, 0.2, 0.14]),
  claydite: solid(`${EN}; ${RU}`, 'blocks of concrete with expanded clay', 1000, 1000, 0.46, 6, [0.33, 0.41, 0.14]),
  stone: solid(`${EN}; ${RU}`, 'limestone', 2000, 1000, 1.7, 200, [1.16, 1.28, 0.06]),
  concrete: solid(`${EN}; ${RU}`, 'reinforced concrete', 2500, 1000, 2.3, 130, [1.92, 2.04, 0.03]),
  mortar: solid(`${EN}; ${RU}`, 'cement plaster and screed', 1800, 1000, 1.3, 10, [0.76, 0.93, 0.09]),
  lime: solid(`${EN}; ${RU}`, 'lime plaster', 1600, 1000, 1, 10, [0.7, 0.81, 0.12]),
  // ground
  gravel: solid(`13370, T 1; ${RU}`, 'gravel and sand', 1800, 1000, 2, 50, [0.47, 0.58, 0.17]),
  steel: solid(`${EN}; ${RU}`, 'steel', 7850, 450, 50, 1e6, [58, 58, 0]),
  glass: solid(`${EN}; ${RU}`, 'glass', 2500, 750, 1, 1e6, [0.76, 0.76, 0]),
  plastic: solid(EN, 'polyethylene', 950, 1800, 0.42, 1e5),
} as const;

export const FILMS = {
  vapourBarrier: film('makers, EN 1931', 'polyethylene 0.2 mm, taped', 100, 0.19, true),
  vapourSmart: film('makers', 'membrane that opens when damp', 4, 0.1, true),
  windproof: film('makers, EN 12572', 'membrane that lets vapour out and keeps wind and water off', 0.03, 0.15, true),
  underlay: film('makers, EN 12572', 'roofing underlay that lets vapour out', 0.03, 0.15, true),
  bitumen: film(EN, 'bitumen felt, 2 mm', 100, 4, true),
  paint: film('BSC 500', 'latex paint', 0.6, 0.2),
  geotextile: film('makers', 'non-woven geotextile', 0.02, 0.2),
} as const;

export type SolidId = keyof typeof SOLIDS;
export type FilmId = keyof typeof FILMS;
export type StuffId = SolidId | FilmId;
export const STUFFS = [...Object.keys(SOLIDS), ...Object.keys(FILMS)] as readonly StuffId[];
export const isFilm = (id: StuffId): id is FilmId => Object.hasOwn(FILMS, id);
