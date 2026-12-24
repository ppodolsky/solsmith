import { inches } from '@buildkit/geometry/units';
import type { StickMaterial } from '../materials';
import type { BuiltInId } from './types';

/**
 * Concrete slabs that a low deck stands on: one or a few on top of each other, on a bed of rammed
 * gravel. They are drawn as piles that do not go into the ground, and are bought by the piece.
 */
const slab = (id: string, name: string, [side, thick]: readonly [number, number]): StickMaterial => ({
  kind: 'stick',
  basis: 'typical',
  id,
  label: { en: `Concrete slab ${name}`, ru: `Плитка бетонная ${name}` },
  sized: true,
  width: side,
  height: side,
  substance: 'concrete',
  stock: [thick],
  pile: { tip: 'flat' },
});
const metric = (region: string, side: number, thick: number) =>
  slab(`${region}-pad-${side}x${thick}`, `${side}×${side}×${thick}`, [side, thick]);
const imperial = (region: string, side: number, thick: number, name: string) =>
  slab(`${region}-pad-${side}`, `${side}×${side}×${name}"`, [inches(side), inches(thick)]);

/** As shops of each country sell them, the smaller first. */
export const PADS: Readonly<Record<BuiltInId, readonly StickMaterial[]>> = {
  ru: [metric('ru', 400, 50), metric('ru', 500, 50)],
  eu: [metric('eu', 400, 40), metric('eu', 500, 50)],
  uk: [metric('uk', 450, 50), metric('uk', 600, 50)],
  us: [imperial('us', 16, 1.75, '1 3/4'), imperial('us', 24, 1.75, '1 3/4')],
  ca: [imperial('ca', 16, 2, '2'), imperial('ca', 24, 2, '2')],
  au: [metric('au', 400, 40), metric('au', 500, 50)],
};
export const usualPad = (region: BuiltInId): string => PADS[region][0]!.id;
