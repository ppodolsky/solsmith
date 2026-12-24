import {
  BTU_H,
  CFM,
  DEGREE_F,
  FT,
  FT2,
  FT3,
  GALLON,
  IN_WG,
  INCH,
  LB_FT,
  LBF,
  MILE,
  MPH,
  OUNCE,
  PLF,
  POUND,
  PSF,
  PSI,
  U_US,
  YD3,
  ZERO_F,
} from '@buildkit/geometry/units';
import { feetInches, markText, thicknessText, type LengthUnits } from '@buildkit/framing';
import { fmt } from '@/lib/format';
import type { units as names } from '@/i18n/locales/en/units';

/**
 * How quantities are shown and typed: the one place for the whole app.
 *
 * Everything reaches this file in SI units, exact, and leaves it as text. The rules:
 *
 * - Every quantity has one unit and one number of decimals in each system, in the table below.
 *   Components do not choose their own.
 * - A number is rounded once, here, at the very end. Sums are made of exact numbers and rounded as
 *   sums, never put together from rounded parts.
 * - What is there is not shown as nothing: a number too small for its decimals gets the one or two it
 *   needs. What is not there is "0", never "-0".
 * - What was typed comes back as it was typed. A field keeps the exact number in SI units and shows
 *   the shortest text that means the same (`typedText`, `feetInchesTyped`); only what was never typed
 *   in this unit is rounded. A field writes nothing until somebody types.
 * - Lengths in feet and inches go to 1/16 inch, as on a tape; small sizes of goods to 1/32 and 1/64
 *   when that is what they are, and what is thinner than a sixteenth is in mil (`thick`).
 * - A rule of thumb is not a measurement: 150 mm between nails is 6", not 5 7/8" (`about`).
 * - What a thing is sold as (2×6, 7/16", R-19) is its name, and is never worked out from its size.
 */

type UnitName = keyof typeof names;
/** The name of a unit in the language of the app. */
export type Word = (unit: UnitName) => string;
interface Shown {
  readonly unit: UnitName;
  /** What one of the unit is in SI. */
  readonly per: number;
  /** What the unit calls nothing: 32 of °F. Of what has one, a hundredth is not worth a word. */
  readonly zero?: number;
  /** Decimals; -1 for whole tens. */
  readonly digits: number | ((v: number) => number);
  /** Another unit from so many on. */
  readonly large?: Omit<Shown, 'large'> & { readonly from: number };
}
const few = (v: number) => (Math.abs(v) < 10 ? 1 : 0);
/** Cans are of 0.75, 2.7 and 9. */
const ofCans = (v: number) => (Math.abs(v) < 1 ? 2 : few(v));
const tens = (v: number) => (Math.abs(v) < 100 ? 0 : -1);
const kWh: Shown = { unit: 'kWh', per: 1, digits: tens };

