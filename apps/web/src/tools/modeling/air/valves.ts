import { posed, undone, type DuctSpec, type Item, type Space, type Vec3 } from '@buildkit/framing';

export interface Valve {
  readonly id: string;
  /** In the axes of the house. */
  readonly at: Vec3;
}

/**
 * The valve of every outlet, in their order: it can be a little off the place that was asked for, to
 * miss a beam or the unit. Main ducts are laid from the unit on, so the first on the way is the first there.
 */
export function valvesOf(spec: DuctSpec, space: Space, items: readonly Item[]): readonly (Valve | undefined)[] {
  const back = undone(space.pose);
  const from = spec.kind === 'natural' ? 0 : spec.end === 'left' ? 1 : -1;
  const found = new Map<number, Valve>();
  for (const way of ['in', 'out'] as const) {
    const valves = items.flatMap((i) => (i.kind === 'part' && i.part === `valve-${way}` ? [{ id: i.id, at: posed(back, i.at) }] : []));
    const outlets = spec.outlets.flatMap((o, i) => (o.way === way ? [{ i, x: o.x }] : []));
    if (valves.length !== outlets.length) continue;
    valves.sort((a, b) => from * (a.at.x - b.at.x));
    outlets.sort((a, b) => from * (a.x - b.x));
    outlets.forEach((o, k) => found.set(o.i, valves[k]!));
  }
  return spec.outlets.map((_, i) => found.get(i));
}
