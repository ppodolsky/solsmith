import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import { Builder, SpecError, type Generated } from './builder';
import { poseAt, putAt, type PlacedAs } from './place';

/** Pipes in the ground that a heat pump takes its heat from: deep holes, or a field of pipe a little below the frost. */
export const LOOP_KINDS = ['holes', 'field'] as const;
export type LoopKind = (typeof LOOP_KINDS)[number];

export interface LoopSpec {
  readonly kind: LoopKind;
  readonly pipe: string;
  /** Level ground at its near left corner. */
  readonly origin: Vec3;
  readonly place?: PlacedAs;
  readonly holes: number;
  /** mm, each. */
  readonly deep: number;
  readonly apart: number;
  /** Of the field, mm. */
  readonly length: number;
  readonly width: number;
  readonly step: number;
  /** Pipes lie so far under the ground, also those that join holes. */
  readonly depth: number;
}

const LEGS = 80; // mm between the two pipes of a U

export function generateLoop(s: LoopSpec, find: (id: string) => Material | undefined, group: string, name: string): Generated {
  return putAt(loopAsMade(s, find, group, name), s.origin, poseAt(s.origin, s.place), find);
}

function loopAsMade(s: LoopSpec, find: (id: string) => Material | undefined, group: string, name: string): Generated {
  const pipe = find(s.pipe);
  if (pipe?.kind !== 'stick') throw new SpecError('needsStick');
  if (!(s.depth >= 300 && s.depth <= 5000)) throw new SpecError('loop');
  const b = new Builder(group);
  const { x, y, z } = s.origin;
  const level = z - s.depth;
  if (s.kind === 'holes') {
    if (!(Number.isInteger(s.holes) && s.holes >= 1 && s.holes <= 60)) throw new SpecError('loop');
    if (!(s.deep >= 10_000 && s.deep <= 300_000 && s.apart >= 3000)) throw new SpecError('loop');
    const side = Math.ceil(Math.sqrt(s.holes));
    const spots = Array.from({ length: s.holes }, (_, i) => vec(x + (i % side) * s.apart, y + Math.floor(i / side) * s.apart, level));
    spots.forEach((p, i) => {
      for (const dx of [-LEGS / 2, LEGS / 2]) b.stick('probe', pipe, vec(p.x + dx, p.y, level), vec(p.x + dx, p.y, z - s.deep));
      // flow and return come together at the first hole
      const back = i % side ? spots[i - 1] : spots[i - side];
      if (back) for (const dz of [0, 200]) b.stick('pipe', pipe, vec(back.x, back.y, level - dz), vec(p.x, p.y, level - dz));
    });
    return b.done({ name });
  }
  if (!(s.length >= 2000 && s.width >= 1000 && s.step >= 300 && s.length <= 200_000 && s.width <= 200_000)) throw new SpecError('loop');
  const runs = Math.floor(s.width / s.step) + 1;
  for (let i = 0; i < runs; i++) {
    const at = y + i * s.step;
    b.stick('pipe', pipe, vec(x, at, level), vec(x + s.length, at, level));
    if (i) b.stick('pipe', pipe, vec(i % 2 ? x + s.length : x, at - s.step, level), vec(i % 2 ? x + s.length : x, at, level));
  }
  return b.done({ name });
}
