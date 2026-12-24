import { generatePiles, type PileFieldSpec } from '../generate/piles';
import { groundOf } from '../model/ground';
import type { Member } from '../model/model';
import { nearby, pileOptions, type OnSite } from './roof';
import type { Plan } from './plan';

/** What a search may decide about piles under a container: which, how long, and how many along it. */
export const PILES_FREE = ['material', 'length', 'columns'] as const;

const ID = 'piles';

/**
 * What is open about piles under a container. It bears at its corners, so four are enough and those
 * between them carry nothing.
 */
export function pilesPlan(on: OnSite, start: PileFieldSpec, isUnderBox: boolean, without: ReadonlySet<string>): Plan<PileFieldSpec> {
  const { model, find, fixed } = on;
  const long = (start.columns - 1) * start.stepX;
  const first: PileFieldSpec = isUnderBox && start.columns > 2 && !fixed.has('columns') ? { ...start, columns: 2, stepX: long } : start;
  const isOpen = (f: string) => !fixed.has(f);
  const { x, y, z } = start.origin;
  const above = Math.max(0, z - groundOf(model)(x, y));
  return {
    start: first,
    around: nearby(model, find, { x, y, length: long, width: (start.rows - 1) * start.stepY }, without),
    steps: [],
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
