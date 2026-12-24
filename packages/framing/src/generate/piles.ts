import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Material } from '../materials/materials';
import { Builder, SpecError, type Generated } from './builder';
import { poseAt, putAt, type PlacedAs } from './place';
import { drivePile, type PileUnder } from './fixings';

export interface PileFieldSpec extends PileUnder {
  /** Head of the first pile. */
  readonly origin: Vec3;
  readonly place?: PlacedAs;
  readonly columns: number;
  readonly rows: number;
  /** Between centres, mm. */
  readonly stepX: number;
  readonly stepY: number;
}

/** Piles in rows, their heads level. */
export function generatePiles(s: PileFieldSpec, find: (id: string) => Material | undefined, group: string, name: string): Generated {
  return putAt(pilesAsMade(s, find, group, name), s.origin, poseAt(s.origin, s.place), find);
}

function pilesAsMade(s: PileFieldSpec, find: (id: string) => Material | undefined, group: string, name: string): Generated {
  const material = find(s.material);
  if (material?.kind !== 'stick') throw new SpecError('needsPile');
  const whole = (n: number) => Number.isInteger(n) && n >= 1 && n <= 100;
  if (!whole(s.columns) || !whole(s.rows) || s.columns * s.rows > 500) throw new SpecError('pileCount');
  if ((s.columns > 1 && !(s.stepX >= 100)) || (s.rows > 1 && !(s.stepY >= 100))) throw new SpecError('spacing');
  const b = new Builder(group);
  for (let j = 0; j < s.rows; j++)
    for (let i = 0; i < s.columns; i++) drivePile(b, s, material, vec(s.origin.x + i * s.stepX, s.origin.y + j * s.stepY, s.origin.z));
  return b.done({ name });
}
