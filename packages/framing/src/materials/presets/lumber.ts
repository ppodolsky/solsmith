import { FOOT, FT2, inches } from '@buildkit/geometry/units';
import type { Material, StickMaterial } from '../materials';

/**
 * Dimension lumber of the USA and Canada: one set of dressed sizes. Dry, minimum dressed:
 * American Softwood Lumber Standard PS 20-25, table 3 (timbers 5 in and thicker: ½ in off). The
 * Canadian Wood Council's "Sizes of dimension lumber" gives the same sizes for North America.
 */
export const LUMBER_SOURCE = 'PS 20-25, table 3';
/** By the nominal size, inches. */
const DRESSED: Readonly<Record<number, number>> = { 1: 0.75, 2: 1.5, 4: 3.5, 6: 5.5, 8: 7.25, 10: 9.25, 12: 11.25 };

const lumber = (t: number, w: number, feet: readonly number[] = [8, 10, 12, 14, 16]): StickMaterial => ({
  id: `na-${t}x${w}`,
  kind: 'stick',
  label: { en: 'Lumber', ru: 'Пиломатериал' },
  width: inches(DRESSED[t]!),
  height: inches(DRESSED[w]!),
  // PS 20 allows multiples of 1 or 2 ft (5.3.1); 8–16 ft is what yards usually carry
  stock: feet.map((f) => f * FOOT),
  nominal: { thickness: t, width: w },
  basis: 'standard',
  source: LUMBER_SOURCE,
});

export const LUMBER: readonly Material[] = [
  lumber(1, 4),
  lumber(1, 6),
  lumber(1, 8),
  lumber(2, 2, [8]),
  lumber(2, 4),
  lumber(2, 6),
  lumber(2, 8),
  lumber(2, 10),
  lumber(2, 12),
  lumber(4, 4),
  lumber(6, 6, [8, 10, 12, 16]),
];

/** Defaults both countries share: the sizes are the same, the sheets are not. */
export const LUMBER_DEFAULTS = {
  rafter: 'na-2x8',
  beam: 'na-6x6',
  post: 'na-6x6',
  counterBatten: 'na-2x2',
  batten: 'na-1x4',
  fascia: 'na-1x6',
  stud: 'na-2x6',
  plate: 'na-2x6',
  header: 'na-2x10',
  joist: 'na-2x10',
  pile: 'us-pile-helix-2.875x0.203',
  rafterSpacing: 2 * FOOT,
  battenSpacing: 2 * FOOT,
  studSpacing: inches(16),
  joistSpacing: inches(16),
} as const;

/** Roofing and insulation, by the names used on both sides of the border. */
export const NA_ROOFING: readonly Material[] = [
  {
    id: 'na-metal-36',
    kind: 'cover',
    label: { en: 'Metal roof panel, 36" cover', ru: 'Металлический лист, полезная ширина 36"' },
    coverWidth: inches(36),
    thickness: inches(0.75),
    maxLength: 40 * FOOT,
    basis: 'typical',
  },
  {
    id: 'na-shingles',
    kind: 'roll',
    label: { en: 'Asphalt shingles, 1/3 square bundle', ru: 'Гибкая черепица, пачка 1/3 square' },
    area: 33.3 * FT2,
    unit: 'pack',
    thickness: 6,
    basis: 'standard',
    source: 'Manufacturer sheet: 33.3 sq ft per bundle',
  },
  {
    id: 'na-underlayment',
    kind: 'roll',
    label: { en: 'Synthetic underlayment 4×250 ft', ru: 'Подкладочный ковёр 4×250 футов' },
    area: 1000 * FT2,
    unit: 'roll',
    thickness: 1,
    basis: 'standard',
    source: 'Manufacturer sheet: 1000 sq ft per roll',
  },
  batt('na-batt-r19', 'R-19, 24" o.c.', 23, 6.25),
  batt('na-batt-r13', 'R-13, 16" o.c.', 15, 3.5),
  batt('na-batt-r20', 'R-20, 16" o.c.', 15, 5.5),
  // made denser for joists and rafters of 2x10
  batt('na-batt-r30c', 'R-30C, 16" o.c.', 15.5, 8.25),
];

/** Width and thickness in inches; 4 ft long. */
function batt(id: string, name: string, w: number, t: number): Material {
  return {
    id,
    kind: 'slab',
    label: { en: `Batt ${name}`, ru: `Утеплитель ${name}` },
    sized: true,
    length: 4 * FOOT,
    width: inches(w),
    thickness: inches(t),
    basis: 'typical',
  };
}
