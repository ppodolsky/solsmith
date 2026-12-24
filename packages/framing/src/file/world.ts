import type { Subject, FloorUse } from '@buildkit/norms';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { FileError, readModel, WORLD_VERSION } from './file';
import {
  DEFAULT_SETTINGS,
  type FramingModel,
  type Group,
  type Item,
  type LoadSite,
  type Part,
  type Recipe,
  type TakeoffSettings,
} from '../model/model';
import { materialName } from '../materials/materials';
import { PART_IDS, type PartId } from '../materials/parts';
import { findMaterial } from '../materials/presets';
import { ownMaterials } from '../model/swap';

/**
 * The state of the world as text: what stands where, on what land and under which code. The same
 * words are used in files, in scripts and in answers to them, so whoever can read one, a person or an
 * assistant, can read and write them all.
 */

/** x, y, z in mm. */
export type At = readonly [number, number, number];

/** One thing. What it is, is its `role`; what is as usual is left out. */
export interface Thing {
  readonly id: string;
  /** Of a stick or a surface what it does ("rafter", "covering"); else "container", or the name of a piece of hardware. */
  readonly role: string;
  readonly group?: string;
  readonly material?: string;
  /** A stick. */
  readonly from?: At;
  readonly to?: At;
  readonly roll?: number;
  readonly cutStart?: number;
  readonly cutEnd?: number;
  /** Side of the plate on a pile. */
  readonly cap?: number;
  /** Cut out of the larger side of a board: from and to along it, and how deep, below zero from its other edge. */
  readonly notches?: readonly At[];
  /** A surface: its corners, anticlockwise seen from outside. */
  readonly points?: readonly At[];
  readonly holes?: readonly (readonly At[])[];
  /** Of masonry and of what is poured. */
  readonly thickness?: number;
  /** mm between nails at the edges of sheets. */
  readonly nails?: number;
  /** What a building code should take it for. */
  readonly countsAs?: Subject | 'none';
  readonly usedAs?: FloorUse;
  /** A container or hardware: its lower corner, or its reference point. */
  readonly at?: At;
  readonly name?: string;
  readonly size?: At;
  /** Quarter turns, and the length of a bolt. */
  readonly turn?: number;
  readonly length?: number;
  /** Ø of what goes on a duct, and the other one of it; or the width and the height of a grille. */
  readonly d?: number;
  readonly d2?: number;
  /** m³/h a valve or a fan is set to; and whether it looks down from a ceiling. */
  readonly flow?: number;
  readonly down?: true;
}

const tidy = (n: number) => {
  const r = Math.round(n * 1e4) / 1e4;
  return Object.is(r, -0) ? 0 : r;
};
export const at = (p: Vec3): At => [tidy(p.x), tidy(p.y), tidy(p.z)];

export const CONTAINER = 'container';

const sizesOfPart = (p: Part): Partial<Thing> => ({
  ...(p.length && { length: tidy(p.length) }),
  ...(p.d && { d: tidy(p.d) }),
  ...(p.d2 && { d2: tidy(p.d2) }),
  ...(p.flow && { flow: tidy(p.flow) }),
  ...(p.down && { down: true }),
});
/** An item in the words of the world. */
export function thingOf(i: Item): Thing {
  const base = { id: i.id, ...(i.group === undefined ? {} : { group: i.group }) };
  switch (i.kind) {
    case 'box':
      return { role: CONTAINER, ...base, name: i.name, at: at(i.origin), size: at(i.size) };
    case 'part':
      return {
        role: i.part,
        ...base,
        at: at(i.at),
        ...(i.turn && { turn: i.turn }),
        ...sizesOfPart(i),
      };
    case 'panel':
      return {
        role: i.role,
        ...base,
        material: i.material,
        points: i.points.map(at),
        ...(i.holes.length && { holes: i.holes.map((h) => h.map(at)) }),
        ...(i.thickness && { thickness: tidy(i.thickness) }),
        ...(i.nails && { nails: tidy(i.nails) }),
        ...(i.is && { countsAs: i.is }),
        ...(i.use && { usedAs: i.use }),
      };
    case 'member':
      return {
        role: i.role,
        ...base,
        material: i.material,
        from: at(i.start),
        to: at(i.end),
        ...(i.roll && { roll: Math.round(i.roll * 1e6) / 1e6 }),
        ...(i.cutStart && { cutStart: Math.round(i.cutStart * 1e6) / 1e6 }),
        ...(i.cutEnd && { cutEnd: Math.round(i.cutEnd * 1e6) / 1e6 }),
        ...(i.cap && { cap: tidy(i.cap) }),
        ...(i.notches?.length && { notches: i.notches.map((n): At => [tidy(n.from), tidy(n.to), tidy(n.deep)]) }),
      };
  }
}

