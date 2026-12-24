import { ScriptError, type Json } from '@buildkit/script';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { ownMaterials, offered } from '../model/swap';
import { FileError } from '../file/file';
import type { Material } from '../materials/materials';
import type { FramingModel, Item } from '../model/model';
import { findMaterial } from '../materials/presets';
import { CONTAINER, thingOf } from '../file/world';
import { SpecError } from '../generate/builder';

/** Reading what a command was given, with words for what is wrong. */

export type Given = Readonly<Record<string, Json | undefined>>;

export function numberOf(v: Json | undefined, what: string, usual?: number): number {
  if (v === undefined && usual !== undefined) return usual;
  if (typeof v !== 'number') throw new ScriptError(`${what} has to be a number`);
  return v;
}
export function textOf(v: Json | undefined, what: string, usual?: string): string {
  if (v === undefined && usual !== undefined) return usual;
  if (typeof v !== 'string') throw new ScriptError(`${what} has to be a text in quotes`);
  return v;
}
/** `[x, y, z]`; z may be left out. */
/** A point as scripts write it. */
export const asPoint = ({ x, y, z }: Vec3): readonly number[] => [x, y, z];
export function pointIn(v: Json | undefined, what: string): Vec3 {
  if (!Array.isArray(v) || v.length < 2 || v.length > 3) throw new ScriptError(`${what} has to be [x, y, z] in mm`);
  const [x, y, z = 0] = v as readonly Json[];
  return vec(numberOf(x, what), numberOf(y, what), numberOf(z, what));
}
/** `{ name: value }`, with none but the names there are. */
export function optionsOf(v: Json | undefined, names: readonly string[]): Given {
  if (v === undefined) return {};
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new ScriptError('options go in { name: value }');
  const strange = Object.keys(v).filter((k) => !names.includes(k));
  if (strange.length) throw new ScriptError(`there is no "${strange[0]}" here: it takes ${names.join(', ')}`);
  return v as Given;
}
export function oneOf<T extends string>(v: Json | undefined, all: readonly T[], what: string): T {
  const found = all.find((x) => x === v);
  if (found === undefined) throw new ScriptError(`${what} is one of ${all.map((x) => `"${x}"`).join(', ')}`);
  return found;
}

export const finder = (m: Pick<FramingModel, 'preset' | 'customMaterials'>) => {
  const own = ownMaterials(m);
  return (id: string): Material | undefined => findMaterial(id, own);
};

/** A material by its id, or by a part of it that only one on offer has: "50x200". */
export function materialIn(model: FramingModel, v: Json | undefined): string {
  const id = textOf(v, 'a material');
  if (finder(model)(id)) return id;
  const like = offered(model).filter((m) => m.id.toLowerCase().endsWith(`-${id.toLowerCase()}`));
  if (like.length === 1) return like[0]!.id;
  throw new ScriptError(`there is no material "${id}": see materials()`);
}

/**
 * The things a command is about: an id, a role ("rafter", "container"), the name of a group ("Roof"),
 * a material, "all"; `{ role, group, material }` for all of these at once; or a list of any of them,
 * and of things as `find` gives them.
 */
export function things(model: FramingModel, what: Json | undefined): readonly Item[] {
  const { items, groups } = model;
  if (Array.isArray(what)) {
    const picked = new Set(what.flatMap((w) => things(model, w as Json).map((i) => i.id)));
    return items.filter((i) => picked.has(i.id));
  }
  if (typeof what === 'string') {
    const said = what.toLowerCase();
    const one = items.find((i) => i.id === what);
    if (one) return [one];
    if (said === 'all') return items;
    const named = new Set(groups.filter((g) => g.id === what || g.name.toLowerCase() === said).map((g) => g.id));
    const roles = [said, said.replace(/s$/, '')];
    return items.filter((i) => {
      const t = thingOf(i);
      return (
        (i.group !== undefined && named.has(i.group)) ||
        roles.includes(t.role.toLowerCase()) ||
        (t.role === CONTAINER && t.name === what) ||
        t.material === what
      );
    });
  }
  if (what !== null && typeof what === 'object') {
    const o = what as Given;
    if (typeof o.id === 'string') return items.filter((i) => i.id === o.id);
    const wanted = (['role', 'group', 'material'] as const).flatMap((k) => (o[k] === undefined ? [] : [things(model, o[k])]));
    if (wanted.length) return items.filter((i) => wanted.every((w) => w.includes(i)));
  }
  throw new ScriptError('say which things: a role like "rafter", an id, the name of a group, or "all"');
}

/** The same, but there has to be something. */
export function some(model: FramingModel, what: Json | undefined): readonly Item[] {
  const found = things(model, what);
  if (found.length) return found;
  const roles = [...new Set(model.items.map((i) => thingOf(i).role))];
  const names = model.groups.map((g) => g.name);
  throw new ScriptError(
    model.items.length
      ? `nothing here is ${JSON.stringify(what)}; there are ${[...roles, ...names].map((x) => `"${x}"`).join(', ')}`
      : 'the project is empty',
  );
}
/** The shortest way to say which things: the group they are, the one there is, or a list. */
export function whatOf(model: FramingModel, ids: readonly string[]): string | readonly string[] {
  if (ids.length === 1) return ids[0]!;
  const picked = new Set(ids);
  const group = model.items.find((i) => i.id === ids[0])?.group;
  const whole = group !== undefined && model.items.every((i) => (i.group === group) === picked.has(i.id));
  return whole ? group : ids;
}
export const idsOf = (items: readonly Item[]): ReadonlySet<string> => new Set(items.map((i) => i.id));

const WHY: Readonly<Record<string, string>> = {
  notJson: 'this is not a project',
  otherKind: 'this is not a project',
  newer: 'this was made by a newer version',
  damaged: 'something in it is missing or out of range',
};
/** Errors of the parts underneath in the words of a script. */
export function checked<T>(work: () => T): T {
  try {
    return work();
  } catch (e) {
    if (e instanceof FileError) throw new ScriptError(WHY[e.problem] ?? e.problem, undefined, e);
    if (e instanceof SpecError)
      throw new ScriptError(
        `this cannot be built: ${e.code}${e.value === undefined ? '' : ` ${Math.round(e.value)}`}${e.about ? `, for ${JSON.stringify(e.about)}` : ''}`,
        undefined,
        e,
      );
    throw e;
  }
}
