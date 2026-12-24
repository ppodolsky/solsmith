import { CA_CLIMATE } from './library/climate/ca';
import { EU_CLIMATE } from './library/climate/eu';
import { RU_CLIMATE } from './library/climate/ru';
import { US_CLIMATE } from './library/climate/us';
import type { CodeId } from './types';

/** The weather of a place as those who warm houses need it: °C, Pa, kWh/m². */
export interface Weather {
  readonly place: string;
  readonly lat: number;
  readonly lon: number;
  /** Outside, for which heating is sized. */
  readonly design: number;
  /** Means of the months, January first. */
  readonly monthly: readonly number[];
  /** Pressure of the vapour in the air outside. */
  readonly vapour: readonly number[];
  /** Sun on level ground. */
  readonly sun: readonly number[];
  /** Days of the year below 8 °C, and their mean: Russia. */
  readonly season?: { readonly days: number; readonly mean: number };
  /** Degree-days as published there. */
  readonly degreeDays?: number;
  /** Of the energy code: 5A, 7A. */
  readonly zone?: string;
  /** The station it was taken from, when the place has none, and km to it. */
  readonly station?: { readonly name: string; readonly km: number };
  /** Mean speed of the wind 10 m over open ground, m/s, month by month. */
  readonly wind: readonly number[];
}

const TABLES: Readonly<Record<CodeId, string>> = { ru: RU_CLIMATE, eu: EU_CLIMATE, us: US_CLIMATE, ca: CA_CLIMATE };
const numbers = (s: string): number[] => s.split(' ').map(Number);

function read(line: string): Weather {
  const [place, lat, lon, design, monthly, vapour, sun, season = '', degrees = '', zone = '', near = '', wind = ''] = line.split('|') as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    ...string[], // prettier-ignore
  ];
  const [days, mean] = numbers(season);
  const cut = near.lastIndexOf(' ');
  return {
    place,
    lat: Number(lat),
    lon: Number(lon),
    design: Number(design),
    monthly: numbers(monthly),
    vapour: numbers(vapour).map((v) => v * 10),
    sun: numbers(sun),
    ...(season && { season: { days: days!, mean: mean! } }),
    ...(degrees && { degreeDays: Number(degrees) }),
    ...(zone && { zone }),
    ...(near && { station: { name: near.slice(0, cut), km: Number(near.slice(cut + 1)) } }),
    wind: numbers(wind).map((v) => v / 10),
  };
}

const lines = new Map<CodeId, ReadonlyMap<string, string>>();
function known(code: CodeId): ReadonlyMap<string, string> {
  const have = lines.get(code) ?? new Map(TABLES[code].trim().split('\n').map((l) => [l.slice(0, l.indexOf('|')), l])); // prettier-ignore
  lines.set(code, have);
  return have;
}

/** Weather of a place, by the same ids as `frostPlaces`; null for one nobody knows. */
export function weatherAt(code: CodeId, place: string | undefined): Weather | null {
  const line = place === undefined ? undefined : known(code).get(place);
  return line === undefined ? null : read(line);
}
export const weatherPlaces = (code: CodeId): readonly string[] => [...known(code).keys()];

const COUNTRY: Readonly<Record<Exclude<CodeId, 'eu'>, string>> = { ru: 'Russia', us: 'United States', ca: 'Canada' };
/** The country a place is in, in English. */
export const countryOf = (code: CodeId, w: Pick<Weather, 'place'>): string =>
  code === 'eu' ? w.place.slice(w.place.lastIndexOf(', ') + 2) : COUNTRY[code];

/** °C over the year, and from that to the coldest month. */
export function yearOf(w: Weather): { readonly mean: number; readonly swing: number } {
  const mean = w.monthly.reduce((s, t) => s + t, 0) / 12;
  return { mean, swing: (Math.max(...w.monthly) - Math.min(...w.monthly)) / 2 };
}
