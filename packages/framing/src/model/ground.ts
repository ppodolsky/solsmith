import { groundUnder, naturalGround, LEVEL_GROUND, type Ground, type Land } from '@buildkit/terrain';
import type { FramingModel } from './model';

const known = new WeakMap<Land, Ground>();
const knownFirm = new WeakMap<Land, Ground>();

/** The ground a model stands on: its land, or level 0 everywhere. */
export function groundOf(model: Pick<FramingModel, 'land'>): Ground {
  const { land } = model;
  if (!land) return LEVEL_GROUND;
  const ground = known.get(land) ?? groundUnder(land);
  known.set(land, ground);
  return ground;
}

/** The soil that can carry a pile: fresh fill of a level place cannot, so there it starts at the land as surveyed. */
export function firmGroundOf(model: Pick<FramingModel, 'land'>): Ground {
  const { land } = model;
  if (!land?.pad) return groundOf(model);
  const [made, natural] = [groundOf(model), naturalGround(land)];
  const firm = knownFirm.get(land) ?? ((x: number, y: number) => Math.min(made(x, y), natural(x, y)));
  knownFirm.set(land, firm);
  return firm;
}
