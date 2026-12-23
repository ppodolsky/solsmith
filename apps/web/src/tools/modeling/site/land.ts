import { useMemo } from 'react';
import { placeOf, type FramingModel } from '@buildkit/framing';
import { levelsUnder, naturalGround, type Land } from '@buildkit/terrain';
import { findIn } from '@/project/store';

/** Which level of the ground under the building is level 0 of the project. */
export const ZEROS = ['highest', 'average', 'lowest'] as const;
export type Zero = (typeof ZEROS)[number];

/** Surveyed levels under the building, whole mm. */
export function levelsAt(model: FramingModel, land: Land): Readonly<Record<Zero, number>> {
  const under = levelsUnder(naturalGround(land), placeOf(model, findIn(model)));
  const surveyed = (z: number) => Math.round(z + land.zero);
  return { highest: surveyed(under.highest), average: surveyed(under.average), lowest: surveyed(under.lowest) };
}

/** What level 0 follows now, or null when it was typed. */
export function followed(model: FramingModel): Zero | null {
  const { land } = model;
  if (!land) return null;
  const levels = levelsAt(model, land);
  return ZEROS.find((z) => Math.abs(levels[z] - land.zero) <= 1) ?? null;
}
/** The same rule for level 0 once the building has moved; the highest ground when it was typed. */
export const zeroOf = (model: FramingModel): Zero => followed(model) ?? 'highest';

/** A hillside to try things on: 40 × 30 m that falls 3 m, with a hollow. */
export function exampleLand(name: string): Land {
  const [step, columns, rows] = [500, 81, 61];
  const level = (x: number, y: number) =>
    120_000 + x * 0.06 + y * 0.03 - 700 * Math.exp(-(((x - 28_000) / 6000) ** 2 + ((y - 9000) / 5000) ** 2)) + 150 * Math.sin(x / 4000);
  const levels = Array.from({ length: columns * rows }, (_, k) => Math.round(level((k % columns) * step, Math.floor(k / columns) * step)));
  return { name, step, columns, rows, levels, at: { x: 20_000, y: 15_000 }, turn: 0, zero: 0 };
}

export const useFollowed = (model: FramingModel): Zero | null => useMemo(() => followed(model), [model]);
