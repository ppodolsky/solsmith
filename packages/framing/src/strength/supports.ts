import { frostDepth, ISO1496 } from '@buildkit/norms';
import type { KnownSoil } from '@buildkit/physics';
import type { Material, StickMaterial } from '../materials/materials';
import type { LoadSite } from '../model/model';
import { checkPile, type PileLoad, type PileSite } from './piles';
import { checkPads, type JudgedPads, type PadSite } from './pads';
import type { AirOf } from './damp';
import type { Piece } from './sticks';
import { most, worstOf, type Ask, type Check, type Force, type PartVerdict, type Verdict } from './types';

/** What verdicts of roofs and of floors have in common: the ground, piles in it, and what is still to be asked. */

/** Depth of frost for the pile and footing checks, m: what the user typed, else that of the town; null when neither is known. */
export const frostAt = (site: LoadSite): number | null =>
  site.soil === 'gravel' ? 0 : (site.frost ?? (site.soil ? (frostDepth(site.code, site.place, site.soil)?.depth ?? null) : null));

/** What `site` says of the soil, or null when nobody knows it or no pile holds in it. */
export const soilOf = (site: LoadSite): KnownSoil | null => (site.soil && site.soil !== 'bad' ? site.soil : null);
export const marginOf = (site: LoadSite) => 1 + (site.margin ?? 0);
export const cargoOf = (site: LoadSite) => site.cargo ?? ISO1496.rating.value;

/** Judges piles, and leaves in `uses` what others would bear in their place. */
export function judgePiles(piles: readonly PileLoad[], ground: PileSite, catalogue: readonly Material[], uses: Uses) {
  const found = checkPile(piles, ground, catalogue);
  for (const p of piles) {
    const head = Math.max(p.m.start.z, p.m.end.z) - p.ground;
    const next = ground.nextTo(p.m);
    const [same, other] = [true, false].map((is) => next.find((o) => (o.m.material === p.m.material) === is)?.far ?? 0) as [number, number];
    const load = loadName(p.down, p.up, p.weight, p.rests, head, ground.side, same, other);
    uses.add(p.m.id, { of: (mat, length) => worstUse(found.other(p, mat, length)), load });
  }
  return found;
}

/** The same for slabs on the ground. */
export function judgePads(pads: readonly PileLoad[], ground: PadSite, catalogue: readonly Material[], uses: Uses): JudgedPads {
  const found = checkPads(pads, ground, catalogue);
  for (const p of pads) uses.add(p.m.id, { of: (mat) => worstUse(found.other(p, mat)), load: loadName(p.down, p.weight, found.aside(p)) });
  return found;
}

/** How much of its strength something would use if it were another one. */
interface Use {
  readonly of: (mat: StickMaterial, length?: number, alone?: boolean) => number | null;
  /** The same for all that bear the same. */
  readonly load: string;
}
/** Numbers as a name, near ones the same. */
export const loadName = (...numbers: readonly number[]) => numbers.map((v) => v.toPrecision(5)).join();
export const stressName = (x: Piece, airOf: AirOf) =>
  `${x.kind} ${airOf(x.id)} ${x.turned} ${x.shared} ${[...x.from].join('+')} ${loadName(x.push, x.cos, x.length, x.pressed * x.mat.width, x.beam?.moment ?? 0, x.aside ?? 0, x.beam?.shear ?? 0, ...(x.beam?.spans.flatMap((s) => [s.span, s.bend]) ?? []))}`;

/** What every stick and pile would bear in place of the ones that are there; of several loads on one, all count. */
export class Uses {
  private readonly all = new Map<string, Use>();
  get(id: string): Use | undefined {
    return this.all.get(id);
  }
  add(id: string, use: Use): void {
    const old = this.all.get(id);
    this.all.set(id, old ? both(old, use) : use);
  }
}
const both = (a: Use, b: Use): Use => ({
  load: `${a.load} | ${b.load}`,
  of: (...args) => {
    const [x, y] = [a.of(...args), b.of(...args)];
    return x === null || y === null ? null : Math.max(x, y);
  },
});

export const worstUse = (checks: readonly Check[] | null, alone = false) =>
  checks && worstOf(alone ? checks.filter((c) => c.kind !== 'crushing') : checks);

/** Walls of one material as one line, by the worst of them. */
export function alike(parts: readonly PartVerdict[]): PartVerdict[] {
  const by = new Map<string, PartVerdict>();
  for (const p of parts) {
    const old = by.get(p.material);
    by.set(p.material, { ...(old && old.use >= p.use ? old : p), count: (old?.count ?? 0) + 1 });
  }
  return [...by.values()];
}

/** Asks an engineer about all of a kind, by the worst of them. */
export function asking(list: readonly (readonly [kind: Ask['kind'], forces: readonly Force[]])[]): Ask[] {
  return list.flatMap(([kind, forces]) =>
    forces.length ? [{ kind, count: forces.length, down: most(forces, (f) => f.down).down, up: Math.max(...forces.map((f) => f.up)) }] : [],
  );
}

/** What the site has to tell about its ground before what stands in it can be checked; what only lies on it asks nothing of the frost. */
export const wantsOf = (site: LoadSite, asksSoil: boolean, asksFrost = true): Verdict['wants'][number][] =>
  !asksSoil || site.soil === 'bad' ? [] : !site.soil ? ['soil'] : asksFrost && frostAt(site) === null ? ['frost'] : [];
