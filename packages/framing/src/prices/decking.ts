import type { BuiltInId } from '../materials/presets';
import { guess, heard, seen, type UsualPrice } from './types';

/** What decking costs in each country, by the id of the board. Researched in December 2026. */
export const DECK_PRICES: Readonly<Record<BuiltInId, Readonly<Record<string, readonly UsualPrice[]>>>> = {
  ru: {
    'ru-deck-larch-30x140': [
      heard(
        'Yandex Market',
        '2026-12',
        'Larch decking, grade AB, 30x140x4000: 1496 RUB a board',
        374,
        'm',
        undefined,
        'https://market.yandex.ru/category/terrasnyye-doski-dlya-fasadov-domov',
      ),
    ],
    'ru-deck-pine-28x140': [guess('treated pine at two thirds of the price of larch', 250, 'm')],
    'ru-deck-wpc-27x139': [
      heard(
        'Yandex Market',
        '2026-12',
        'Harvex Magnus composite 3000x139x27: 1147 RUB; Euro-Deck of the same size 1140',
        382,
        'm',
        undefined,
        'https://market.yandex.ru/category/deking',
      ),
    ],
  },
  eu: {
    'eu-deck-larch-28x145': [
      heard(
        'Hornbach',
        '2026-12',
        'Larch decking 28x145x4000: 17.37 EUR a board',
        4.34,
        'm',
        undefined,
        'https://www.hornbach.de/s/Terrassendiele%20L%C3%A4rche',
      ),
    ],
    'eu-deck-pine-28x145': [guess('treated pine at two thirds of the price of larch', 2.9, 'm')],
    'eu-deck-wpc-26x145': [
      heard(
        'Hornbach',
        '2026-12',
        'Konsta Primera composite, hollow, 26x145x4000: 38 EUR a board',
        9.5,
        'm',
        undefined,
        'https://www.hornbach.de/shop/Konsta-WPC-Terrassendiele-Primera-graubraun-glatt-26x145x4000-mm/6015086/artikel.html',
      ),
    ],
  },
  uk: {
    'uk-deck-28x145': [
      seen(
        'Cladco',
        '2026-12',
        'Treated softwood decking 145x28, 4.8 m: 17.23 GBP a board',
        3.59,
        'm',
        undefined,
        'https://www.cladco.co.uk/decking/timber/4-8-timber-decking',
      ),
    ],
    'uk-deck-wpc-25x146': [
      heard(
        'Builder Depot',
        '2026-12',
        'HD Deck XS composite 25x146x3600: 26.94 GBP a board',
        7.49,
        'm',
        undefined,
        'https://www.builderdepot.co.uk/hd-deck-xs-146mm-x-25mm-x-3600mm-silver',
      ),
    ],
  },
  us: {
    'na-deck-54x6': [
      heard(
        'Home Depot',
        '2026-12',
        '5/4x6x12 ft treated pine, ground contact: 9.38 USD a board',
        2.56,
        'm',
        undefined,
        'https://homedepot.com/b/Lumber-Composites-Pressure-Treated-Lumber/6-ft/5-4/N-5yc1vZc3srZ1z0mcqjZ1z1rkkp',
      ),
    ],
    'na-deck-2x6': [guess('treated 2x6, by the price of treated decking and its volume', 3.4, 'm')],
    'na-deck-wpc-1x55': [
      heard(
        'Home Depot',
        '2026-12',
        'Trex Enhance Naturals 1x6x16 ft: 37.41 USD a board',
        7.67,
        'm',
        undefined,
        'https://www.homedepot.com/p/Trex-Enhance-Naturals-1-in-x-6-in-x-16-ft-Rocky-Harbor-Grooved-Edge-Composite-Deck-Board-RH010616E2G01/310569119',
      ),
    ],
  },
  ca: {
    'na-deck-54x6': [
      heard(
        'Rona',
        '2026-12',
        '5/4x6x12 ft treated deck board: 12.50 CAD',
        3.42,
        'm',
        undefined,
        'https://rona.ca/en/sienna-treated-wood-deck-board-84895018',
      ),
    ],
    'na-deck-2x6': [guess('treated 2x6, by the price of treated decking and its volume', 4.6, 'm')],
    'na-deck-wpc-1x55': [
      heard(
        'Turkstra Lumber',
        '2026-12',
        'Trex Enhance Naturals 1x6x16 ft: 70.56 CAD a board',
        14.47,
        'm',
        undefined,
        'https://turkstralumber.com/products/trex-enhance-naturals-grooved-decking-foggy-wharf-1-in-x-6-in-x-16-ft',
      ),
    ],
  },
  au: {
    'au-deck-pine-90x22': [
      heard(
        'Bunnings',
        '2026-12',
        'Treated pine decking 90x22, H3: 3.99 to 4.45 AUD a metre',
        4.2,
        'm',
        undefined,
        'https://www.bunnings.com.au/products/building-hardware/timber/decking',
      ),
    ],
    'au-deck-merbau-90x19': [
      heard('Bunnings', '2026-12', 'Merbau decking 90x19: 5.72 AUD a metre', 5.72, 'm', undefined, 'https://www.bunnings.com.au/_p0200172'),
    ],
    'au-deck-wpc-137x23': [guess('composite at twice the price of merbau of the same width', 13, 'm')],
  },
};
