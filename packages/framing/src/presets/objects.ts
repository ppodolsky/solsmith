import type { Json } from '@buildkit/script';
import { add, scale, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { FileError, readMaterial, WORLD_VERSION } from '../file/file';
import { modelOf, recipesSaid, thingOf, type Thing, type World } from '../file/world';
import type { Material } from '../materials/materials';
import { findMaterial } from '../materials/presets';
import { madeAt, moveItem, renamedMade, withClamps } from '../model/edit';
import { boundsOf, itemPoints } from '../model/geometry';
import { groundOf } from '../model/ground';
import type { FramingModel, Group, Item, Made } from '../model/model';
import { copiedRecipe, isWhole as isWholeRecipe } from '../model/recipes';
import { withRecipes } from '../script/state';
import { ownMaterials } from '../model/swap';

/**
 * Things kept to be put in again, here or in another project: a part of a project, in the words of a
 * project file. Their 0, 0, 0 is the corner they are put in by, on the ground.
 */
export interface Objects {
  /** Version of the words, as in a project file. */
  readonly solsmith?: number;
  readonly things?: readonly Thing[];
  readonly groups?: World['groups'];
  /** Scripts that made some of them, as in a project file. */
  readonly recipes?: World['recipes'];
  /** Those of the user's own that the things are made of. */
  readonly materials?: readonly Material[];
  /** What only a drawing from above has, as `drawing` of a project file; checked by those who know drawings. */
  readonly drawing?: Json;
}

/** The same, read and checked. */
export interface Kit extends Pick<FramingModel, 'items' | 'groups' | 'recipes'> {
  readonly materials: readonly Material[];
  readonly drawing?: Json;
}

/** As many things as a script may make at once. */
const MOST = 20_000;

/** Checks objects from outside like any file; throws a `FileError`. */
export function readObjects(raw: unknown): Kit {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new FileError('damaged');
  const { solsmith = WORLD_VERSION, things = [], groups = {}, recipes, materials = [], drawing } = raw as Objects;
  if (!Array.isArray(things) || things.length > MOST) throw new FileError('damaged');
  // written by hand they need no ids; what they go into has nothing to do with whose sizes they are
  const named = things.map((t: unknown, i) => (typeof t === 'object' ? { id: `thing-${i + 1}`, ...t } : t));
  const { model } = modelOf({ solsmith, sizes: 'eu', things: named, groups, recipes, materials });
  return {
    items: model.items,
    groups: model.groups,
    ...(model.recipes && { recipes: model.recipes }),
    materials: model.customMaterials,
    ...(drawing != null && { drawing }),
  };
}

export const writeObjects = ({ items, groups, recipes, materials, drawing }: Kit): Objects => ({
  solsmith: WORLD_VERSION,
  ...(items.length && { things: items.map(thingOf) }),
  ...(groups.length && { groups: Object.fromEntries(groups.map(({ id, ...g }) => [id, g])) }),
  ...(recipes?.length && { recipes: recipesSaid(recipes) }),
  ...(materials.length && { materials }),
  ...(drawing !== undefined && { drawing }),
});

/**
 * These things of a model as they can be kept. Groups come along whole or not at all, with what they
 * were made by, so that they can be made again with a difference; a roof only knows what it was made on
 * if that comes along too.
 */
export function takeObjects(model: FramingModel, picked: ReadonlySet<string>): Kit {
  const ids = withClamps(model, picked);
  const own = ownMaterials(model);
  const items = model.items.filter((i) => ids.has(i.id));
  const corner = cornerOf(items, model);
  if (!corner) return { items: [], groups: [], materials: [] };
  const by = scale(corner, -1);
  // the piles and containers of the drawing are only together because they are drawn
  const drawn = new Set(model.groups.flatMap((g) => (g.plan ? [g.id] : [])));
  const left = new Set(model.items.flatMap((i) => (i.group && !ids.has(i.id) ? [i.group] : [])));
  const isWhole = (id: string | undefined): id is string => !!id && !drawn.has(id) && !left.has(id);
  const kept = new Set(items.flatMap((i) => (isWhole(i.group) ? [i.group] : [])));
  const has = (id: string) => ids.has(id) || kept.has(id);
  const groups = model.groups
    .filter((g) => kept.has(g.id))
    .map(({ made, ...g }) => ({ ...movedGroup(g, by), ...(made && (made.with.on === undefined || has(standsOn(made))) && { made: madeAt(made, (p) => add(p, by)) }) })); // prettier-ignore
  const known = new Set(groups.map((g) => g.id));
  const moved = items.map((i): Item => ({ ...moveItem(i, by), group: i.group && known.has(i.group) ? i.group : undefined }));
  const same = new Map([...ids, ...kept].map((id) => [id, id]));
  const recipes = (model.recipes ?? []).filter((r) => isWholeRecipe(model, r, ids)).map((r) => copiedRecipe(r, by, same));
  const words = JSON.stringify([moved, groups, recipes]);
  return { items: moved, groups, ...(recipes.length && { recipes }), materials: own.filter((m) => words.includes(JSON.stringify(m.id))) };
}

/**
 * The corner things are taken and put in by: the lowest in plan, on the ground. What reaches into the
 * ground keeps its depth; what hung in the air (a roof without its house) comes down to it.
 */
function cornerOf(items: readonly Item[], model: FramingModel): Vec3 | null {
  const own = ownMaterials(model);
  const min = boundsOf(items.flatMap((i) => [...itemPoints(i, (id) => findMaterial(id, own))]))?.min;
  return min ? vec(min.x, min.y, Math.max(min.z, Math.round(groundOf(model)(min.x, min.y)))) : null;
}

const standsOn = (made: Made): string => String(made.with.on);
const movedGroup = <G extends Pick<Group, 'footprint'>>({ footprint: f, ...g }: G, by: Vec3) => ({
  ...g,
  ...(f && { footprint: { ...f, origin: add(f.origin, by), top: f.top + by.z } }),
});

/** The model with the things of a kit, their corner `at` a place; every id is new. Gives the ids of the things. */
export function putObjects(model: FramingModel, kit: Kit, at: Vec3, newId: () => string): { model: FramingModel; ids: string[] } {
  const { added, renamed } = materialsFor(model, kit.materials);
  const names = new Map(kit.items.map((i) => [i.id, newId()]));
  // a house gets its name before the roof on it, whose own says what it is on
  const bases = kit.groups.filter((g) => !dependsOn(g.id));
  for (const g of bases) names.set(g.id, isOnly(g) && !model.groups.some((o) => o.id === g.id) ? g.id : newId());
  for (const { id } of kit.groups) {
    const on = dependsOn(id);
    if (on) names.set(id, names.has(on.base) ? `${on.what}-${names.get(on.base)}` : newId());
  }
  const remade = (g: Group): Made | undefined => {
    const { made } = g;
    // a second one of what a project has one of is not made again as if it were the first
    if (!made || (isOnly(g) && names.get(g.id) !== g.id)) return undefined;
    const moved = madeAt(made, (p) => add(p, at));
    const choices = renamedIn(moved.with, renamed) as Made['with'];
    return renamedMade({ ...moved, with: choices }, names);
  };
  const groups = kit.groups.map((g): Group => {
    const { made: _, ...rest } = g;
    const made = remade(g);
    return { ...movedGroup(rest, at), id: names.get(g.id)!, ...(made && { made }) };
  });
  const items = kit.items.map((i): Item => {
    const moved = { ...moveItem(i, at), id: names.get(i.id)!, group: i.group && names.get(i.group) };
    return 'material' in moved ? { ...moved, material: renamed.get(moved.material) ?? moved.material } : moved;
  });
  const recipes = (kit.recipes ?? []).map((r) => {
    names.set(r.id, newId());
    return copiedRecipe(r, at, names, (v) => renamedIn(v, renamed));
  });
  return {
    model: withRecipes(
      {
        ...model,
        items: [...model.items, ...items],
        groups: [...model.groups, ...groups],
        ...(added.length && { customMaterials: [...model.customMaterials, ...added] }),
      },
      [...(model.recipes ?? []), ...recipes],
    ),
    ids: items.map((i) => i.id),
  };
}

/** Roofs, clamps and ducts are found by what they are on: `roof-<id>`, `clamps-<id>`, `ducts-<id>`. */
function dependsOn(group: string): { readonly what: string; readonly base: string } | null {
  const [, what, base] = /^(roof|clamps|ducts)-(.+)$/.exec(group) ?? [];
  return what && base ? { what, base } : null;
}
/** The pipes in the ground go by one name, of which a project has one. */
const isOnly = (g: Pick<Group, 'made'>) => g.made?.by === 'loop';

/** Every value that is one of these, by its new name. */
function renamedIn(v: unknown, names: ReadonlyMap<string, string>): unknown {
  if (typeof v === 'string') return names.get(v) ?? v;
  if (Array.isArray(v)) return v.map((x) => renamedIn(x, names));
  return typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renamedIn(x, names)])) : v;
}

/** What a project lacks of these materials; one of another size under the same id gets a new id. */
function materialsFor(model: FramingModel, given: readonly Material[]) {
  const own = ownMaterials(model);
  const same = (a: Material, b: Material) => JSON.stringify(readMaterial({ ...a, id: '' })) === JSON.stringify(readMaterial({ ...b, id: '' })); // prettier-ignore
  const added: Material[] = [];
  const renamed = new Map<string, string>();
  for (const m of given)
    for (let n = 1; ; n++) {
      const id = n === 1 ? m.id : `${m.id}-${n}`;
      const there = findMaterial(id, [...own, ...added]);
      if (there && !same(there, m)) continue;
      if (!there) added.push({ ...m, id });
      if (id !== m.id) renamed.set(m.id, id);
      break;
    }
  return { added, renamed };
}
