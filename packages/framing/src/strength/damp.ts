import { airIn, type Air, type Stands } from '@buildkit/norms';
import type { UseClass } from '@buildkit/physics';
import { isWood } from '../materials/materials';
import type { FramingModel, LoadSite } from '../model/model';
import { isUpright } from '../model/geometry';
import { placesOf, type Place } from '../protect/place';
import { sticksOf, type Find } from './bodies';
import type { Regulated } from './regulated';

/** How damp each stick gets where it stands: wood bears less and sags more there. */
export type AirOf = (id: string) => Air;

const STANDS: Readonly<Record<UseClass, Stands>> = { '1': 'inside', '2': 'sheltered', '3.1': 'rain', '3.2': 'rain', '4': 'ground' };

type Model = Pick<FramingModel, 'items' | 'land'> & Partial<Pick<FramingModel, 'groups'>>;
interface Known {
  readonly model: Model;
  readonly find: Find;
  readonly surfaces: readonly Regulated[];
  readonly stands: ReadonlyMap<string, Stands>;
}
/** The same things are judged for several margins, and places take a while to find. */
const known = new WeakMap<Model['items'], Known>();
function standsIn(model: Model, find: Find, surfaces: readonly Regulated[]): Known['stands'] {
  const old = known.get(model.items);
  const isSame =
    old && old.find === find && old.surfaces === surfaces && old.model.land === model.land && old.model.groups === model.groups;
  if (isSame) return old.stands;
  const beams = sticksOf(model, find).flatMap(({ m, mat }) => (isWood(mat) ? [m] : []));
  const floors = surfaces.filter((r) => r.subject === 'floor');
  const boards = new Set(floors.flatMap((r) => r.ids));
  const more = model.items.filter((i) => (i.kind === 'member' ? i.role === 'course' : boards.has(i.id)));
  const places = placesOf({ groups: [], ...model }, find, [...beams, ...more]);
  // houses are drawn right on the ground, but what lies there has piles or a foundation under it
  const lying = new Set(model.items.flatMap((i) => (i.kind === 'member' && !isUpright(i) ? [i.id] : [])));
  const standsAt = (id: string, { use, raised }: Place): Stands => {
    if (use !== '4' || !lying.has(id)) return STANDS[use];
    return raised === '1' ? 'sheltered' : STANDS[raised];
  };
  const stands = new Map([...places].map(([id, p]) => [id, standsAt(id, p)]));
  // rain that falls on the boards of a terrace comes through between them
  for (const { ids, bearers } of floors)
    if (ids.some((id) => places.get(id)?.sides.flat)) for (const { id } of bearers) if (stands.get(id) !== 'ground') stands.set(id, 'rain');
  // and all of its frame gets it
  const wet = new Set(model.items.flatMap((i) => (i.kind === 'member' && i.role === 'decking' && i.group && places.get(i.id)?.sides.flat ? [i.group] : []))); // prettier-ignore
  if (wet.size)
    for (const i of model.items)
      if (i.kind === 'member' && i.group && wet.has(i.group) && stands.get(i.id) !== 'ground') stands.set(i.id, 'rain');
  known.set(model.items, { model, find, surfaces, stands });
  return stands;
}

export function airsOf(
  model: Model,
  find: Find,
  { code, place }: Pick<LoadSite, 'code' | 'place'>,
  surfaces: readonly Regulated[] = [],
): AirOf {
  const stands = standsIn(model, find, surfaces);
  return (id) => airIn(code, place, stands.get(id) ?? 'sheltered');
}
