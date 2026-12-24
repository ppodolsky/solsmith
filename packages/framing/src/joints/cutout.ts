import type { Flat } from '@buildkit/geometry';
import { RAD } from '@buildkit/geometry/vec3';
import { memberLength } from '../model/geometry';
import type { Member } from '../model/model';
import type { StickMaterial } from '../materials/materials';

/**
 * `notch`: room for something that is in the way; `seat`: a level place in a rafter to stand on what
 * bears it; `lap`: half of a stick, for another one to lie in it.
 */
export const CUTOUT_KINDS = ['notch', 'seat', 'lap'] as const;
export type CutoutKind = (typeof CUTOUT_KINDS)[number];

/**
 * A piece sawn out of a stick, all through it: what joints ask for and what the cutting map shows. The
 * ends of a stick are not among them: those are its `cutStart` and `cutEnd`.
 */
export interface Cutout {
  readonly kind: CutoutKind;
  /** The face it is marked on: the larger or the smaller one. */
  readonly face: 'wide' | 'narrow';
  /** What is taken away, on that face: mm along the stick from its start, and up from its middle line. */
  readonly outline: readonly Flat[];
  /** The joint that asks for it. */
  readonly joint?: string;
}

/** What joints ask for, by the stick it is sawn out of. */
export type Cutouts = ReadonlyMap<string, readonly Cutout[]>;

/** What a stick has sawn out of it by its own shape, whatever it is joined to. */
export function ownCutouts(m: Member, mat: StickMaterial): readonly Cutout[] {
  const [length, half] = [memberLength(m), mat.height / 2];
  // a notch at a slanted end goes on to its tip
  const [lean0, lean1] = [m.cutStart, m.cutEnd].map((cut) => half * Math.abs(Math.tan(cut * RAD))) as [number, number];
  return (m.notches ?? []).map(({ from, to, deep }): Cutout => {
    const [a, b] = [from <= 0 ? -lean0 : from, to >= length ? length + lean1 : to];
    const edge = Math.sign(deep) * half;
    return { kind: 'notch', face: 'wide', outline: [[a, edge], [b, edge], [b, edge - deep], [a, edge - deep]] }; // prettier-ignore
  });
}
