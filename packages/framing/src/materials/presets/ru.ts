import type { Material, StickMaterial } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { RU_PILES } from './piles';
import { RU_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * Russia. Sections: GOST 24454-80, table (softwood sawn timber, sizes at 20 % moisture).
 * The standard allows lengths of 1.0–6.5 m in 0.25 m steps (cl. 6); 3, 4 and 6 m are what
 * merchants usually carry — that choice is typical, not from the standard.
 */
const GOST = 'GOST 24454-80';
const STOCK = [3000, 4000, 6000] as const;

const sticks = (label: { en: string; ru: string }, sections: readonly (readonly [number, number])[]): StickMaterial[] =>
  sections.map(([w, h]) => ({
    id: `ru-${w}x${h}`,
    kind: 'stick',
    label,
    width: w,
    height: h,
    stock: STOCK,
    basis: 'standard',
    source: GOST,
  }));

const board = { en: 'Board', ru: 'Доска' };
const beam = { en: 'Beam', ru: 'Брус' };

/** Profiled sheet, GOST 24045-2016: the number after the dash is the cover width. */
const deck = (id: string, name: string, coverWidth: number, height: number): Material => ({
  id,
  kind: 'cover',
  label: { en: `Profiled steel sheet ${name}`, ru: `Профнастил ${name}` },
  coverWidth,
  thickness: height,
  maxLength: 12_000, // typical for a site delivery; ask the mill
  basis: 'standard',
  source: 'GOST 24045-2016',
});

const osb = (t: number): Material => ({
  id: `ru-osb-${t}`,
  kind: 'sheet',
  label: { en: 'OSB-3', ru: 'ОСП-3 (OSB-3)' },
  length: 2500,
  width: 1250,
  thickness: t,
  basis: 'standard',
  source: 'Kronospan OSB 3',
});

const wool = (t: number): Material => ({
  id: `ru-wool-${t}`,
  kind: 'slab',
  label: { en: 'Mineral wool slab', ru: 'Минвата, плита' },
  length: 1200,
  width: 600,
  thickness: t,
  basis: 'typical',
});

export const ru: StandardSizes = {
  id: 'ru',
  name: { en: 'Russia (GOST)', ru: 'Россия (ГОСТ)' },
  grade: { en: '2', ru: '2' },
  units: 'mm',
  currency: '₽',
  priceUnit: 'm3',
  materials: [
    ...sticks(board, [
      [25, 100],
      [25, 150],
      [32, 100],
      [40, 100],
      [40, 150],
      [50, 100],
      [50, 150],
      [50, 200],
      [50, 250],
    ]),
    {
      id: 'ru-50x50',
      kind: 'stick',
      label: { en: 'Batten', ru: 'Брусок' },
      width: 50,
      height: 50,
      stock: [3000, 6000],
      basis: 'typical', // sold everywhere, but 50×50 is not in the GOST 24454 table
    },
    ...sticks(beam, [
      [100, 100],
      [100, 150],
      [100, 200],
      [150, 150],
      [150, 200],
      [200, 200],
    ]),
    osb(9),
    osb(12),
    osb(15),
    osb(18),
    osb(22),
    {
      id: 'ru-ply-18',
      kind: 'sheet',
      label: { en: 'Plywood', ru: 'Фанера ФСФ' },
      stuff: 'plywood',
      length: 2440,
      width: 1220,
      thickness: 18,
      basis: 'typical',
    },
    deck('ru-c10', 'С10-1000', 1000, 10),
    deck('ru-c18', 'С18-1000', 1000, 18),
    deck('ru-c21', 'С21-1000', 1000, 21),
    deck('ru-hc35', 'НС35-1000', 1000, 35),
    deck('ru-hc44', 'НС44-1000', 1000, 44),
    {
      id: 'ru-metal-tile',
      kind: 'cover',
      label: { en: 'Metal tile, cover 1100', ru: 'Металлочерепица, полезная ширина 1100' },
      coverWidth: 1100,
      thickness: 25,
      maxLength: 6000,
      basis: 'typical',
    },
    {
      id: 'ru-membrane',
      kind: 'roll',
      label: { en: 'Underlay membrane 1.5×50 m', ru: 'Мембрана подкровельная 1,5×50 м' },
      area: 75,
      unit: 'roll',
      thickness: 1,
      basis: 'typical',
    },
    wool(50),
    wool(100),
    wool(150),
    ...RU_STEEL,
    ...RU_PILES,
    ...SHELL_MATERIALS.ru,
    ...DECK_BOARDS.ru,
    ...PADS.ru,
  ],
  shell: SHELL_DEFAULTS.ru,
  defaults: {
    rafter: 'ru-50x200',
    beam: 'ru-150x150',
    post: 'ru-150x150',
    counterBatten: 'ru-50x50',
    batten: 'ru-25x100',
    fascia: 'ru-25x150',
    covering: 'ru-c21',
    sheathing: 'ru-osb-12',
    membrane: 'ru-membrane',
    insulation: 'ru-wool-150',
    stud: 'ru-50x150',
    plate: 'ru-50x150',
    header: 'ru-50x200',
    joist: 'ru-50x200',
    pile: 'ru-pile-screw-108x4',
    rafterSpacing: 600,
    battenSpacing: 350,
    studSpacing: 600,
    joistSpacing: 600,
  },
};
