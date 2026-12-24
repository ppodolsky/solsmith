import { FUELS, type Fuel } from '@buildkit/norms';
import { entry, type Entry } from '@buildkit/physics';
import { presetOf, type BuiltInId } from '../materials/presets';
import type { FramingModel } from '../model/model';
import { guess, seen, type UsualPrice } from './types';
import { inOwnMoney, moneyOf, regionOf } from './usual';

/** What a kWh costs homes in a country, taxes included, and what heating machines cost. Researched in December 2026. */

/** Money for a kWh, gas by its higher heating value, as it is billed. */
export interface Tariff extends Entry<number> {
  /** Months it was so, and where that is said. */
  readonly seen: string;
  readonly url: string;
}
type ByCountry = Readonly<Record<string, Tariff>>;

const all = (who: string, seen_: string, what: string, url: string, values: Readonly<Record<string, number>>): ByCountry =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { ...entry(who, what, v), seen: seen_, url }]));

const EUROSTAT = 'https://ec.europa.eu/eurostat/databrowser/view/';
const OFGEM = 'https://ofgem.gov.uk/news/changes-energy-price-cap-between-1-october-and-31-december-2026';
const MOSCOW = 'https://amoskva.com/news/572847';
const MCF = 304; // kWh in a thousand cubic feet of gas
const CUBE = 10.35; // kWh in a cubic metre of it
const GCAL = 1163; // kWh

/** By country, or in Canada by province; `Europe` for countries of the EU that are not here. */
export const TARIFFS: Readonly<Record<Fuel, ByCountry>> = {
  electricity: {
    ...all('Eurostat, nrg_pc_204', '2026, first half', 'homes that take 2,500–5,000 kWh a year', `${EUROSTAT}nrg_pc_204/default/table`, {
      Europe: 0.2832,
      Czechia: 0.2884,
      Denmark: 0.2375,
      Finland: 0.2694,
      France: 0.2485,
      Germany: 0.3618,
      Latvia: 0.2415,
      Netherlands: 0.244,
      Norway: 0.1993,
      Poland: 0.2999,
    }),
    ...all('Ofgem', '2026-10', 'price cap, October to December', OFGEM, { 'United Kingdom': 0.2632 }),
    ...all('EIA, table 5.3', '2026-10', 'homes, mean of the year so far', 'https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_3', { 'United States': 0.1822 }), // prettier-ignore
    ...all(
      'Hydro-Québec, comparison of prices',
      '2025-04',
      'homes that take 1,000 kWh a month in the largest city, without tax',
      'https://pannes.hydroquebec.com/data/documents-donnees/pdf/comparaison-prix-2025-en.pdf',
      { QC: 0.0829, MB: 0.1053, BC: 0.126, ON: 0.1557, NL: 0.1559, NB: 0.1661, SK: 0.1789, PE: 0.1969, NS: 0.2048, AB: 0.229 },
    ),
    ...all('Moscow region', '2026-10', 'in the country, the first step of three', MOSCOW, { Russia: 7.46 }),
  },
  gas: {
    ...all('Eurostat, nrg_pc_202', '2026, first half', 'homes that take 20–200 GJ a year', `${EUROSTAT}nrg_pc_202/default/table`, {
      Europe: 0.1103,
      Czechia: 0.0901,
      Denmark: 0.1211,
      France: 0.1347,
      Germany: 0.1156,
      Latvia: 0.0812,
      Netherlands: 0.1622,
    }),
    ...all('Ofgem', '2026-10', 'price cap, October to December', OFGEM, { 'United Kingdom': 0.0797 }),
    ...all('EIA', '2025', 'homes, 15.23 $ for a thousand cubic feet', 'https://www.eia.gov/dnav/ng/hist/n3010us3A.htm', { 'United States': 15.23 / MCF }), // prettier-ignore
    ...all('GlobalPetrolPrices', '2026-03', 'homes', 'https://www.globalpetrolprices.com/Canada/natural_gas_prices/', { Canada: 0.053 }),
    ...all('Moscow region', '2026-10', 'for heating, 9,398.54 ₽ for 1,000 m³', MOSCOW, { Russia: 9.39854 / CUBE }),
  },
  pellets: all(
    'DEPI, by way of top agrar',
    '2026-12',
    'Germany, 463 € a tonne',
    'https://www.topagrar.com/energie/news/pelletspreise-konnten-zum-jahreswechsel-steigen-20032353.html',
    { Europe: 0.0926 },
  ),
  district: {
    ...all(
      'Monopolkommission, by way of Cleanthinking',
      '2025',
      'Germany, 14.49 ct and 19 % of tax',
      'https://www.cleanthinking.de/heizkosten-vergleich/',
      { Europe: 0.1449 * 1.19 },
    ),
    ...all('Moscow region', '2026-10', '3,849 ₽ for a Gcal', MOSCOW, { Russia: 3849 / GCAL }),
  },
};
/** Where homes have no gas from a pipe. */
const WITHOUT_GAS = ['Finland', 'Norway'];
const REGIONS: Readonly<Record<string, BuiltInId>> = { Russia: 'ru', 'United Kingdom': 'uk', 'United States': 'us', Canada: 'ca' };

