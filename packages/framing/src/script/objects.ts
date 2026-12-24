import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import type { Vec3 } from '@buildkit/geometry/vec3';
import { freeSpot } from '../generate/start';
import { groundOf } from '../model/ground';
import type { FramingModel, Item } from '../model/model';
import { putObjects, readObjects, type Kit } from '../presets/objects';
import { checked, finder, idsOf, materialIn, pointIn, asPoint, some, textOf } from './read';
import { change, type Project, type Verbs } from './state';

/** Verbs about things kept together: putting in what was stored, and making things one. */

/** The kit with materials said the short way ("50x200") by their ids; throws for one that is nowhere. */
export function known(model: FramingModel, kit: Kit): Kit {
  const all = { ...model, customMaterials: [...model.customMaterials, ...kit.materials] };
  const find = finder(all);
  return {
    ...kit,
    items: kit.items.map((i): Item => ('material' in i && !find(i.material) ? { ...i, material: materialIn(all, i.material) } : i)),
  };
}

/** Where a new thing goes: a point that was given, or a free place; on the ground when no level is said. */
export function placeFor(model: FramingModel, at?: Json): Vec3 {
  const spot = at === undefined ? freeSpot(model.items, finder(model)) : pointIn(at, 'at');
  return Array.isArray(at) && at.length === 3 ? spot : { ...spot, z: Math.round(groundOf(model)(spot.x, spot.y)) };
}

export const OBJECTS = {
  put: {
    says: 'puts in things that were kept: a part of a project in the words of `world()`, with 0, 0, 0 where `at` is; to the right of everything when left out, on the ground when it has no z. Gives their ids',
    takes: '{ things, groups?, materials?, drawing? }, at?: [x, y, z?]',
    example: 'put({ things: [{ role: "post", material: "100x100", from: [0, 0, 0], to: [0, 0, 2400] }] }, [5000, 0])',
    run: (p, [given, at], id) => {
      const { model } = p;
      const kit = known(
        model,
        checked(() => readObjects(given)),
      );
      if (!kit.items.length) throw new ScriptError('there is nothing in it');
      const put = putObjects(model, kit, placeFor(model, at), id);
      return new DoneWith(change(p, put.model), put.ids);
    },
  },
  group: {
    says: 'makes things one, under a name: picked, moved and kept as a whole; gives the id of the group',
    takes: 'what, name',
    example: 'group(copy("rafter", [0, 9000, 0]), "Spare rafters")',
    run: (p, [what, name], id) => {
      const ids = idsOf(some(p.model, what));
      const group = { id: id(), name: textOf(name, 'the name') };
      const items = p.model.items.map((i) => (ids.has(i.id) ? { ...i, group: group.id } : i));
      return new DoneWith(change(p, { items, groups: [...p.model.groups, group] }), group.id);
    },
  },
} as const satisfies Verbs;

export const OBJECT_QUERIES = {
  freeSpot: {
    says: 'where the next thing goes: the ground to the right of everything, 2 m clear',
    takes: '',
    example: 'container({ size: "20", at: freeSpot() })',
    answer: ({ model }) => asPoint(placeFor(model)),
  },
} as const satisfies Readonly<Record<string, Query<Project>>>;
