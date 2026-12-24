import { BOILERS, CEUD, EMBER, GEG, NEED, PRACTICE, RECS, SP50, SP50_2012, type DocId, type Entry } from './library';
import { countryOf, type Weather } from './climate';
import type { CodeId, Ref } from './types';
import { degreeDays } from './warm';

/** How much energy a house may take, and what is said of one that takes more or less: by the documents of its country. */
export const FUELS = ['electricity', 'gas', 'pellets', 'district'] as const;
export type Fuel = (typeof FUELS)[number];

const ref = (doc: DocId, e: Entry<unknown>): Ref => ({ doc, clause: e.clause });
// ---- Russia

export interface RuHouse {
  /** m³ and m² of the rooms, and m² of those that people live in. */
  readonly volume: number;
  readonly floor: number;
  readonly lived: number;
  /** m² of floor for each person. */
  readonly each: number;
  readonly inside: number;
  /** W/K through everything that keeps the heat in. */
  readonly through: number;
  /** m³/h of fresh air and through leaks, and the share of heat that a recuperator gives back of the first. */
  readonly always: number;
  readonly leaks: number;
  readonly back: number;
  /** kWh that the sun brings in over the season. */
  readonly sun: number;
}
export interface RuSpends {
  /** W/(m³·°C): through the shell, with air, from people and things, from the sun, and what heating has to give. */
  readonly shell: number;
  readonly air: number;
  readonly own: number;
  readonly sun: number;
  readonly q: number;
  /** kWh over the season. */
  readonly year: number;
}
const between = (rows: readonly (readonly number[])[], x: number, column = 1): number => {
  const i = rows.findIndex((r) => r[0]! >= x);
  if (i <= 0) return (i === 0 ? rows[0]! : rows.at(-1)!)[column]!;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  return a[column]! + ((b[column]! - a[column]!) * (x - a[0]!)) / (b[0]! - a[0]!);
};

/** SP 50, annex Б: what heating and airing take for each m³ and °C. Null where the season of the place is not known. */
export function ruSpends(h: RuHouse, w: Weather): RuSpends | null {
  if (!w.season) return null;
  const { mean } = w.season;
  const days = degreeDays(w, h.inside);
  const density = 353 / (273 + mean); // (Б.4)
  const shell = h.through / h.volume;
  const air = (0.28 * density * (h.always * (1 - h.back) + h.leaks)) / h.volume; // (Б.3)
  const own = (between(SP50.lives.value, h.each) * h.lived) / (h.volume * (h.inside - mean)); // (Б.7)
  const sun = (11.6 * h.sun * 3.6) / (h.volume * days); // (Б.9), of MJ
  const often = (h.always + h.leaks) / (SP50.aired.value * h.volume); // (Б.5)
  const used = SP50.steers.value / (1 + 0.5 * often); // (Б.2)
  const q = Math.max(0, shell + air - used * (own + sun)); // (Б.1)
  return { shell, air, own, sun, q, year: 0.024 * days * h.volume * q }; // (Б.12)
}
/** The most a house for one family may take by that count, W/(m³·°C). */
export const ruMost = (floor: number, storeys = 1): number => between(SP50.spends.value, floor, Math.min(4, Math.max(1, storeys)));

// ---- classes

export interface Grade {
  readonly letter: string;
  /** Up to where it goes; Infinity for the last. */
  readonly most: number;
}
/** What a house is called that comes to `value`, and what the next better one takes; null for the best. */
export interface Graded {
  readonly letter: string;
  readonly next: Grade | null;
  readonly refs: readonly Ref[];
}
function graded(rows: readonly (readonly [string, number])[], value: number, refs: readonly Ref[]): Graded {
  const i = rows.findIndex(([, most]) => value <= most);
  const up = rows[i - 1];
  return { letter: rows[i]![0], next: up ? { letter: up[0], most: up[1] } : null, refs };
}
/** By how many % more or less a house takes than the norm. */
export const ruGrade = (percent: number): Graded =>
  graded(SP50_2012.letters.value, percent, [ref('sp50', SP50.spends), ref('sp50old', SP50_2012.letters)]);
/** kWh brought to it in a year for each m² of useful area, gas by its lower heating value. */
export const deGrade = (perUseful: number): Graded => graded(GEG.letters.value, perUseful, [ref('geg', GEG.letters)]);
export const usefulArea = (floor: number): number => floor * GEG.useful.value;

// ---- what others use

/** The climate of a zone of the US as the survey of homes counts it. */
function usKind(zone = '5A'): keyof typeof RECS.heat.value {
  const n = Number(zone[0]);
  if (zone.endsWith('C') && n < 5) return 'marine';
  if (n >= 5) return 'cold';
  if (zone.endsWith('B')) return 'dry';
  return n <= 2 ? 'hot' : 'mixed';
}
/** kWh for rooms and hot water that usual houses there take for each m²; null where nobody has counted. */
export function usualSpends(code: CodeId, w: Weather): { readonly value: number; readonly ref: Ref } | null {
  if (code === 'us') return { value: RECS.heat.value[usKind(w.zone)], ref: ref('recs', RECS.heat) };
  if (code === 'ca') return { value: CEUD.heat.value, ref: ref('ceud', CEUD.heat) };
  return countryOf(code, w) === 'United Kingdom' ? { value: NEED.heat.value, ref: ref('need', NEED.heat) } : null;
}

// ---- carbon

/** g of CO₂ for a kWh as it is sold, gas by its higher heating value. Germany's numbers for what is burned are taken everywhere. */
export function carbonOf(fuel: Fuel, country: string): number {
  if (fuel !== 'electricity') return GEG.carbon.value[fuel] * (fuel === 'gas' ? BOILERS.lower.value : 1);
  const all: Readonly<Record<string, number>> = EMBER.carbon.value;
  return all[country] ?? EMBER.carbon.value.Europe;
}
/** Share of rooms that people live in. */
export const livedIn = (floor: number): number => floor * PRACTICE.lived.value;
