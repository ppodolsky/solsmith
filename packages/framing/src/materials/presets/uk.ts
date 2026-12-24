import type { Material, StickMaterial } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { ALL_PILES } from './piles';
import { UK_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * United Kingdom. C24 sawn treated carcassing: the range of a merchant (WEL BM, 47×50 to 47×225);
 * regularised timber sold under the same names finishes a few millimetres smaller. OSB 3: Metsä
 * Wood UK, "Structural grade OSB", range and sizes. The rest is typical.
 */
const LENGTHS = [2400, 3000, 3600, 4200, 4800, 6000];

const carcassing = (h: number): StickMaterial => ({
  id: `uk-47x${h}`,
  kind: 'stick',
  label: { en: 'Carcassing C24', ru: 'Доска C24' },
  width: 47,
  height: h,
  stock: LENGTHS,
  basis: 'standard',
  source: 'Merchant range (WEL BM), C24 sawn treated',
});

const typical = (id: string, en: string, ru: string, w: number, h: number, stock: readonly number[] = LENGTHS): StickMaterial => ({
  id,
  kind: 'stick',
  label: { en, ru },
  width: w,
  height: h,
  stock,
  basis: 'typical',
});

const osb = (l: number, w: number, t: number): Material => ({
  id: `uk-osb-${t}`,
  kind: 'sheet',
  label: { en: 'OSB 3', ru: 'ОСП-3 (OSB 3)' },
  length: l,
  width: w,
  thickness: t,
  basis: 'standard',
  source: 'Metsä Wood UK, Structural grade OSB',
});

const wool = (t: number): Material => ({
  id: `uk-wool-${t}`,
  kind: 'slab',
  label: { en: 'Mineral wool slab', ru: 'Минвата, плита' },
  length: 1200,
  width: 600,
  thickness: t,
  basis: 'typical',
});

export const uk: StandardSizes = {
  id: 'uk',
  name: { en: 'United Kingdom', ru: 'Великобритания' },
  grade: { en: 'C24', ru: 'C24' },
  units: 'mm',
  currency: '£',
  priceUnit: 'pcs',
  materials: [
    ...[50, 75, 100, 125, 150, 175, 200, 225].map(carcassing),
    typical('uk-cls-38x89', 'CLS stud', 'Стойка CLS', 38, 89, [2400, 3000, 3600, 4200, 4800]),
    typical('uk-cls-38x140', 'CLS stud', 'Стойка CLS', 38, 140, [2400, 3000, 3600, 4200, 4800]),
    typical('uk-100x100', 'Post', 'Столб', 100, 100, [2400, 3000, 3600]),
    typical('uk-150x150', 'Post', 'Столб', 150, 150, [2400, 3000, 3600, 4800]),
    typical('uk-batten-25x50', 'Roofing batten', 'Рейка кровельная', 25, 50, [3600, 4200, 4800]),
    typical('uk-fascia-22x150', 'Sawn board', 'Доска обрезная', 22, 150),
    osb(2400, 1200, 9),
    osb(2440, 1220, 11),
    osb(2440, 1220, 18),
    {
      id: 'uk-box-1000',
      kind: 'cover',
      label: { en: 'Box profile sheet 32/1000', ru: 'Профлист 32/1000' },
      coverWidth: 1000,
      thickness: 32,
      maxLength: 12_000,
      basis: 'typical',
    },
    {
      id: 'uk-membrane',
      kind: 'roll',
      label: { en: 'Breather membrane 1.5×50 m', ru: 'Мембрана 1,5×50 м' },
      area: 75,
      unit: 'roll',
      thickness: 1,
      basis: 'typical',
    },
    wool(100),
    wool(140),
    wool(150),
    wool(200),
    ...UK_STEEL,
    ...ALL_PILES,
    ...SHELL_MATERIALS.uk,
    ...DECK_BOARDS.uk,
    ...PADS.uk,
  ],
  shell: SHELL_DEFAULTS.uk,
  defaults: {
    rafter: 'uk-47x150',
    beam: 'uk-47x225',
    post: 'uk-100x100',
    counterBatten: 'uk-batten-25x50',
    batten: 'uk-batten-25x50',
    fascia: 'uk-fascia-22x150',
    covering: 'uk-box-1000',
    sheathing: 'uk-osb-11',
    membrane: 'uk-membrane',
    insulation: 'uk-wool-140',
    stud: 'uk-47x150',
    plate: 'uk-47x150',
    header: 'uk-47x200',
    joist: 'uk-47x200',
    pile: 'ru-pile-screw-108x4',
    rafterSpacing: 600,
    battenSpacing: 345,
    studSpacing: 600,
    joistSpacing: 400,
  },
};
