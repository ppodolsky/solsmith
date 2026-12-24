import { FOOT, INCH } from '@buildkit/geometry/units';
import type { LengthUnits } from '../materials/units';
import type { BaseSpec } from './base';
import type { Coat } from './coats';
import type { LoopSpec } from './loop';
import type { HouseChoice } from './start';

/**
 * Sizes that nobody chose, round in the units of who will build by them: a slab of 4", not of 3 15/16".
 * They are for what a dialog offers and are said in its command. The commands by themselves keep their
 * millimetres, which stored histories rely on.
 */

const inchesOf = (mm: number): number => {
  const step = mm < 2 * INCH ? INCH / 8 : INCH;
  return Math.round(mm / step) * step;
};
/** A length somebody is asked for, before they say it. */
export const roundLength = (mm: number, units: LengthUnits): number => (units === 'mm' ? mm : inchesOf(mm));
const up = (mm: number, step: number): number => Math.ceil(mm / step - 1e-6) * step;

const OF_BASE = ['slab', 'ribWidth', 'cushionDepth', 'meshStep', 'pipeStep', 'footingWidth', 'footingHeight'] as const;
const roundBase = (b: BaseSpec): BaseSpec => ({ ...b, ...Object.fromEntries(OF_BASE.map((k) => [k, inchesOf(b[k])])) });
const roundCoats = (all: readonly Coat[]): Coat[] =>
  all.map((c) => (c.thickness === undefined ? c : { ...c, thickness: inchesOf(c.thickness) }));

/** What of a house has sizes of its own; those of its goods and openings are round already. */
export function roundHouse<H extends Partial<HouseChoice>>(h: H, units: LengthUnits): H {
  if (units === 'mm') return h;
  const { base, ceiling, outside, inside, ring } = h;
  return {
    ...h,
    ...(base && { base: roundBase(base) }),
    ...(ceiling && { ceiling: { ...ceiling, below: roundCoats(ceiling.below), above: roundCoats(ceiling.above) } }),
    ...(outside && { outside: roundCoats(outside) }),
    ...(inside && { inside: roundCoats(inside) }),
    ...(ring && { ring: inchesOf(ring) }),
  };
}

/** Never less pipe, nor closer or higher up: it has to do for the house still. */
export function roundLoop<L extends Omit<LoopSpec, 'kind' | 'pipe' | 'origin'>>(l: L, units: LengthUnits): L {
  if (units === 'mm') return l;
  const step = up(l.step, FOOT / 2);
  return {
    ...l,
    step,
    width: Math.floor(l.width / l.step) * step,
    length: up(l.length, FOOT),
    deep: up(l.deep, 5 * FOOT),
    apart: up(l.apart, FOOT),
    depth: up(l.depth, FOOT / 2),
  };
}