type Raw = Readonly<Record<string, unknown>>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const point = (v: unknown): unknown =>
  Array.isArray(v) && v.length === 3 ? { x: v[0] as unknown, y: v[1] as unknown, z: v[2] as unknown } : v;
const notch = (v: unknown): unknown =>
  Array.isArray(v) && v.length === 3 ? { from: v[0] as unknown, to: v[1] as unknown, deep: v[2] as unknown } : v;

/** A thing as `readItem` of files expects it; what is wrong in it is found there. */
export function rawItem(t: Raw): Raw {
  const base = { id: t.id, group: t.group };
  if (t.role === CONTAINER) return { ...base, kind: 'box', name: t.name ?? CONTAINER, origin: point(t.at), size: point(t.size) };
  if (PART_IDS.includes(t.role as PartId))
    return {
      ...base,
      kind: 'part',
      part: t.role,
      at: point(t.at),
      turn: t.turn ?? 0,
      length: t.length,
      d: t.d,
      d2: t.d2,
      flow: t.flow,
      down: t.down,
    };
  const what = { ...base, role: t.role, material: t.material };
  if (t.points !== undefined) {
    const ring = (r: unknown) => (Array.isArray(r) ? r.map(point) : r);
    return {
      ...what,
      kind: 'panel',
      points: ring(t.points),
      holes: Array.isArray(t.holes) ? t.holes.map(ring) : [],
      thickness: t.thickness,
      nails: t.nails,
      is: t.countsAs,
      use: t.usedAs,
    };
  }
  return { ...what, kind: 'member', start: point(t.from), end: point(t.to), roll: t.roll ?? 0, cutStart: t.cutStart ?? 0, cutEnd: t.cutEnd ?? 0, cap: t.cap, notches: Array.isArray(t.notches) ? t.notches.map(notch) : t.notches }; // prettier-ignore
}

const ABOUT =
  'A building project of Solsmith. Lengths in mm, angles in degrees, snow in kPa, wind in kPa or m/s, whichever the code of building goes by, frost in m; x goes right, y goes away, z goes up, and the ground is at z 0 unless there is land. ' +
  'Each thing has a role; sticks run from one point to another along their middle line, surfaces have corners. "names" explains the materials and is not read back.';

export interface World {
  readonly solsmith: number;
  readonly about: string;
  readonly name: string;
  /** Whose standard sizes it uses. */
  readonly sizes: FramingModel['preset'];
  readonly site?: LoadSite;
  /** Who lives there, how it is aired and heated. */
  readonly heat?: FramingModel['heat'];
  /** What warms it, and money for a kWh. */
  readonly energy?: FramingModel['energy'];
  readonly land?: FramingModel['land'];
  readonly joints?: FramingModel['joints'];
  /** How wood is protected and finished. */
  readonly protect?: FramingModel['protect'];
  readonly things: readonly Thing[];
  /** What was made together, by id. */
  readonly groups: Readonly<Record<string, Omit<Group, 'id'>>>;
  /** What scripts made, by id: the script, the answers to its questions, and how it came out. */
  readonly recipes?: Readonly<Record<string, Said>>;
  readonly materials: FramingModel['customMaterials'];
  readonly names: Readonly<Record<string, string>>;
  readonly settings: Partial<TakeoffSettings>;
}

/** A recipe in these words; its pieces are things like all the others. */
type Said = Omit<Recipe, 'id' | 'made'> & {
  readonly made: { readonly things: readonly Thing[]; readonly groups: Recipe['made']['groups'] };
};
export const recipesSaid = (recipes: readonly Recipe[]): Readonly<Record<string, Said>> =>
  Object.fromEntries(
    recipes.map(({ id, made: { items, groups }, ...r }) => [id, { ...r, made: { things: items.map(thingOf), groups } }] as const),
  );
