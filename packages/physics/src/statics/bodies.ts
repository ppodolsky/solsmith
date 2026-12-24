import type { Vec3 } from '@buildkit/geometry';
import type { Substance } from '../matter';

/**
 * What stands on the ground, as bodies that press on each other. What a body is to the others is
 * said by its `role`, and everything else follows from where it is.
 */

/**
 * Of a stick that is not upright. `bearer`: others may lie on it. `batten`: brings the load of a
 * surface to what is under it. `plate`: on studs it is the top of a wall. `ridge`: bears only when
 * something holds it. `wall`: the top of a wall of blocks or timbers. `other`: nothing rests on it.
 */
export type BarRole = 'bearer' | 'batten' | 'plate' | 'ridge' | 'wall' | 'other';
export type PostRole = 'post' | 'stud' | 'pile';

interface Stick {
  readonly id: string;
  readonly substance: Substance;
  /** mm, from end to end. */
  readonly length: number;
}

/** A stick that is not upright, seen from above: from its lower end `at` along `dir`. */
export interface Bar extends Stick {
  readonly role: BarRole;
  readonly at: Vec3;
  readonly dir: { readonly x: number; readonly y: number };
  readonly run: number;
  /** Rise per mm of run. */
  readonly slope: number;
  readonly cos: number;
  /** Across, and square to it upwards. */
  readonly width: number;
  readonly height: number;
  /** Lies on its side. */
  readonly turned: boolean;
}

export interface Post extends Stick {
  readonly role: PostRole;
  readonly head: Vec3;
  readonly foot: Vec3;
  readonly width: number;
  readonly depth: number;
  /** How wide what lies on its head is held, mm: the plate on a pile is wider than the pile. */
  readonly seat: number;
  readonly kg: number;
}

/** A box that bears along the edges of its top only, as a container does. */
export interface Block {
  readonly id: string;
  readonly min: Vec3;
  readonly max: Vec3;
  /** How wide its rail is, and how far in from the edge something may lie to be on it, mm. */
  readonly rail: { readonly width: number; readonly reach: number };
}

export interface Bodies {
  readonly bars: readonly Bar[];
  readonly posts: readonly Post[];
  readonly blocks: readonly Block[];
  /** Concrete that posts may stand on. */
  readonly slabs?: readonly Pick<Block, 'min' | 'max'>[];
  /**
   * Floors: level sticks may also hang on the side of others that they end at, those side by side
   * share what comes to them, and piles hold whatever is over their heads.
   */
  readonly floors?: {
    /** What lies on a foundation all along, by ids. */
    readonly strips: ReadonlySet<string>;
  };
  /** Level of the ground at a place, mm. */
  readonly ground: (x: number, y: number) => number;
}

/** Level of the middle of a bar, of its underside and of its top, `t` mm along it. */
export const axis = (b: Bar, t: number) => b.at.z + b.slope * t;
export const under = (b: Bar, t: number) => axis(b, t) - b.height / 2 / b.cos;
export const over = (b: Bar, t: number) => axis(b, t) + b.height / 2 / b.cos;

/** A place along a bar and off its centre line. */
export function locate(b: Bar, p: { readonly x: number; readonly y: number }): { t: number; off: number } {
  const [x, y] = [p.x - b.at.x, p.y - b.at.y];
  return { t: x * b.dir.x + y * b.dir.y, off: Math.abs(x * b.dir.y - y * b.dir.x) };
}
export const within = (t: number, b: Bar, by: number) => t > -by && t < b.run + by;

/** Where two bars cross in plan, along each of them; null for bars that run the same way. */
export function crossing(a: Bar, b: Bar): { readonly t: number; readonly s: number } | null {
  const cross = a.dir.x * b.dir.y - a.dir.y * b.dir.x;
  if (Math.abs(cross) < 0.1) return null;
  const [x, y] = [b.at.x - a.at.x, b.at.y - a.at.y];
  return { t: (x * b.dir.y - y * b.dir.x) / cross, s: (x * a.dir.y - y * a.dir.x) / cross };
}
export const isAlong = (a: Bar, b: Bar) => Math.abs(a.dir.x * b.dir.y - a.dir.y * b.dir.x) < 0.05;
