import { CONTAINER_WIDTH, CONTAINERS, type ContainerType } from '@buildkit/pile-field';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Box, Footprint } from '../model/model';

/** Outside heights, ISO 668: 2591 (8 ft 6 in) and 2896 (9 ft 6 in, high cube). */
export const CONTAINER_HEIGHTS = { standard: 2591, high: 2896 } as const;
export type ContainerHeight = keyof typeof CONTAINER_HEIGHTS;

/** A container as a box to build on; length and width are those of the pile field tool. */
export function containerBox(id: string, type: ContainerType, height: ContainerHeight, origin: Vec3): Box {
  return {
    id,
    kind: 'box',
    name: `${type}′`,
    origin,
    size: vec(CONTAINERS[type].length, CONTAINER_WIDTH, CONTAINER_HEIGHTS[height]),
  };
}

export const footprintOf = (b: Box): Footprint => ({
  origin: b.origin,
  length: b.size.x,
  width: b.size.y,
  top: b.origin.z + b.size.z,
});
