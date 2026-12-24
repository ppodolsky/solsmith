import type { Material, StickMaterial } from '../materials';
import { DECK_BOARDS } from './decking';
import { PADS } from './pads';
import { ALL_PILES } from './piles';
import { AU_STEEL } from './steel';
import { SHELL_DEFAULTS, SHELL_MATERIALS } from './shell';
import type { StandardSizes } from './types';

/**
 * Australia. MGP10 framing pine: Carter Holt Harvey, Laserframe product guide (09/2016), table 2 —
 * lengths in 0.3 m steps; 240×45 and 290×45 are F5 there. Structural plywood: EWPAA specification
 * guide, "Standard available dimensions of structural plywood". The rest is typical.
 */
const steps = (from: number): number[] => Array.from({ length: Math.round((6000 - from) / 300) + 1 }, (_, i) => from + i * 300);

const pine = (h: number, w: number, from = 2400, grade = 'MGP10'): StickMaterial => ({
  id: `au-${h}x${w}`,
  kind: 'stick',
  label: { en: `Pine ${grade}`, ru: `Сосна ${grade}` },
  width: w,
  height: h,
  stock: steps(from),
  basis: 'standard',
  source: 'Laserframe product guide 09/2016, table 2',
});

const ply = (t: number): Material => ({
  id: `au-ply-${t}`,
  kind: 'sheet',
  label: { en: 'Structural plywood', ru: 'Фанера конструкционная' },
  stuff: 'plywood',
  length: 2400,
  width: 1200,
  thickness: t,
  basis: 'standard',
  source: 'EWPAA specification guide',
});

const batt = (t: number, w: number): Material => ({
  id: `au-batt-${w}-${t}`,
  kind: 'slab',
  label: { en: 'Insulation batt', ru: 'Утеплитель, плита' },
  length: 1160,
  width: w,
  thickness: t,
  basis: 'typical',
});

export const au: StandardSizes = {
  id: 'au',
  name: { en: 'Australia', ru: 'Австралия' },
  grade: { en: 'MGP10', ru: 'MGP10' },
  units: 'mm',
  currency: 'A$',
  priceUnit: 'm',
  materials: [
    pine(70, 35),
    pine(70, 45),
    pine(90, 35),
    pine(90, 45),
    pine(120, 35),
    pine(140, 35),
    pine(140, 45),
    pine(190, 45),
    pine(240, 45, 3600, 'F5'),
    pine(290, 45, 3600, 'F5'),
    {
      id: 'au-90x90',
      kind: 'stick',
      label: { en: 'Treated pine post', ru: 'Столб, пропитанная сосна' },
      width: 90,
      height: 90,
      stock: [2400, 2700, 3000, 3600, 4200, 4800, 6000],
      basis: 'typical',
    },
    ply(7),
    ply(9),
    ply(12),
    ply(15),
    ply(17),
    ply(19),
    {
      id: 'au-corrugated',
      kind: 'cover',
      label: { en: 'Corrugated steel, cover 762', ru: 'Волнистый стальной лист, полезная ширина 762' },
      coverWidth: 762,
      thickness: 16,
      maxLength: 12_000,
      basis: 'typical',
    },
    {
      id: 'au-sarking',
      kind: 'roll',
      label: { en: 'Sarking 1.35×30 m', ru: 'Подкровельная плёнка 1,35×30 м' },
      area: 40.5,
      unit: 'roll',
      thickness: 1,
      basis: 'typical',
    },
    batt(90, 430),
    batt(140, 580),
    ...AU_STEEL,
    ...ALL_PILES,
    ...SHELL_MATERIALS.au,
    ...DECK_BOARDS.au,
    ...PADS.au,
  ],
  shell: SHELL_DEFAULTS.au,
  defaults: {
    rafter: 'au-190x45',
    beam: 'au-240x45',
    post: 'au-90x90',
    counterBatten: null,
    batten: 'au-70x35',
    fascia: null,
    covering: 'au-corrugated',
    sheathing: 'au-ply-7',
    membrane: 'au-sarking',
    insulation: 'au-batt-430-90',
    stud: 'au-90x45',
    plate: 'au-90x45',
    header: 'au-190x45',
    joist: 'au-190x45',
    pile: 'ru-pile-screw-108x4',
    rafterSpacing: 600,
    battenSpacing: 900,
    studSpacing: 450,
    joistSpacing: 450,
  },
};
