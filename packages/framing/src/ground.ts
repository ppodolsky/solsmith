import { groundUnder, LEVEL_GROUND, type Ground, type Land } from '@buildkit/terrain';
import type { FramingModel } from './model';

const known = new WeakMap<Land, Ground>();

/** The ground a model stands on: its land, or level 0 everywhere. */
export function groundOf(model: Pick<FramingModel, 'land'>): Ground {
  const { land } = model;
  if (!land) return LEVEL_GROUND;
  const ground = known.get(land) ?? groundUnder(land);
  known.set(land, ground);
  return ground;
}