/** Back again, to be checked like the rest of a file. */
export const recipesOf = (said: Readonly<Record<string, unknown>>): readonly unknown[] =>
  Object.entries(said).map(([id, r]) => {
    const { things, groups } = (isObject(r) && isObject(r.made) ? r.made : {}) as { things?: unknown; groups?: unknown };
    return {
      ...(isObject(r) ? r : {}),
      id,
      made: { items: Array.isArray(things) ? things.map((t: unknown) => (isObject(t) ? rawItem(t) : t)) : undefined, groups },
    };
  });

/** The whole project in the words of the world. */
export function worldOf(name: string, m: FramingModel): World {
  const own = ownMaterials(m);
  const used = [...new Set(m.items.flatMap((i) => ('material' in i ? [i.material] : [])))];
  const names = used.flatMap((id) => {
    const x = findMaterial(id, own);
    return x ? [[id, materialName(x, 'en')] as const] : [];
  });
  const changed = Object.entries(m.settings).filter(
    ([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULT_SETTINGS[k as keyof TakeoffSettings]),
  );
  return {
    solsmith: WORLD_VERSION,
    about: ABOUT,
    name,
    sizes: m.preset,
    ...(m.site && { site: m.site }),
    ...(m.heat && { heat: m.heat }),
    ...(m.energy && { energy: m.energy }),
    ...(m.land && { land: m.land }),
    ...(m.joints && { joints: m.joints }),
    ...(m.protect && { protect: m.protect }),
    things: m.items.map(thingOf),
    groups: Object.fromEntries(m.groups.map(({ id, ...g }) => [id, g])),
    ...(m.recipes?.length && { recipes: recipesSaid(m.recipes) }),
    materials: m.customMaterials,
    names: Object.fromEntries(names),
    settings: Object.fromEntries(changed),
  };
}

/** Back from text or from an answer of an assistant; checked field by field like any file. */
export function modelOf(raw: unknown): { name: string; model: FramingModel } {
  if (!isObject(raw) || typeof raw.solsmith !== 'number') throw new FileError('otherKind');
  if (raw.solsmith > WORLD_VERSION) throw new FileError('newer');
  if (!Array.isArray(raw.things) || !raw.things.every(isObject)) throw new FileError('damaged');
  const groups = isObject(raw.groups) ? raw.groups : {};
  const model = readModel(
    {
      preset: raw.sizes,
      items: raw.things.map(rawItem),
      groups: Object.entries(groups).map(([id, g]) => ({ ...(isObject(g) ? g : {}), id })),
      customMaterials: raw.materials ?? [],
      settings: raw.settings ?? {},
      site: raw.site,
      heat: raw.heat,
      energy: raw.energy,
      land: raw.land,
      joints: raw.joints,
      protect: raw.protect,
      recipes: isObject(raw.recipes) ? recipesOf(raw.recipes) : undefined,
    },
    raw.solsmith,
  );
  return { name: typeof raw.name === 'string' ? raw.name : '', model };
}

/** One thing to a line, so that it can be read, searched and compared. */
export function writeWorld(w: World): string {
  const lines = (list: readonly unknown[]) => (list.length ? `[\n  ${list.map((x) => JSON.stringify(x)).join(',\n  ')}\n ]` : '[]');
  const parts = Object.entries(w).map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) ? lines(v) : JSON.stringify(v)}`);
  return `{\n${parts.join(',\n')}\n}\n`;
}

export const toFile = (name: string, model: FramingModel): string => writeWorld(worldOf(name, model));

/** How projects were saved before the world had words of its own: versions 1 to 4. */
const OLD = { kind: 'buildkit.framing', version: 4 } as const;

/** Reads a saved project of any version. */
export function fromFile(text: string): { name: string; model: FramingModel } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileError('notJson');
  }
  if (!isObject(raw) || raw.kind !== OLD.kind) return modelOf(raw);
  if (typeof raw.version !== 'number' || raw.version > OLD.version) throw new FileError('newer');
  return { name: typeof raw.name === 'string' ? raw.name : '', model: readModel(raw.model, raw.version) };
}

export const pointOf = (a: At): Vec3 => vec(a[0], a[1], a[2]);
