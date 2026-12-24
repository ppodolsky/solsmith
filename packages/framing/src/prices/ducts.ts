import type { DuctPart } from '../materials/duct-parts';
import type { BuiltInId } from '../materials/presets';
import { guess, heard, seen, type UsualPrice } from './types';

/** What ducts and what goes on them cost, by Ø or by the width of a grille. Researched in December 2026. */
export type DuctGoods = DuctPart | 'duct';
type Table = Readonly<Record<DuctGoods, readonly UsualPrice[]>>;

/** Nobody's prices: what small shops ask in the EU, EUR, by the Ø they are for. */
const LIKELY: Readonly<Record<DuctGoods, { readonly value: number; readonly size: number; readonly per: 'm' | 'pcs' }>> = {
  duct: { value: 9, size: 125, per: 'm' },
  'duct-bend': { value: 9, size: 125, per: 'pcs' },
  'duct-tee': { value: 11, size: 125, per: 'pcs' },
  'duct-reducer': { value: 9, size: 125, per: 'pcs' },
  'valve-in': { value: 9, size: 100, per: 'pcs' },
  'valve-out': { value: 9, size: 100, per: 'pcs' },
  'wall-vent': { value: 60, size: 125, per: 'pcs' },
  grille: { value: 25, size: 350, per: 'pcs' },
  'duct-fan': { value: 110, size: 125, per: 'pcs' },
  'air-unit': { value: 2000, size: 125, per: 'pcs' },
  'air-intake': { value: 40, size: 125, per: 'pcs' },
  'air-exhaust': { value: 40, size: 125, per: 'pcs' },
  'duct-cowl': { value: 45, size: 125, per: 'pcs' },
};
const likely = (money: number): Table =>
  Object.fromEntries(
    Object.entries(LIKELY).map(([k, { value, size, per }]) => [
      k,
      [guess('what small shops ask in the EU, at a round rate of money', Math.round(value * money), per, size)],
    ]),
  ) as unknown as Table;

const NEVATOM = 'https://yandex.com/maps/org/nevatom/1285446327/prices/';
const list = (what: string, values: readonly [number, number, number], per: 'm' | 'pcs' = 'pcs'): readonly UsualPrice[] =>
  ([100, 125, 160] as const).map((d, i) => seen('Nevatom price list', '2026-12', `${what} Ø ${d}, galvanized 0.5 mm`, values[i]!, per, d, NEVATOM)); // prettier-ignore
const HORNBACH = 'https://www.hornbach.de/';

export const DUCT_PRICES: Readonly<Record<BuiltInId, Table>> = {
  ru: {
    ...likely(100),
    duct: list('Round duct, a third of a piece of 3 m,', [464, 580, 743], 'm'),
    'duct-bend': list('Bend 90°', [628, 683, 787]),
    'duct-tee': list('Tee', [549, 628, 783]),
    'duct-reducer': [
      seen('Nevatom price list', '2026-12', 'Reducer 125/100, galvanized 0.5 mm', 549, 'pcs', 125, NEVATOM),
      seen('Nevatom price list', '2026-12', 'Reducer 160/125, galvanized 0.5 mm', 626, 'pcs', 160, NEVATOM),
    ],
    'duct-cowl': [seen('Nevatom price list', '2026-12', 'Cowl Ø 125', 1405, 'pcs', 125, NEVATOM)],
    'valve-out': [
      seen('Hypervent price list', '2026-12', 'Valve DVS 100, steel', 301, 'pcs', 100, 'https://yandex.com.tr/maps/org/hypervent/167488779546/prices/'), // prettier-ignore
    ],
    'valve-in': [
      seen('Hypervent price list', '2026-12', 'Valve DVS 100, steel', 301, 'pcs', 100, 'https://yandex.com.tr/maps/org/hypervent/167488779546/prices/'), // prettier-ignore
    ],
    'wall-vent': [guess('inlet KIV-125 whole: its head alone is from 1600 RUB', 4000, 'pcs', 125)],
    'air-unit': [guess('unit with a heat exchanger for a house, 150 to 350 m³/h', 150_000, 'pcs', 125)],
  },
  eu: {
    ...likely(1),
    duct: [heard('Hornbach', '2026-12', 'Spiral duct Ø 125, 1 m', 9.95, 'm', 125, HORNBACH)],
    'duct-bend': [heard('Hornbach', '2026-12', 'Bend 90° Ø 125', 8.95, 'pcs', 125, HORNBACH)],
    'duct-tee': [heard('Bauhaus.at', '2026-12', 'Tee Ø 125', 10.18, 'pcs', 125, 'https://www.bauhaus.at/')],
  },
  uk: likely(0.9),
  us: {
    ...likely(1.3),
    duct: [
      heard('Zoro', '2026-12', 'Spiral pipe 6 in, 5 ft, 26 ga, in a pack of 5: 24.60 USD each', 16.14, 'm', 152, 'https://www.zoro.com/'),
    ],
    'duct-fan': [heard('Zoro', '2026-12', 'Inline duct fan Fantech FG6, 6 in', 177.99, 'pcs', 152, 'https://www.zoro.com/')],
  },
  ca: likely(1.8),
  au: likely(1.8),
};
