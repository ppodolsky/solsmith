import type { Flat } from '@buildkit/geometry';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Field } from './region';

/** Between the axes of a part (along its boards, and across them from where they begin) and those of the terrace. */
export interface Axes {
  readonly length: number;
  readonly width: number;
  at: (u: number, v: number, z: number) => Vec3;
  back: (p: Flat) => Flat;
  /** Directions of `u` and `v`. */
  readonly u: Vec3;
  readonly v: Vec3;
}
export function axesOf({ rect: r, along, from }: Field): Axes {
  const isX = along === 'x';
  const [u0, v0, v1] = isX ? [r.x0, r.y0, r.y1] : [r.y0, r.x0, r.x1];
  const across = (v: number) => (from === 'low' ? v0 + v : v1 - v);
  const sign = from === 'low' ? 1 : -1;
  return {
    length: isX ? r.x1 - r.x0 : r.y1 - r.y0,
    width: v1 - v0,
    at: (u, v, z) => (isX ? vec(u0 + u, across(v), z) : vec(across(v), u0 + u, z)),
    back: ([x, y]) => {
      const [a, b] = isX ? [x, y] : [y, x];
      return [a - u0, sign * (b - (sign > 0 ? v0 : v1))];
    },
    u: isX ? vec(1, 0, 0) : vec(0, 1, 0),
    v: isX ? vec(0, sign, 0) : vec(sign, 0, 0),
  };
}
