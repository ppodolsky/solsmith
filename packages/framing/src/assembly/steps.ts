import { boundsOf, itemPoints, panelFrame } from '../model/geometry';
import { isPad, isPileMaterial, stuffOf, type Material } from '../materials/materials';
import type { FramingModel, Item, Role } from '../model/model';
import { isOnDucts } from '../materials/parts';
import type { HouseSpec } from '../generate/walls';

/** The steps in their order: from the ground up, then from the street into the rooms once it is dry inside. */
export const STEP_KINDS = [
  'level',
  'setout',
  'piles',
  'box',
  'loop',
  'bed',
  'footing',
  'stem',
  'boards',
  'slab',
  'treat',
  'base',
  'floor',
  'walls',
  'blocks',
  'timbers',
  'ceiling',
  'mounts',
  'posts',
  'beams',
  'rafters',
  'membrane',
  'counter',
  'battens',
  'sheathing',
  'fascia',
  'covering',
  'windows',
  'outer',
  'coatOut',
  'pads',
  'deckFrame',
  'decking',
  'stairs',
  'railing',
  'vents',
  'ducts',
  'insulation',
  'vapour',
  'lining',
  'coatIn',
  'other',
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

type Find = (id: string) => Material | undefined;
const WALL: readonly Role[] = ['stud', 'header', 'sill'];
/** Parts of a terrace. */
const ON_DECK: Readonly<Partial<Record<Role, StepKind>>> = {
  ...{ beam: 'deckFrame', joist: 'deckFrame', fascia: 'deckFrame', post: 'deckFrame' },
  ...{ decking: 'decking', step: 'stairs', rail: 'railing' },
};

/** Levels and walls of a house that was made from its sizes. */
interface Levels {
  readonly spec: HouseSpec;
  /** Top of the slab or of the subfloor. */
  readonly floor: number;
}
const NEAR = 1; // mm

/** Which step every item belongs to. */
export function sorter(model: Pick<FramingModel, 'items' | 'groups'>, find: Find): (i: Item) => StepKind {
  const has = (role: Role) => new Set(model.items.flatMap((i) => (i.kind === 'member' && i.role === role ? [i.group] : [])));
  const [studded, raftered, decked] = [has('stud'), has('rafter'), has('decking')];
  const houses = new Map(
    model.groups.flatMap((g): [string, Levels][] => {
      if (g.made?.by !== 'house') return [];
      const spec = g.made.with as unknown as HouseSpec;
      return [[g.id, { spec, floor: floorOf(model.items, g.id, spec, find) }]];
    }),
  );
  return (i) => {
    if (i.kind === 'box') return 'box';
    if (i.kind === 'part') return i.part === 'grille' || i.part === 'wall-vent' ? 'vents' : isOnDucts(i.part) ? 'ducts' : 'mounts';
    if (i.role === 'duct') return 'ducts';
    // the bed of slabs goes with them
    if (isPad(i.kind === 'member' ? find(i.material) : undefined) || (i.role === 'cushion' && decked.has(i.group))) return 'pads';
    const house = i.group === undefined ? undefined : houses.get(i.group);
    const layer = house ? inHouse(i, house, find) : loose(i);
    if (layer) return layer;
    if (i.kind === 'panel') {
      const isRoof = raftered.has(i.group);
      if (i.role === 'covering' || i.role === 'membrane') return i.role;
      if (i.role === 'insulation') return 'insulation';
      if (isRoof) return 'sheathing';
      if (!studded.has(i.group)) return i.role === 'sheathing' ? 'sheathing' : 'other';
      return Math.abs(panelFrame(i).side.z) > 0.5 ? 'floor' : 'walls';
    }
    if (isPileMaterial(find(i.material))) return 'piles';
    if (decked.has(i.group) && ON_DECK[i.role]) return ON_DECK[i.role]!;
    if (WALL.includes(i.role) || (i.role === 'plate' && studded.has(i.group))) return 'walls';
    switch (i.role) {
      case 'joist':
        return 'floor';
      case 'post':
        return 'posts';
      case 'beam':
      case 'plate':
        return 'beams';
      case 'rafter':
      case 'ridge':
      case 'tie':
        return 'rafters';
      case 'counterBatten':
        return 'counter';
      case 'batten':
        return 'battens';
      case 'fascia':
        return 'fascia';
      default:
        // cleats and packing come with the clamps they are bolted to
        return i.group && raftered.has(i.group) ? 'mounts' : 'other';
    }
  };
}

/** Where walls begin: on what the lowest of them stands. */
export function floorOf(items: readonly Item[], group: string, spec: HouseSpec, find: Find): number {
  if (spec.base) return spec.origin.z + spec.base.plinth;
  const own = items.filter((i) => i.group === group && (i.kind === 'panel' ? i.role === 'masonry' : i.kind === 'member' && (i.role === 'plate' || i.role === 'course'))); // prettier-ignore
  return Math.min(...own.map((i) => boundsOf(itemPoints(i, find))!.min.z), spec.origin.z + spec.height);
}

/** What only warm houses have, by what it is alone. */
function loose(i: Item): StepKind | null {
  if (i.kind === 'box' || i.kind === 'part') return null;
  switch (i.role) {
    case 'probe':
      return 'loop';
    case 'pipe':
      return i.group === 'loop' ? 'loop' : 'slab';
    case 'rebar':
    case 'slab':
      return 'slab';
    case 'cushion':
      return 'bed';
    case 'masonry':
      return 'blocks';
    case 'course':
      return 'timbers';
    case 'window':
    case 'door':
      return 'windows';
    case 'cladding':
      return 'outer';
    case 'vapour':
      return 'vapour';
    case 'lining':
    case 'furring':
      return 'lining';
    default:
      return null;
  }
}

/** The same with the levels of the house: a board under the slab is not one on a wall. */
function inHouse(i: Item, { spec, floor }: Levels, find: Find): StepKind | null {
  if (i.kind === 'box' || i.kind === 'part') return null;
  const b = boundsOf(itemPoints(i, find))!;
  if (b.max.z <= floor + NEAR) {
    const { base } = spec;
    if (!base) return 'floor';
    const strip = spec.origin.z - base.depth + base.footingHeight;
    if (base.kind === 'finnish' && (i.role === 'slab' || i.role === 'rebar') && b.max.z <= strip + NEAR) return 'footing';
    if (i.role === 'cushion' || (i.role === 'pipe' && b.max.z < floor - base.slab)) return 'bed';
    if (i.role === 'masonry') return 'stem';
    if (i.role === 'slab') return base.kind === 'finnish' && b.max.z - b.min.z > 2 * base.slab ? 'stem' : 'slab';
    if (i.role === 'rebar' || i.role === 'pipe') return 'slab';
    return i.kind === 'panel' && stuffOf(find(i.material)!) === 'geotextile' ? 'bed' : 'boards';
  }
  if (i.role === 'joist' || (i.role === 'header' && spec.wall === 'masonry')) return i.role === 'joist' ? 'ceiling' : 'blocks';
  if (i.role === 'post' || i.role === 'beam') return 'ceiling'; // the line along the middle
  if (i.role === 'slab') return 'blocks'; // the ring on top of the walls
  const c = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2 };
  const { origin: o, length: L, width: W } = spec;
  const isOut = c.x < o.x || c.x > o.x + L || c.y < o.y || c.y > o.y + W;
  if (isOut && (i.role === 'insulation' || i.role === 'membrane' || i.role === 'furring')) return 'outer';
  return loose(i);
}
