import type { Cutouts } from '../joints/cutout';
import type { Material } from '../materials/materials';
import type { FramingModel } from '../model/model';

const NONE: Cutouts = new Map();

/**
 * What the joints of a model ask to be sawn out of its sticks, besides the notches those have by
 * themselves. Nothing yet: this is the one place where joints are to be asked, and bodies, the cutting
 * map, the guide and scripts all come here.
 */
export function askedByJoints(_model: Pick<FramingModel, 'items' | 'joints'>, _find: (id: string) => Material | undefined): Cutouts {
  return NONE;
}