/** What a kWh usually costs there, `place` as in the tables of the weather; null where nobody says, or in other money than that of the project. */
export function usualTariff(fuel: Fuel, country: string, place: string, model: Pick<FramingModel, 'preset' | 'settings'>): Tariff | null {
  const region = REGIONS[country] ?? 'eu';
  if (moneyOf(model) !== presetOf(region).currency || (fuel === 'gas' && WITHOUT_GAS.includes(country))) return null;
  const prices = TARIFFS[fuel];
  return prices[country] ?? (region === 'ca' ? prices[place.slice(place.lastIndexOf(', ') + 2)] : undefined) ?? (region === 'eu' ? prices.Europe : undefined) ?? null; // prettier-ignore
}
export const isFuel = (v: unknown): v is Fuel => FUELS.some((f) => f === v);

/** What is bought to save energy beside layers: it is not in the drawing, so it is not in the order. */
export const MACHINES = ['electric', 'air', 'ground', 'gas', 'pellets', 'district', 'fans', 'recuperator', 'tight'] as const;
export type Machine = (typeof MACHINES)[number];

const ISE = 'https://www.ise.fraunhofer.de/content/dam/ise/de/documents/publications/studies/dokumentation-ISE-kurzstudie-vergleich-waermeversorgung.pdf'; // prettier-ignore
const ise = (what: string, value: number) => seen('Fraunhofer ISE', '2026-06', `${what}, 10 kW, put in, with radiators: middle of its range`, value, 'pcs', undefined, ISE); // prettier-ignore
const EIA = 'https://www.eia.gov/analysis/studies/buildings/equipcosts/pdf/appendix-a.pdf';
const eia = (what: string, value: number) => seen('EIA, equipment costs', '2023-03', `${what}, put in, in dollars of 2022`, value, 'pcs', undefined, EIA); // prettier-ignore
const own = (what: string, value: number) => guess(`${what}, put in`, value, 'pcs');
const seal = (value: number) => guess('tapes, seals and a test that halve the leaks, for a m² of what is round the rooms', value, 'm2');

/** With the work of putting it in; Australia has no weather here yet, so nothing is asked of it. */
export const MACHINE_PRICES: Readonly<Record<BuiltInId, Readonly<Partial<Record<Machine, UsualPrice>>>>> = {
  ru: {
    electric: own('electric boiler', 60_000),
    air: own('heat pump, air to water', 700_000),
    ground: own('heat pump with its holes', 1_500_000),
    gas: own('gas boiler, without bringing gas to the house', 200_000),
    pellets: own('pellet boiler', 350_000),
    district: own('heat exchanger, without bringing the pipe to the house', 150_000),
    fans: own('fans with ducts', 100_000),
    recuperator: own('recuperator with ducts', 350_000),
    tight: seal(300),
  },
  eu: {
    electric: own('electric boiler', 4000),
    air: ise('heat pump', 35_600),
    ground: own('heat pump with its holes', 50_000),
    gas: ise('gas boiler', 15_900),
    pellets: own('pellet boiler', 28_000),
    district: ise('district heat', 12_400),
    fans: own('fans with ducts', 2500),
    recuperator: own('recuperator with ducts', 8000),
    tight: seal(5),
  },
  uk: {
    electric: own('electric boiler', 2500),
    air: seen('Nesta, Boiler Upgrade Scheme', '2026', 'heat pump, median', 13_041, 'pcs', undefined, 'https://www.nesta.org.uk/blog/four-years-boiler-upgrade-scheme-four-charts/'), // prettier-ignore
    ground: own('heat pump with its holes', 28_000),
    gas: own('gas boiler', 4500),
    pellets: own('pellet boiler', 14_000),
    fans: own('fans with ducts', 1500),
    recuperator: own('recuperator with ducts', 5000),
    tight: seal(4),
  },
  us: {
    electric: eia('electric furnace', 1480),
    air: eia('heat pump', 6940),
    ground: eia('ground-source heat pump', 23_120),
    gas: eia('gas furnace, 90 %', 4130),
    pellets: eia('pellet stove', 4520),
    fans: own('fans with ducts', 1200),
    recuperator: own('recuperator with ducts', 4500),
    tight: seal(4),
  },
  ca: {
    electric: own('electric furnace', 2500),
    air: own('heat pump', 12_000),
    ground: own('heat pump with its holes', 35_000),
    gas: own('gas furnace', 6500),
    pellets: own('pellet stove', 6000),
    fans: own('fans with ducts', 1500),
    recuperator: own('recuperator with ducts', 5000),
    tight: seal(5),
  },
  au: {},
};

/** The usual price is one for all windows of as many panes and for all doors: a better one costs more than that. */
export const DEARER = guess('part of its price that a window or a door costs more for each W/(m²·K) less', 1, 'm2');

/** What one costs in a project: as the user says under `heat-` and its name, or as is usual; null when nobody says. */
export function machinePrice(
  what: Machine,
  model: Pick<FramingModel, 'preset' | 'settings'>,
): { readonly value: number; readonly usual?: UsualPrice } | null {
  const typed = model.settings.prices[`heat-${what}`];
  if (typed) return { value: typed.value };
  const usual = inOwnMoney(model) ? MACHINE_PRICES[regionOf(model)][what] : undefined;
  return usual ? { value: usual.value.value, usual } : null;
}
