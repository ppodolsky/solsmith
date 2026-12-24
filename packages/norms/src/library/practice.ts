import { entry } from './entry';

/** What codes leave to whoever designs, taken on the safe side. */
export const PRACTICE = {
  frostGrip: entry('one season', 'part of the strength of the soil that holds a pile against frost', 0.5),
  // warmth
  gains: entry('ISO 13790, G.8', 'heat of people, lamps and things in a home over the year, W/m²', 3),
  holds: entry(
    'ISO 13790, T 12',
    'heat a house takes to get a degree warmer, Wh/m² of floor: light, with a slab or of timber, of masonry',
    {
      light: 31,
      medium: 46,
      heavy: 72,
    },
  ),
  vapour: entry('usual', 'water a person gives to the air of a home with washing and cooking, kg/h', 0.1),
  steam: entry('own estimate', 'relative humidity rooms come to on a cold day while people cook and sleep', 0.4),
  seam: entry('own estimate', 'W/(m·K) more through the edge of the opening round a window or a door', 0.04),
  leak: entry('ISO 13789, annex C', 'part of the air that a pressure of 50 Pa pushes through which goes through by itself', 0.07),
  groundPeak: entry('EN 12831-1', 'so much more into the ground on the coldest day than over the year', 1.45),
  warmFloor: entry('own estimate', 'K a slab with heating in it is warmer than the room', 5),
  wetMost: entry('DIN 4108-3', 'water that may gather in a layer over the winter, if summer takes it away, kg/m²', 0.5),
  summerRooms: entry('own estimate', '°C of rooms at most: from there on they are cooled', 24),
  hotZones: entry('own estimate', 'zones of the US where it is the street that is damp all year, so the tight film goes outside', [
    '0',
    '1',
    '2',
  ]),
  spareSoil: entry('ISO 13793 for Helsinki', 'K by which every month of the coldest winters is colder than usual', 7),
  water: entry('EN 16147, usual', 'hot water for each person, l a day; its °C, and of the cold', { litres: 40, hot: 50, cold: 10 }),
  coldest: entry('MCS 022', 'mean °C of the liquid in the ground on the coldest day at least', -1.5),
  coldestField: entry('VDI 4640-2, −5 °C out of the pump', 'the same in a field of pipe, round which the ground may freeze', -3.5),
  holeDeep: entry('usual of rigs', 'm of a hole at most, and at least', [150, 40]),
  groundwork: entry(
    'makers of slab insulation',
    'mm: gravel is rammed in layers of; concrete round bars; bar a heating pipe is tried at, and hours',
    {
      layer: 150,
      cover: 40,
      bar: 6,
      hours: 24,
    },
  ),
  blocks: entry('makers of aerated blocks', 'every which row gets bars, and mm a lintel lies on the wall', { bars: 4, lintel: 200 }),
  curve: entry('usual', '°C of the heating water when it is 20 °C outside', 24),
} as const;
