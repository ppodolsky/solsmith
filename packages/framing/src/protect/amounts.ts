import { PRACTICE, SP28, type CodeId } from '@buildkit/norms';
import { COATINGS, type CoatingId } from '@buildkit/physics';
import { cansOf } from '../materials/coatings';

/** Cans of one size. */
export interface Can {
  readonly litres: number;
  readonly count: number;
}
/** One product, for all it goes on. */
export interface CoatNeed {
  readonly id: CoatingId;
  readonly coats: number;
  /** m² that get it, and m³ that go on them, with what stays in cans and on brushes. */
  readonly area: number;
  readonly volume: number;
  /** m³ in the cans to buy. */
  readonly bought: number;
  readonly cans: readonly Can[];
}

/** mm of wet layer in all coats. A preservative goes by the code where it says how much. */
export function layerOf(id: CoatingId, code: CodeId, planed: boolean): number {
  const c = COATINGS[id].value;
  if (id === 'antiseptic' && code === 'ru') return (SP28.brushed.value.least * 1000) / c.density;
  return c.coats * (planed ? c.planed : c.sawn);
}

/** What has to be bought for so many mm on so many m². */
export function coatNeed(id: CoatingId, code: CodeId, area: number, layered: number): CoatNeed {
  const volume = (layered / 1000) * (1 + PRACTICE.spare.value);
  const cans = cansFor(volume * 1000, cansOf(id, code));
  const bought = cans.reduce((s, c) => s + c.litres * c.count, 0) / 1000;
  return { id, coats: COATINGS[id].value.coats, area, volume, bought, cans };
}

/** The cheapest cans that hold so many litres: a large one costs less by the litre, a full one leaves nothing over. */
export function cansFor(litres: number, sizes: readonly number[]): Can[] {
  const cost = (cans: readonly Can[]) => cans.reduce((s, c) => s + c.count * c.litres ** PRACTICE.canSize.value, 0);
  const best = (left: number, [size, ...smaller]: readonly number[]): Can[] => {
    if (left <= 1e-6 || size === undefined) return [];
    const over = Math.ceil(left / size - 1e-6);
    const full = Math.floor(left / size);
    const all = [{ litres: size, count: over }];
    if (!smaller.length) return all;
    const mixed = [...(full ? [{ litres: size, count: full }] : []), ...best(left - full * size, smaller)];
    return mixed.length && cost(mixed) < cost(all) ? mixed : all;
  };
  return best(
    litres,
    [...sizes].sort((a, b) => b - a),
  );
}
