import { invalidFields, type Material } from './materials';
import { DEFAULT_SETTINGS, PRICE_UNITS, ROLES, type FramingModel, type Group, type Item, type Price, type TakeoffSettings } from './model';
import { DEFAULT_PARTS, DEFAULT_SPACINGS, presetFromId, type OwnPreset, type PresetDefaults } from './presets';
import { LENGTH_UNITS } from './units';
import { vec, type Vec3 } from './vec3';

export const FILE_KIND = 'buildkit.framing';
/** 2: presets; 1 had a `region` in their place. */
export const FILE_VERSION = 2;

/** Why a file cannot be opened. */
export type FileProblem = 'notJson' | 'otherKind' | 'newer' | 'damaged';

export class FileError extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem) {
    super(problem);
    this.name = 'FileError';
    this.problem = problem;
  }
}

export const toFile = (name: string, model: FramingModel): string =>
  JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, name, model }, null, 1);

export function fromFile(text: string): { name: string; model: FramingModel } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileError('notJson');
  }
  if (!isObject(raw) || raw.kind !== FILE_KIND) throw new FileError('otherKind');
  if (typeof raw.version !== 'number' || raw.version > FILE_VERSION) throw new FileError('newer');
  return { name: typeof raw.name === 'string' ? raw.name : '', model: readModel(raw.model) };
}

/** Checks a model from outside (a file, storage, the cloud) field by field; throws rather than open it half. */
export function readModel(raw: unknown): FramingModel {
  if (!isObject(raw)) return fail();
  const customMaterials = list(raw.customMaterials).map(readMaterial);
  const items = list(raw.items).map(readItem);
  if (new Set(items.map((i) => i.id)).size !== items.length) return fail();
  return {
    preset: isObject(raw.preset) ? readPreset(raw.preset) : (presetFromId(raw.preset ?? raw.region) ?? fail()),
    items,
    groups: list(raw.groups).map(readGroup),
    customMaterials,
    settings: readSettings(raw.settings),
  };
}

/** Checks an own preset from outside the same way. */
export function readPreset(raw: unknown): OwnPreset {
  const o = object(raw);
  const defaults: Record<string, string | number | null> = {};
  const given = object(o.defaults ?? {});
  for (const k of DEFAULT_PARTS) if (given[k] !== undefined) defaults[k] = given[k] === null ? null : text(given[k]);
  for (const k of DEFAULT_SPACINGS) if (given[k] !== undefined) defaults[k] = Math.min(12_000, Math.max(50, number(given[k])));
  return {
    id: text(o.id),
    name: text(o.name),
    base: presetFromId(o.base) ?? fail(),
    defaults: defaults as Partial<PresetDefaults>,
    hidden: list(o.hidden).map(text),
    added: list(o.added).map(readMaterial),
    grade: o.grade == null ? null : text(o.grade),
    units: LENGTH_UNITS.find((u) => u === o.units) ?? fail(),
    currency: text(o.currency),
    priceUnit: PRICE_UNITS.find((u) => u === o.priceUnit) ?? fail(),
  };
}

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (): never => {
  throw new FileError('damaged');
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : fail());
const object = (v: unknown): Raw => (isObject(v) ? v : fail());
const text = (v: unknown): string => (typeof v === 'string' ? v : fail());
/** 1000 km: anything beyond is a damaged number, and would break the view. */
const number = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9 ? v : fail());
const point = (v: unknown): Vec3 => {
  const o = object(v);
  return vec(number(o.x), number(o.y), number(o.z));
};
const ring = (v: unknown): Vec3[] => {
  const r = list(v).map(point);
  return r.length >= 3 ? r : fail();
};

function readItem(v: unknown): Item {
  const o = object(v);
  const base = { id: text(o.id), ...(o.group == null ? {} : { group: text(o.group) }) };
  if (o.kind === 'box') return { ...base, kind: 'box', name: text(o.name), origin: point(o.origin), size: point(o.size) };
  const role = ROLES.find((r) => r === o.role) ?? fail();
  const material = text(o.material);
  if (o.kind === 'panel') return { ...base, kind: 'panel', role, material, points: ring(o.points), holes: list(o.holes).map(ring) };
  if (o.kind !== 'member') return fail();
  const cut = (c: unknown) => (Math.abs(number(c)) < 89 ? number(c) : fail());
  return {
    ...base,
    kind: 'member',
    role,
    material,
    start: point(o.start),
    end: point(o.end),
    roll: number(o.roll),
    cutStart: cut(o.cutStart),
    cutEnd: cut(o.cutEnd),
  };
}

function readGroup(v: unknown): Group {
  const o = object(v);
  const g = { id: text(o.id), name: text(o.name) };
  if (o.footprint == null) return g;
  const f = object(o.footprint);
  return { ...g, footprint: { origin: point(f.origin), length: number(f.length), width: number(f.width), top: number(f.top) } };
}

function readMaterial(v: unknown): Material {
  const o = object(v);
  const label = object(o.label);
  const base = { id: text(o.id), label: { en: text(label.en), ru: text(label.ru) }, basis: 'custom' as const };
  const size = (key: string) => number(o[key]);
  let m: Material;
  switch (o.kind) {
    case 'stick':
      m = { ...base, kind: 'stick', width: size('width'), height: size('height'), stock: list(o.stock).map(number) };
      break;
    case 'sheet':
    case 'slab':
      m = { ...base, kind: o.kind, length: size('length'), width: size('width'), thickness: size('thickness') };
      break;
    case 'cover':
      m = { ...base, kind: 'cover', coverWidth: size('coverWidth'), thickness: size('thickness'), maxLength: size('maxLength') };
      break;
    case 'roll':
      m = { ...base, kind: 'roll', area: size('area'), unit: o.unit === 'pack' ? 'pack' : 'roll', thickness: size('thickness') };
      break;
    default:
      return fail();
  }
  return invalidFields(m).length ? fail() : m;
}

function readSettings(v: unknown): TakeoffSettings {
  const o = object(v);
  const prices: Record<string, Price> = {};
  for (const [id, p] of Object.entries(object(o.prices ?? {}))) {
    const raw = object(p);
    const per = PRICE_UNITS.find((u) => u === raw.per) ?? fail();
    prices[id] = { value: number(raw.value), per };
  }
  const within = (n: unknown, max: number, fallback: number) => (n == null ? fallback : Math.min(max, Math.max(0, number(n))));
  return {
    kerf: within(o.kerf, 50, DEFAULT_SETTINGS.kerf),
    sheetWaste: within(o.sheetWaste, 100, DEFAULT_SETTINGS.sheetWaste),
    maxStock: o.maxStock == null ? null : number(o.maxStock),
    fasteners: o.fasteners !== false,
    currency: typeof o.currency === 'string' ? o.currency : '',
    prices,
  };
}
