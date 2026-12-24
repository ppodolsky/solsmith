import { sub, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import { asMade } from '../generate/place';
import { boundsOf, itemPoints } from '../model/geometry';
import type { FramingModel, Grip, Item, Made } from '../model/model';
import { posed, posedItem, undone, type Pose } from '../model/pose';
import { piecesOf } from '../model/recipes';
import { poseOf } from './made';
import { finder } from './read';

/**
 * Lengths of made things that can be pulled at in a drawing. Pulling is a choice like any other: it
 * ends in `remake` with another value, so whatever is made by choices or by a script can have it.
 */
export interface Pull extends Pick<Grip, 'name' | 'min' | 'max'> {
  readonly value: number;
  /** The middle of the side it moves, in the drawing. */
  readonly at: Vec3;
  /** Which way the side goes when the value grows. */
  readonly way: Vec3;
  /** How far it goes for a mm more. */
  readonly times: number;
  /** The outline of the thing with another value, edge by edge. */
  readonly outline: (value: number) => readonly (readonly [Vec3, Vec3])[];
}
/** Something made that is all of what is picked, and what of it can be pulled at. */
export interface Pulled {
  readonly id: string;
  /** What it was made by; a script has questions in place of choices. */
  readonly by: Made['by'] | 'script';
  readonly pulls: readonly Pull[];
}

interface Side extends Grip {
  /** The side to the left, or the front. */
  readonly isLow?: true;
  readonly times?: number;
  readonly value?: number;
}

/** Which way the sides of something face. */
const OUTWARD = [
  ['front', 'y', true],
  ['back', 'y', false],
  ['right', 'x', false],
  ['left', 'x', true],
] as const;

/** Choices that are lengths of all of it one way. */
function sidesOf({ by, with: c }: Made): readonly Side[] {
  const n = (k: string) => Number(c[k] ?? 0);
  switch (by) {
    case 'house':
      return [
        { name: 'length', along: 'x', min: 1000, max: 50_000 },
        { name: 'width', along: 'y', min: 1000, max: 50_000 },
        { name: 'height', along: 'z', min: 500, max: 6000 },
      ];
    case 'roof':
      return [
        { name: 'raise', along: 'z', min: 0, max: 10_000, value: n('raise') },
        { name: 'eaves', along: 'y', min: 0, max: 2000, isLow: true },
        ...(c.shape === 'canopy' ? [{ name: 'canopySpan', along: 'y', min: 300, max: 12_000 } as const] : []),
      ];
    case 'piles': {
      const step = (name: string, along: 'x' | 'y', count: number): Side[] =>
        count > 1 ? [{ name, along, min: 100, max: 50_000, times: count - 1 }] : [];
      return [...step('stepX', 'x', n('columns')), ...step('stepY', 'y', n('rows'))];
    }
    case 'terrace':
      if (c.outline) return [];
      if (c.on === undefined)
        return [
          { name: 'length', along: 'x', min: 1000, max: 30_000 },
          { name: 'width', along: 'y', min: 700, max: 20_000 },
        ];
      return OUTWARD.filter(([side]) => (c.sides as readonly string[]).includes(side))
        .slice(0, 1)
        .map(([, along, isLow]) => ({ name: 'width', along, min: 700, max: 10_000, ...(isLow && { isLow }) }));
    case 'loop':
    case 'ducts':
      return [];
  }
}

const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const; // prettier-ignore

/** What can be pulled at when these are picked: all that was made as one, and nothing else. */
export function pullsOf(model: FramingModel, picked: readonly string[]): Pulled | null {
  const ids = new Set(picked);
  const isAll = (own: readonly Item[]) => own.length === ids.size && own.every((i) => ids.has(i.id));
  const recipe = model.recipes?.find((r) => r.grips && isAll(piecesOf(model, r)));
  if (recipe) {
    const sides = recipe.grips!.map((g) => ({ ...g, value: Number(recipe.answers[g.name]) }));
    return { id: recipe.id, by: 'script', pulls: pulls(model, piecesOf(model, recipe), recipe.pose ?? asMade(ZERO), sides) };
  }
  const group = model.groups.find((g) => g.id === model.items.find((i) => ids.has(i.id))?.group);
  const own = group ? model.items.filter((i) => i.group === group.id) : [];
  if (!group?.made || !isAll(own)) return null;
  const { made } = group;
  // what it was on may be gone
  if (made.with.on !== undefined && !model.items.some((i) => i.id === made.with.on) && !model.groups.some((g) => g.id === made.with.on)) return null; // prettier-ignore
  const sides = sidesOf(made).map((s) => ({ ...s, value: s.value ?? Number(made.with[s.name]) }));
  return sides.length
    ? { id: group.id, by: made.by, pulls: pulls(model, own, poseOf(model, group as { made: Made; id: string }), sides) }
    : null;
}

function pulls(model: FramingModel, items: readonly Item[], pose: Pose, sides: readonly (Side & { readonly value: number })[]): Pull[] {
  const find = finder(model);
  const back = undone(pose);
  const box = boundsOf(items.flatMap((i) => [...itemPoints(posedItem(i, back, find), find)]));
  if (!box) return [];
  const { min, max } = box;
  const there = (p: Vec3) => posed(pose, p);
  return sides
    .filter(({ value }) => Number.isFinite(value))
    .map(({ along, isLow = false, times = 1, value, ...s }): Pull => {
      const sign = isLow ? -1 : 1;
      const one = vec(along === 'x' ? sign : 0, along === 'y' ? sign : 0, along === 'z' ? sign : 0);
      const middle = vec((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
      const at = { ...middle, [along]: isLow ? min[along] : max[along] };
      const origin = there(ZERO);
      const far = there(one);
      const outline = (v: number) => {
        const by = (v - value) * times;
        const [a, b] = isLow ? [{ ...min, [along]: min[along] - by }, max] : [min, { ...max, [along]: max[along] + by }];
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => there(vec(k & 1 ? b.x : a.x, k & 2 ? b.y : a.y, k & 4 ? b.z : a.z)));
        return EDGES.map(([p, q]) => [corners[p]!, corners[q]!] as const);
      };
      const { name, min: least, max: most } = s;
      return { name, min: least, max: most, value, at: there(at), way: sub(far, origin), times, outline };
    });
}
