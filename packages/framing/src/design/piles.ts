import { ZERO } from '@buildkit/geometry/vec3';
import { spread } from '../generate/layout';
import type { RoofBase } from '../generate/start';
import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { poseAt } from '../generate/place';
import { posedPlan } from '../model/pose';
import { groundOf } from '../model/ground';
import type { Member } from '../model/model';
import { nearby, pileOptions, type OnSite } from './roof';
import type { Plan } from './plan';

/** What a search may decide about piles under something: which, how long, and how many along it. */
export const PILES_FREE = ['material', 'length', 'columns'] as const;

const ID = 'piles';

/**
 * What is open about piles under something. A container bears at its corners, so four are enough and
 * those between them carry nothing. A house bears where its boards are joined and its posts stand;
 * where that is too much for the ground, one or two more go between every two.
 */
export function pilesPlan(on: OnSite, start: PileFieldSpec, base: RoofBase | undefined, without: ReadonlySet<string>): Plan<PileFieldSpec> {
  const { model, find, fixed } = on;
  const long = (start.columns - 1) * start.stepX;
  const first: PileFieldSpec = base?.isBox && start.columns > 2 && !fixed.has('columns') ? { ...start, columns: 2, stepX: long } : start;
  const bays = base?.footprint.piles ? spread(long, base.footprint.piles.bay)[1] - 1 : 0;
  const isOpen = (f: string) => !fixed.has(f);
  const { x, y, z } = start.origin;
  const above = Math.max(0, z - groundOf(model)(x, y));
  const plan = { origin: ZERO, length: long, width: (start.rows - 1) * start.stepY, top: 0 };
  return {
    start: first,
    around: nearby(model, find, posedPlan(poseAt(start.origin, start.place), plan), without),
    steps:
      bays && isOpen('columns')
        ? [{ field: 'columns', values: [3, 2, 1].map((n) => n * bays + 1), take: (c, columns) => ({ ...c, columns: columns as number, stepX: long / (Number(columns) - 1) }) }] // prettier-ignore
        : [],
    parts: [
      {
        field: 'material',
        own: (items) => items.filter((i): i is Member => i.kind === 'member' && i.role === 'pile'),
        options: () =>
          pileOptions<PileFieldSpec>(on, start.material, above, (c, { material, length, cap }) => ({
            ...c,
            material,
            length,
            cap: cap && start.cap,
          })).filter(
            (o) => (isOpen('material') || o.material.id === start.material) && (isOpen('length') || Math.abs(o.length! - start.length) < 1),
          ),
      },
    ],
    build: (c) => generatePiles(c, find, ID, ID),
  };
}
