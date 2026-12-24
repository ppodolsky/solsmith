import type { Material, StickMaterial } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { ALL_PILES } from './piles';
import { EU_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * EU metric. KVH: preferred sections, Technische Informationen Konstruktionsvollholz (03/2016),
 * table 4.1; made up to 13 m, sold in whatever the yard stocks. C24 studs: Holmen range.
 */
const KVH = 'KVH Technische Informationen 03/2016, 4.1';
const HOLMEN = 'Holmen C24';

const kvh = (w: number, h: number): StickMaterial => ({
  id: `eu-kvh-${w}x${h}`,
  kind: 'stick',
  label: { en: 'KVH C24', ru: 'Брус KVH C24' },
  width: w,
  height: h,
  stock: [5000, 6000, 8000, 10_000, 13_000], // 13 m is the maker's limit; the shorter ones are typical
  basis: 'standard',
  source: KVH,
});

const c24 = (h: number): StickMaterial => ({
  id: `eu-c24-45x${h}`,
  kind: 'stick',
  label: { en: 'Planed C24', ru: 'Строганая доска C24' },
  width: 45,
  height: h,
  stock: [3000, 3600, 4200, 4800, 5400],
  basis: 'standard',
  source: HOLMEN,
});

const batten = (w: number, h: number): StickMaterial => ({
  id: `eu-batten-${w}x${h}`,
  kind: 'stick',
  label: { en: 'Roof batten S10', ru: 'Рейка кровельная S10' },
  width: w,
  height: h,
  stock: [2500, 4000, 5000],
  basis: 'standard',
  source: 'Hornbach S10',
});

const osb = (t: number): Material => ({
  id: `eu-osb-${t}`,
  kind: 'sheet',
  label: { en: 'OSB/3', ru: 'ОСП-3 (OSB/3)' },
  length: 2500,
  width: 1250,
  thickness: t,
  basis: 'standard',
  source: 'Kronospan OSB 3',
});

const wool = (t: number): Material => ({
  id: `eu-wool-${t}`,
  kind: 'slab',
  label: { en: 'Mineral wool slab', ru: 'Минвата, плита' },
  length: 1200,
  width: 600,
  thickness: t,
  basis: 'typical',
});

export const eu: StandardSizes = {
  id: 'eu',
  name: { en: 'Europe (KVH, C24)', ru: 'Европа (KVH, C24)' },
  grade: { en: 'C24', ru: 'C24' },
  units: 'mm',
  currency: '€',
  priceUnit: 'm',
  materials: [
    c24(95),
    c24(120),
    c24(145),
    c24(170),
    c24(195),
    c24(220),
    kvh(60, 120),
    kvh(60, 160),
    kvh(60, 200),
    kvh(80, 160),
    kvh(80, 200),
    kvh(100, 100),
    kvh(100, 200),
    kvh(120, 120),
    kvh(120, 200),
    kvh(140, 140),
    batten(30, 50),
    batten(40, 60),
    {
      id: 'eu-fascia-25x150',
      kind: 'stick',
      label: { en: 'Sawn board', ru: 'Доска обрезная' },
      width: 25,
      height: 150,
      stock: [3000, 4000, 5000],
      basis: 'typical',
    },
    osb(12),
    osb(15),
    osb(18),
    osb(22),
    {
      id: 'eu-t35',
      kind: 'cover',
      label: { en: 'Trapezoidal sheet 35/207, cover 1035', ru: 'Профлист 35/207, полезная ширина 1035' },
      coverWidth: 1035,
      thickness: 35,
      maxLength: 12_000,
      basis: 'typical',
    },
    {
      id: 'eu-membrane',
      kind: 'roll',
      label: { en: 'Roofing underlay 1.5×50 m', ru: 'Мембрана подкровельная 1,5×50 м' },
      area: 75,
      unit: 'roll',
      thickness: 1,
      basis: 'typical',
    },
    wool(100),
    wool(145),
    wool(160),
    wool(200),
    wool(220),
    ...EU_STEEL,
    ...ALL_PILES,
    ...SHELL_MATERIALS.eu,
    ...DECK_BOARDS.eu,
    ...PADS.eu,
  ],
  shell: SHELL_DEFAULTS.eu,
  defaults: {
    rafter: 'eu-kvh-60x200',
    beam: 'eu-kvh-120x200',
    post: 'eu-kvh-120x120',
    counterBatten: 'eu-batten-30x50',
    batten: 'eu-batten-40x60',
    fascia: 'eu-fascia-25x150',
    covering: 'eu-t35',
    sheathing: 'eu-osb-12',
    membrane: 'eu-membrane',
    insulation: 'eu-wool-160',
    stud: 'eu-c24-45x145',
    plate: 'eu-c24-45x145',
    header: 'eu-c24-45x195',
    joist: 'eu-c24-45x220',
    pile: 'ru-pile-screw-108x4',
    rafterSpacing: 625,
    battenSpacing: 350,
    studSpacing: 625,
    joistSpacing: 625,
  },
};