/** In SI on the left of every pair; what each quantity comes in is the unit whose `per` is 1. */
const SHOWN = {
  /** Heights of land and depths, m. */
  level: [
    { unit: 'm', per: 1, digits: 2 },
    { unit: 'ft', per: FT, digits: 2 },
  ],
  /** Heights as a surveyor gives them, m. */
  survey: [
    { unit: 'm', per: 1, digits: 3 },
    { unit: 'ft', per: FT, digits: 2 },
  ],
  /** How much pipe, how deep a hole, m: too long for inches. */
  run: [
    { unit: 'm', per: 1, digits: 0 },
    { unit: 'ft', per: FT, digits: 0 },
  ],
  /** From town to town, km. */
  far: [
    { unit: 'km', per: 1, digits: 0 },
    { unit: 'mi', per: MILE / 1000, digits: 0 },
  ],
  area: [
    { unit: 'm2', per: 1, digits: (v) => (Math.abs(v) < 10 ? 2 : 1) },
    { unit: 'ft2', per: FT2, digits: few },
  ],
  /** Of timber and blocks, m³. */
  volume: [
    { unit: 'm3', per: 1, digits: 3 },
    { unit: 'ft3', per: FT3, digits: 1 },
  ],
  /** What is poured, loose or dug, as it is ordered, m³. */
  bulk: [
    { unit: 'm3', per: 1, digits: (v) => (Math.abs(v) < 1 ? 2 : 1) },
    { unit: 'yd3', per: YD3, digits: 1 },
  ],
  /** Paint and preservative, l. */
  liquid: [
    { unit: 'l', per: 1, digits: ofCans },
    { unit: 'gal', per: GALLON, digits: ofCans },
  ],
  mass: [
    { unit: 'kg', per: 1, digits: few },
    { unit: 'lb', per: POUND, digits: 0 },
  ],
  /** What is in a container, t. */
  cargo: [
    { unit: 't', per: 1, digits: 1 },
    { unit: 'lb', per: POUND / 1000, digits: 0 },
  ],
  perMetre: [
    { unit: 'kgPerM', per: 1, digits: 2 },
    { unit: 'lbPerFt', per: LB_FT, digits: 2 },
  ],
  /** On a surface, kPa. */
  pressure: [
    { unit: 'kPa', per: 1, digits: 2 },
    { unit: 'psf', per: PSF, digits: 1 },
  ],
  /** Inside a stick, MPa. */
  stress: [
    { unit: 'MPa', per: 1, digits: 1 },
    { unit: 'psi', per: PSI, digits: 0 },
  ],
  /** In pipes, bar: what the gauge on a pump shows. */
  gauge: [
    { unit: 'bar', per: 1, digits: 1 },
    { unit: 'psi', per: PSI * 10, digits: -1 },
  ],
  /** kN. */
  force: [
    { unit: 'kN', per: 1, digits: (v) => (Math.abs(v) < 10 ? 2 : 1) },
    { unit: 'lb', per: LBF / 1000, digits: 0 },
  ],
  /** Along a stick or a wall, kN/m. */
  line: [
    { unit: 'kNPerM', per: 1, digits: 2 },
    { unit: 'lbPerFt', per: PLF, digits: 0 },
  ],
  /** For every metre of a wall, kN·m/m. */
  moment: [
    { unit: 'kNmPerM', per: 1, digits: 2 },
    { unit: 'lbftPerFt', per: LBF / 1000, digits: 0 },
  ],
  /** Of wind, m/s. */
  speed: [
    { unit: 'mPerS', per: 1, digits: 1 },
    { unit: 'mph', per: MPH, digits: 0 },
  ],
  temp: [
    { unit: 'C', per: 1, zero: 0, digits: few },
    { unit: 'F', per: DEGREE_F, zero: ZERO_F, digits: 0 },
  ],
  /** Of heat, W. */
  power: [
    { unit: 'W', per: 1, digits: 0, large: { from: 995, unit: 'kW', per: 1000, digits: 1 } },
    { unit: 'btu', per: BTU_H, digits: -1 },
  ],
  /** Of a fan or an electric heater, W, as their labels have it everywhere. */
  electric: [
    { unit: 'W', per: 1, digits: 0 },
    { unit: 'W', per: 1, digits: 0 },
  ],
  /** kWh, as meters and bills have it on both sides of the ocean. */
  energy: [kWh, kWh],
  /** kWh/m². */
  energyPerArea: [
    { unit: 'kWhPerM2', per: 1, digits: 0 },
    { unit: 'kWhPerFt2', per: 1 / FT2, digits: 1 },
  ],
  /** Water in a wall, g/m². */
  damp: [
    { unit: 'gPerM2', per: 1, digits: 0 },
    { unit: 'ozPerFt2', per: (OUNCE * 1000) / FT2, digits: 2 },
  ],
  /** Of air in ducts, Pa. */
  draught: [
    { unit: 'Pa', per: 1, digits: 0 },
    { unit: 'inWg', per: IN_WG, digits: 2 },
  ],
  /** Of air, m³/h. */
  flow: [
    { unit: 'm3h', per: 1, digits: 0 },
    { unit: 'cfm', per: CFM, digits: 0 },
  ],
  /** What a fan takes to move air, Wh/m³. */
  fan: [
    { unit: 'whPerM3', per: 1, digits: 2 },
    { unit: 'wPerCfm', per: 1 / CFM, digits: 2 },
  ],
} as const satisfies Readonly<Record<string, readonly [Shown, Shown]>>;
export type Quantity = keyof typeof SHOWN;
export const QUANTITIES = Object.keys(SHOWN) as Quantity[];

/** A field for a quantity: what it is typed in, and there and back. */
export interface FieldUnit {
  readonly unit: string;
  readonly digits: number;
  shown: (si: number) => number;
  si: (shown: number) => number;
}

