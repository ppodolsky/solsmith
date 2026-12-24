import { FRAMES } from '@buildkit/physics';
import { lambdaOf } from './layers';
import type { HeatReport, WarmFace } from './report';
import { boardsFor, ventedFace } from '../generate/pies';
import type { Coat } from '../generate/coats';
import type { HouseSpec } from '../generate/walls';
import { isFree, type Material, type UnitMaterial } from '../materials/materials';

/** Insulation as thick as the code asks for, no more: what to change in a house so that every surface of it holds. */
export interface Fit {
  readonly house: Partial<HouseSpec>;
  /** Layers under the rafters of the roof on it. */
  readonly roof: { readonly inside: readonly Coat[] } | null;
}
type Find = (id: string) => Material | undefined;

/** Which boards go on: those that are there, or the usual ones. */
export interface Boards {
  readonly firm: string;
  readonly thin: string;
  readonly loose: string;
  /** Of a wall that has to breathe. */
  readonly windproof: string;
  readonly furring: string;
  readonly cladding: string;
}
/** mm that loose insulation is measured in. */
const POUR = 10;
/** Of masonry that holds by itself. */
const SPARE = 1.002;
/** What is left of it after boards are taken away. */
const CLEAR = 1.02;

export const isBoard = (find: Find) => (c: Coat) => c.material !== null && find(c.material)?.kind === 'slab' && !c.batten;

/** Coats with other boards in place of theirs; the first ones go next to what holds them up. */
export function withBoards(find: Find, coats: readonly Coat[], boards: readonly Coat[]): readonly Coat[] {
  const rest = coats.filter((c) => !isBoard(find)(c));
  const i = Math.max(0, coats.findIndex(isBoard(find)));
  return [...rest.slice(0, i), ...boards, ...rest.slice(i)];
}

/**
 * Null when nothing has to change or nothing more can be done. Boards that are too thick get thinner as well, so
 * that a house moved to a warmer place is not over-insulated for ever.
 */
export function fit(
  r: HeatReport,
  spec: HouseSpec,
  roof: readonly Coat[] | null,
  materials: readonly Material[],
  find: Find,
  usual: Boards,
): Fit | null {
  const house: { -readonly [K in keyof HouseSpec]?: HouseSpec[K] } = {};
  let under: readonly Coat[] | null = null;
  const lambda = (id: string) => lambdaOf(find(id)!, r.code);

  /** Boards of a pile of coats so thick that the whole holds as well as it has to. */
  const boards = (f: WarmFace, coats: readonly Coat[], fallback: string): readonly Coat[] | null => {
    if (!f.want) return null;
    const mine = coats.filter(isBoard(find));
    const like = mine[0]?.material ?? fallback;
    const have = mine.reduce((s, c) => s + thick(find(c.material!)), 0);
    const without = f.r - have / 1000 / lambda(like);
    const need = Math.max(0, (f.want.r * SPARE - without) * lambda(like) * 1000);
    const next = boardsFor(materials, find(like), need);
    if (same(next, mine)) return null;
    // a board less only when that surely holds, or it would come and go for ever
    const sum = next.reduce((s, c) => s + thick(find(c.material!)), 0);
    if (sum < have && without + sum / 1000 / lambda(like) < f.want.r * CLEAR) return null;
    return withBoards(find, coats, next);
  };

  const worst = (kind: WarmFace['face']['kind']) =>
    r.faces.filter((f) => f.face.kind === kind).reduce<WarmFace | null>((a, b) => (!a || b.r < a.r ? b : a), null);

  const wall = worst('wall');
  if (wall) {
    // next to the wall itself, under the film that keeps the wind out
    const next = boards(wall, spec.outside ?? [], usual.firm);
    if (next) house.outside = next;
    else if (isRendered(find, spec.outside) && r.faces.some((f) => f.face.kind === 'wall' && f.damp?.state === 'wet'))
      house.outside = [...spec.outside!.slice(0, -1), ...ventedFace(usual)];
  }
  const ceiling = worst('ceiling');
  if (ceiling?.want && spec.ceiling) {
    const { above } = spec.ceiling;
    const at = above.findIndex((c) => c.material !== null && isFree(find(c.material)));
    const like = at === -1 ? usual.loose : above[at]!.material!;
    const have = at === -1 ? 0 : (above[at]!.thickness ?? 0);
    const need = have + (ceiling.want.r * SPARE - ceiling.r) * lambda(like) * 1000;
    const next = Math.max(0, Math.ceil(need / POUR) * POUR);
    // joists that stick out of it count for less: a little too much is left, or it would go up and down for ever
    if (next > have + 1 || next < have - POUR - 1) {
      const coat: Coat[] = next ? [{ material: like, thickness: next }] : [];
      house.ceiling = {
        ...spec.ceiling,
        above: at === -1 ? [...coat, ...above] : [...above.slice(0, at), ...coat, ...above.slice(at + 1)],
      };
    }
  }
  const floor = worst('floor');
  if (floor) {
    const next = boards(floor, spec.under ?? [], usual.firm);
    if (next) house.under = next;
  }
  const slab = worst('slab');
  if (slab?.want && spec.base) {
    const foam = find(spec.base.foam);
    if (foam?.kind === 'slab') {
      // under the ground a board does not add as much as in the air: go by how much is missing, and look again
      const one = foam.thickness / 1000 / lambda(foam.id);
      const step = Math.ceil((slab.want.r * SPARE - slab.r) / one - 1e-6);
      const next = Math.min(6, Math.max(1, spec.base.foamLayers + (step > 0 ? step : slab.r - one > slab.want.r * SPARE ? -1 : 0)));
      if (next !== spec.base.foamLayers) house.base = { ...spec.base, foamLayers: next };
    }
  }
  const slope = worst('roof');
  if (slope && roof) under = boards(slope, roof, usual.thin);

  for (const kind of ['window', 'door'] as const) {
    const mine = r.units.filter((x) => x.unit.kind === kind);
    const want = mine[0]?.want;
    if (!want || mine.every((x) => x.holds)) continue;
    // of the same frame when there is one: wood stays wood
    const frame = (m: UnitMaterial) => m.build && FRAMES[m.build.frame].value.of;
    const now = frame(mine[0]!.unit.material);
    const better = materials
      .filter((m): m is UnitMaterial => m.kind === 'unit' && m.opening === kind && 1 / m.u >= want.r * 0.995)
      .sort((a, b) => Number(frame(b) === now) - Number(frame(a) === now) || b.u - a.u)[0];
    if (better && better.id !== spec[kind]) house[kind] = better.id;
  }
  return Object.keys(house).length || under ? { house, roof: under && { inside: under } } : null;
}

/** Under render, with nothing for air to move in: water gets out through it or not at all. */
export const isRendered = (find: Find, outside: readonly Coat[] | undefined): boolean => {
  const last = outside?.at(-1);
  return !!last?.material && find(last.material)?.kind === 'bulk';
};

const thick = (m: Material | undefined): number => (m?.kind === 'slab' ? m.thickness : 0);
const same = (a: readonly Coat[], b: readonly Coat[]) => a.length === b.length && a.every((c, i) => c.material === b[i]!.material);
