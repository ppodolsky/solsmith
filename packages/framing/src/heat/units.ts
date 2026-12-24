import { windowHeat, type WindowHeat } from '@buildkit/physics';
import type { Unit } from './envelope';

/** What a window or a door of this size lets through; of one whose parts nobody has said, what is declared. */
export function unitHeat(x: Pick<Unit, 'material' | 'width' | 'height'>): Pick<WindowHeat, 'u' | 'g'> & Partial<WindowHeat> {
  const { build, u, g } = x.material;
  return build ? windowHeat(build, x.width, x.height) : { u, g };
}
/** m round it. */
export const seamOf = (x: Pick<Unit, 'width' | 'height'>): number => (2 * (x.width + x.height)) / 1000;