export interface Units extends Readonly<Record<Quantity, (si: number) => string>> {
  readonly units: LengthUnits;
  /** Two of a kind read together, naming their unit once: "40", "30 m" for 40 × 30 m. */
  pair: (q: Quantity, a: number, b: number) => readonly [string, string];
  /** A length in mm, with its unit. */
  len: (mm: number) => string;
  /** A length without one, for places that name the unit once. */
  bare: (mm: number) => string;
  /** Where to put a mark, in mm, without a unit: as fine as the mark is. */
  mark: (mm: number) => string;
  /** A stock length or the size of land, in mm: metres, or feet and inches. */
  long: (mm: number) => string;
  /** No less than so much of something not bought by the piece, and no more: whole inches, or 10 mm. */
  atLeast: (mm: number) => string;
  atMost: (mm: number) => string;
  /** A rule of thumb in mm, "about 150": in feet a whole number of inches, or of quarters when it is small. */
  about: (mm: number) => string;
  /** How thick something is, or its Ø, in mm: tenths matter to a sheet, not to a slab. */
  thick: (mm: number) => string;
  /** How well something holds heat, m²·K/W: "R 4.1", "R-23". */
  resistance: (r: number) => string;
  /** How much of it goes through, W/(m²·K): "U 0.24", "U-0.043". */
  conductance: (u: number) => string;
  field: (q: Quantity) => FieldUnit;
}

/** With a true minus sign. */
const number = (v: number, digits: number) => {
  const shown = digits < 0 ? Math.round(v * 10 ** digits) / 10 ** digits : v;
  return fmt(shown, Math.max(0, digits)).replace('-', '−');
};
/** Decimals that show something of a small number; what is under a thousandth is nothing. */
const enough = (v: number, digits: number): number => {
  const small = Math.abs(v);
  if (small < 1e-3 || small >= 0.5 * 10 ** -Math.max(0, digits)) return digits < 0 && small < 5 ? 0 : digits;
  return Math.ceil(-Math.log10(small));
};
const inUnit = (si: number, { per, zero = 0 }: Pick<Shown, 'per' | 'zero'>) => si / per + zero;

function show(si: number, s: Shown, word: Word): string {
  const { large } = s;
  if (large && Math.abs(si) >= large.from) return show(si, large, word);
  const v = inUnit(si, s);
  const digits = typeof s.digits === 'number' ? s.digits : s.digits(v);
  return `${number(v, s.zero === undefined ? enough(v, digits) : digits)} ${word(s.unit)}`;
}

const roughly = (mm: number): number => {
  const step = mm < 3 * INCH ? INCH / 4 : INCH;
  return Math.max(1, Math.round(mm / step)) * step;
};

/** Quantities as people who use these units write them, with the names of units in their language. */
export function unitsIn(units: LengthUnits, word: Word): Units {
  const isFeet = units === 'ftin';
  const of = (q: Quantity): Shown => SHOWN[q][isFeet ? 1 : 0];
  const each = Object.fromEntries(QUANTITIES.map((q) => [q, (si: number) => show(si, of(q), word)])) as Record<
    Quantity,
    (si: number) => string
  >;
  const inFeet = (mm: number) => feetInches(mm).replace('-', '−');
  const len = (mm: number) => (isFeet ? inFeet(mm) : `${number(mm, 0)} ${word('mm')}`);
  const whole = isFeet ? INCH : 10;
  return {
    ...each,
    units,
    pair: (q, a, b) => {
      const [x, y] = [each[q](a), each[q](b)];
      const unit = y.slice(y.lastIndexOf(' '));
      return [x.endsWith(unit) ? x.slice(0, -unit.length) : x, y];
    },
    len,
    bare: (mm) => (isFeet ? inFeet(mm) : number(mm, 0)),
    mark: (mm) => (isFeet ? markText(mm, units) : number(mm, 1)),
    long: (mm) => (isFeet ? inFeet(mm) : `${number(mm / 1000, 3)} ${word('m')}`),
    atLeast: (mm) => len(Math.ceil(mm / whole - 0.01) * whole),
    atMost: (mm) => len(Math.floor(mm / whole + 0.01) * whole),
    about: (mm) => len(isFeet ? roughly(mm) : mm),
    thick: (mm) =>
      isFeet ? thicknessText(mm, units).replace('mil', word('mil')) : `${number(mm, mm < 1 ? 2 : mm < 20 ? 1 : 0)} ${word('mm')}`,
    resistance: (r) => (isFeet ? `R-${fmt(r * U_US, few(r * U_US))}` : `R ${fmt(r, r < 1 ? 2 : 1)}`),
    conductance: (u) => (isFeet ? `U-${fmt(u / U_US, 3)}` : `U ${fmt(u, 2)}`),
    field: (q) => {
      const s = of(q);
      const digits = typeof s.digits === 'number' ? Math.max(0, s.digits) : s.digits(1);
      return { unit: word(s.unit), digits, shown: (si) => inUnit(si, s), si: (v) => (v - (s.zero ?? 0)) * s.per };
    },
  };
}
