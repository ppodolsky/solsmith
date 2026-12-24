import { earthwork, balancedLevel, extentOf, naturalGround, type Earthwork, type Pad } from '@buildkit/terrain';
import { add, dist, scale, sub, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { boundsOf, itemPoints } from './geometry';
import { pileDepth, pileLength } from '../generate/start';
import { firmGroundOf, groundOf } from './ground';
import { isPad, isPileMaterial, type Material } from '../materials/materials';
import type { FramingModel, Item, Member } from './model';

/** What stands in or on the ground, how far out of it, and what it takes to make it fit the land. */

type Find = (id: string) => Material | undefined;

export interface Stand {
  readonly item: Member;
  readonly kind: 'pile' | 'post';
  readonly at: { readonly x: number; readonly y: number };
  /** Level of the ground there. */
  readonly ground: number;
  /** From the ground up to the head of a pile, or to the foot of a post; below 0: buried. */
  readonly above: number;
  /** Of a pile, below the ground. */
  readonly depth: number;
  /** Of that, in fresh fill, which carries nothing. */
  readonly fill: number;
}

/** How deep a pile goes when neither soil nor frost say more, mm. */
export const USUAL_DEPTH = 2200;
const TOUCH = 60; // mm: a post this close to something stands on it

const topOf = (m: Member): Vec3 => (m.start.z >= m.end.z ? m.start : m.end);
const footOf = (m: Member): Vec3 => (m.start.z >= m.end.z ? m.end : m.start);

/** Whether anything but the ground is under the foot of a post. */
function isCarried(post: Member, items: readonly Item[], find: Find): boolean {
  const foot = footOf(post);
  return items.some((i) => {
    if (i.id === post.id) return false;
    const b = boundsOf([...itemPoints(i, find)]);
    if (!b || b.min.z > foot.z - 1) return false; // beside it or above
    const near = (['x', 'y', 'z'] as const).every((k) => foot[k] > b.min[k] - TOUCH && foot[k] < b.max[k] + TOUCH);
    return near && b.max.z < topOf(post).z;
  });
}

/** Every pile, and every post that stands on the ground itself. */
export function standsOf(model: FramingModel, find: Find): Stand[] {
  const [ground, firm] = [groundOf(model), firmGroundOf(model)];
  return model.items.flatMap((i): Stand[] => {
    if (i.kind !== 'member') return [];
    const material = find(i.material);
    // slabs are laid by the level of the ground, with the deck on them
    if (isPad(material)) return [];
    const isPile = isPileMaterial(material);
    if (!isPile && (i.role !== 'post' || isCarried(i, model.items, find))) return [];
    const from = isPile ? topOf(i) : footOf(i);
    const level = ground(from.x, from.y);
    const { x, y } = from;
    const depth = isPile ? Math.max(0, level - footOf(i).z) : 0;
    return [
      {
        item: i,
        kind: isPile ? 'pile' : 'post',
        at: { x, y },
        ground: level,
        above: from.z - level,
        depth,
        fill: isPile ? level - firm(x, y) : 0,
      },
    ];
  });
}

/** How deep a pile has to go on this site; the usual depth until its soil is known. */
export const depthFor = (model: Pick<FramingModel, 'site'>, m: Material | undefined): number =>
  Math.round(pileDepth(model, m) ?? USUAL_DEPTH);

/** A member with its lower end `length` below its upper one, along itself. */
function reaching(m: Member, length: number): Member {
  const [top, foot] = [topOf(m), footOf(m)];
  const end = add(top, scale(sub(foot, top), length / dist(top, foot)));
  return m.start.z >= m.end.z ? { ...m, end } : { ...m, start: end };
}

/**
 * Makes piles and posts reach the ground they stand in or on. Heads stay where they are: piles go
 * `depth` deep into firm soil, by what each needs when it is left out, in lengths they are sold in; posts go down to
 * the ground, or end on it. `short`: piles that are not sold long enough.
 */
export function fitToGround(
  model: FramingModel,
  find: Find,
  only: (id: string) => boolean = () => true,
  depth?: number,
): { model: FramingModel; short: string[] } {
  const next = new Map<string, Member>();
  const short: string[] = [];
  for (const { item, kind, above, fill } of standsOf(model, find)) {
    if (!only(item.id)) continue;
    const long = dist(item.start, item.end);
    if (kind === 'post') {
      if (long + above > 100 && Math.abs(above) > 0.5) next.set(item.id, reaching(item, long + above));
      continue;
    }
    const m = find(item.material);
    const least = Math.max(0, above + fill) + (depth ?? depthFor(model, m));
    const length = pileLength(m, least);
    if (length < least - 1) short.push(item.id);
    if (Math.abs(length - long) > 0.5) next.set(item.id, reaching(item, length));
  }
  if (!next.size) return { model, short };
  return { model: { ...model, items: model.items.map((i) => next.get(i.id) ?? i) }, short };
}

/** The place on the ground that a building takes: everything but what is in the ground, else a square metre at 0, 0. */
export function placeOf(model: FramingModel, find: Find, margin = 0): Pick<Pad, 'min' | 'max'> {
  const built = model.items.filter((i) => i.kind !== 'member' || !isPileMaterial(find(i.material)));
  const b = boundsOf((built.length ? built : model.items).flatMap((i) => [...itemPoints(i, find)]));
  const { min, max } = b ?? { min: vec(-500, -500, 0), max: vec(500, 500, 0) };
  return { min: { x: min.x - margin, y: min.y - margin }, max: { x: max.x + margin, y: max.y + margin } };
}

/** Soil to dig out and to fill in for the level place of a model; null without one. */
export function earthworkOf({ land }: Pick<FramingModel, 'land'>): Earthwork | null {
  return land?.pad ? earthwork(naturalGround(land), land.pad, extentOf(land)) : null;
}
/** The level of a place at which no soil is carted. */
export const evenLevel = (land: NonNullable<FramingModel['land']>, pad: Omit<Pad, 'level'>): number =>
  balancedLevel(naturalGround(land), pad, extentOf(land));
