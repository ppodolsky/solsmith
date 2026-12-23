import type { PileSpec, StickMaterial } from '../materials';

/** Piles. A pile is ordered whole, by the length made that is long enough. */
const pile = (
  m: Pick<StickMaterial, 'id' | 'label' | 'width' | 'height' | 'stock' | 'source'> & Partial<StickMaterial> & { pile: PileSpec },
): StickMaterial => ({ kind: 'stick', basis: 'standard', ...m });

const metres = (from: number, to: number, step = 1): number[] =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Math.round((from + i * step) * 1000));

/**
 * Driven, solid square, ordinary reinforcement: GOST 19804-2021, table 1, type С. The length is
 * that of the shaft without the point; whole metres are the usual steps.
 */
const driven = (side: number, from: number, to: number): StickMaterial =>
  pile({
    id: `ru-pile-c${side / 10}`,
    label: { en: `Driven concrete pile С${side / 10}`, ru: `Свая забивная железобетонная С${side / 10}` },
    width: side,
    height: side,
    substance: 'concrete',
    stock: metres(from, to),
    source: 'GOST 19804-2021, table 1',
    pile: { tip: 'point' },
  });

/**
 * Screw piles with one welded blade and a cast or welded point: TU 5264-001-30702337-2012, shafts
 * and blade thickness. Blade diameters are the makers' usual ones; the pitch is only drawn.
 */
const screw = (d: number, wall: number, blade: number, thickness: number): StickMaterial =>
  pile({
    id: `ru-pile-screw-${d}x${wall}`,
    label: { en: `Screw pile, blade ${blade}, shaft`, ru: `Свая винтовая СВС, лопасть ${blade}, ствол` },
    width: d,
    height: d,
    profile: { shape: 'pipe', wall },
    substance: 'steel',
    stock: [...metres(1.5, 6, 0.5), ...metres(7, 12)],
    source: 'TU 5264-001-30702337-2012',
    pile: { tip: 'cone', helix: { diameter: blade, thickness, pitch: 60 } },
  });

export const RU_PILES: readonly StickMaterial[] = [
  screw(57, 3.5, 150, 4),
  screw(76, 3.5, 250, 4),
  screw(89, 3.5, 250, 4),
  screw(108, 4, 300, 5),
  screw(133, 4, 350, 6),
  screw(159, 5, 400, 6),
  driven(300, 3, 12),
  driven(350, 4, 16),
  driven(400, 4, 18),
];

const FT = 304.8;
const mm = (inch: number) => Math.round(inch * 254) / 10;
const feet = (list: readonly number[]) => list.map((f) => f * FT);

/**
 * Helical piles: shafts and helices of ICC-ES ESR-3750, 3 in pitch. Leads of 5, 7 and 10 ft are
 * made longer with extensions of 3, 5, 7 and 10 ft; a line gives the whole length.
 */
const helical = (od: number, name: string, wall: number, helix: number, thickness: number): StickMaterial =>
  pile({
    id: `us-pile-helix-${od}x${wall}`,
    label: { en: `Helical pile ${name}" × ${wall}", helix ${helix}"`, ru: `Свая винтовая ${name}" × ${wall}", лопасть ${helix}"` },
    sized: true,
    width: mm(od),
    height: mm(od),
    profile: { shape: 'pipe', wall: Math.round(wall * 2540) / 100 },
    substance: 'steel',
    stock: feet([5, 7, 10, 12, 14, 15, 17, 20, 25, 30]),
    source: 'ICC-ES ESR-3750',
    pile: { tip: 'cone', helix: { diameter: mm(helix), thickness: mm(thickness), pitch: 76.2 } },
  });

/** Steel H-piles, ASTM A6 sizes: lb/ft, depth, flange, web, flange thickness, inches. */
const hp = (name: string, lb: number, d: number, bf: number, web: number, flange: number): StickMaterial =>
  pile({
    id: `us-pile-${name.toLowerCase().replace('×', 'x')}`,
    label: { en: `Steel H-pile ${name}`, ru: `Свая стальная двутавровая ${name}` },
    sized: true,
    width: mm(bf),
    height: mm(d),
    profile: { shape: 'beam', web: Math.round(web * 2540) / 100, flange: Math.round(flange * 2540) / 100 },
    substance: 'steel',
    mass: Math.round(((lb * 0.45359237) / 0.3048) * 100) / 100,
    stock: feet([20, 30, 40, 50, 60]),
    source: 'ASTM A6, HP shapes',
    pile: { tip: 'open' },
  });

/** Precast prestressed square piles: PCI Design Handbook sizes, lb/ft. */
const precast = (side: number, lb: number): StickMaterial =>
  pile({
    id: `us-pile-precast-${side}`,
    label: { en: `Precast concrete pile ${side}×${side}"`, ru: `Свая железобетонная ${side}×${side}"` },
    sized: true,
    width: mm(side),
    height: mm(side),
    substance: 'concrete',
    mass: Math.round(((lb * 0.45359237) / 0.3048) * 100) / 100,
    stock: feet([20, 30, 40, 50, 60]),
    source: 'PCI Design Handbook, square prestressed piles',
    pile: { tip: 'open' },
  });

export const US_PILES: readonly StickMaterial[] = [
  helical(2.875, '2 7/8', 0.203, 10, 0.375),
  helical(2.875, '2 7/8', 0.276, 12, 0.375),
  helical(3.5, '3 1/2', 0.216, 12, 0.5),
  helical(3.5, '3 1/2', 0.3, 14, 0.5),
  hp('HP8×36', 36, 8.02, 8.16, 0.445, 0.445),
  hp('HP10×42', 42, 9.7, 10.1, 0.415, 0.42),
  hp('HP10×57', 57, 9.99, 10.2, 0.565, 0.565),
  hp('HP12×53', 53, 11.8, 12, 0.435, 0.435),
  hp('HP12×74', 74, 12.1, 12.2, 0.605, 0.61),
  hp('HP14×73', 73, 13.6, 14.6, 0.505, 0.505),
  hp('HP14×89', 89, 13.8, 14.7, 0.615, 0.615),
  precast(12, 150),
  precast(14, 204),
  precast(16, 267),
  precast(18, 338),
];

/** Everywhere else both lists are on offer. */
export const ALL_PILES: readonly StickMaterial[] = [...RU_PILES, ...US_PILES];
