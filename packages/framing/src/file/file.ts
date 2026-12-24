import { FRAMES, GLAZING, PROFILE_SHAPES, SOILS, SPACERS, STUFFS, type Profile, type SoilId, type WindowBuild } from '@buildkit/physics';
import { CODES, FLOOR_USES, FUELS, RECUPERATORS, SUBJECTS, TIMBER } from '@buildkit/norms';
import type { Land, Pad } from '@buildkit/terrain';
import { MPH, PSF } from '@buildkit/geometry/units';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { invalidFields, type DeckSpec, type Material, type PileSpec } from '../materials/materials';
import {
  AIR_WAYS,
  DEFAULT_HEAT,
  DEFAULT_SETTINGS,
  HEAT_SOURCES,
  type EnergyPlan,
  type HeatPlan,
  MAKERS,
  PRICE_UNITS,
  ROLES,
  type Footprint,
  type Grip,
  type FramingModel,
  type Group,
  type Item,
  type LoadSite,
  type Made,
  type Notch,
  type Part,
  type Price,
  type Recipe,
  type TakeoffSettings,
} from '../model/model';
import { PART_IDS, turnBy } from '../materials/parts';
import type { PlanBox, PlanLink, PlanPile } from '../model/plan';
import { connectorOf } from '../materials/connectors';
import { CONNECTED, isSold, JOINT_KINDS, WAYS, type JointKind, type JointSpec, type JointSpecs } from '../joints';
import { DEFAULT_PARTS, DEFAULT_SPACINGS, presetFromId, type OwnPreset } from '../materials/presets';
import { LENGTH_UNITS } from '../materials/units';
import { DEFAULT_PROTECT, INSIDE, OUTSIDE, TREATMENTS, type ProtectPlan } from '../protect/plan';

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

/**
 * Version of what a project is written in, wherever it is kept: files, the library, the open session.
 * What says no version is older than 6.
 *
 * - 5: the words of the world (`world.ts`); before it, 1 to 4 were fields of the model;
 * - 6: everything in SI units. Until then snow and wind of the USA were in psf and mph, as its maps print them;
 * - 7: sizes that nobody says are worked out for the loads. Until then they were the usual ones;
 * - 8: houses may have a line that bears them along their middle, and closer nails in their walls. What was said before says the same;
 * - 9: whatever was made has a place of its own, `place`, which moving, turning and mirroring change. Until then a canopy had a
 *   side, a moved roof went back when it was made again, and what stood on a thing or under it stayed when that went;
 * - 10: what was changed by hand in something is still there when that is made again. Until then it was lost;
 * - 11: what a script made can be made again with other answers: `recipes`;
 * - 12: a terrace hangs on posts that stand there, and its piles keep away from others.
 */
export const WORLD_VERSION = 12;
/** The first with everything in SI units. */
export const IN_SI = 6;
/** The first that works sizes out. */
export const WORKED_OUT = 7;
/** The first in which things have a place. */
export const PLACED = 9;
/** The first that keeps what was changed by hand. */
export const BY_HAND = 10;
/** The first with terraces that hang on posts. */
export const ON_POSTS = 12;
export const versionOf = (raw: unknown): number => (isObject(raw) && typeof raw.solsmith === 'number' ? raw.solsmith : IN_SI - 1);

/** What was said about a site under a code, in SI units whichever version said it. */
export function siteInSi(site: unknown, code: unknown, version: number): unknown {
  if (version >= IN_SI || code !== 'us' || !isObject(site)) return site;
  const of = (v: unknown, unit: number) => (typeof v === 'number' ? v * unit : v);
  return {
    ...site,
    ...(site.snow !== undefined && { snow: of(site.snow, PSF) }),
    ...(site.wind !== undefined && { wind: of(site.wind, MPH) }),
  };
}

/** Checks a model from outside (a file, storage, the cloud) field by field; throws rather than open it half. */
export function readModel(raw: unknown, version = WORLD_VERSION): FramingModel {
  if (!isObject(raw)) return fail();
  const customMaterials = list(raw.customMaterials).map(readMaterial);
  const items = list(raw.items).map(readItem);
  if (new Set(items.map((i) => i.id)).size !== items.length) return fail();
  return {
    preset: isObject(raw.preset) ? readPreset(raw.preset) : (presetFromId(raw.preset ?? raw.region) ?? fail()),
    items,
    groups: list(raw.groups).map((g) => readGroup(g, version)),
    customMaterials,
    settings: readSettings(raw.settings),
    ...(raw.site == null ? {} : { site: readSite(siteInSi(raw.site, isObject(raw.site) && raw.site.code, version)) }),
    ...(raw.heat == null ? {} : { heat: readHeat(raw.heat) }),
    ...(raw.energy == null ? {} : { energy: readEnergy(raw.energy) }),
    ...(raw.land == null ? {} : { land: readLand(raw.land) }),
    ...(raw.joints == null ? {} : { joints: readJoints(raw.joints) }),
    ...(raw.protect == null ? {} : { protect: readProtect(raw.protect) }),
    ...(raw.recipes == null || !list(raw.recipes).length ? {} : { recipes: list(raw.recipes).map((r) => readRecipe(r, version)) }),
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
    defaults,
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

/** The size of a small thing, mm. */
const size = (v: unknown): number => {
  const n = number(v);
  return n > 0 && n <= 100_000 ? n : fail();
};

/** Checks how joints are to be made; `null` for as usual. */
export function readJoints(v: unknown): JointSpecs {
  return Object.fromEntries(
    Object.entries(object(v)).map(([kind, raw]) => {
      const ways = JOINT_KINDS.includes(kind as JointKind) ? WAYS[kind as JointKind] : fail();
      const o = object(raw);
      const whole = (n: unknown, least: number, most: number) =>
        Number.isInteger(n) && size(n) >= least && size(n) <= most ? size(n) : fail();
      const spec: JointSpec = {
        ...(o.by === undefined ? {} : { by: ways.find((w) => w === o.by) ?? fail() }),
        ...(o.d === undefined ? {} : { d: size(o.d) <= 30 ? size(o.d) : fail() }),
        ...(o.length === undefined ? {} : { length: size(o.length) <= 1000 ? size(o.length) : fail() }),
        ...(o.count === undefined ? {} : { count: whole(o.count, 1, 40) }),
        ...(o.every === undefined ? {} : { every: size(o.every) >= 20 ? size(o.every) : fail() }),
        ...(o.part === undefined ? {} : { part: readPart(o.part, kind as JointKind) }),
        ...(o.cut === undefined ? {} : { cut: typeof o.cut === 'boolean' ? o.cut : fail() }),
      };
      if (spec.part && spec.by !== 'connector') return fail();
      const by = spec.by ? [spec.by] : ways;
      return by.some((w) => isSold(w, spec)) ? [kind, spec] : fail();
    }),
  );
}

/** A connector that a kind of joint can be made with. */
function readPart(v: unknown, kind: JointKind): string {
  const part = connectorOf(text(v));
  return part && CONNECTED[kind]?.includes(part.family) ? part.id : fail();
}

function readDeck(v: unknown): DeckSpec {
  const o = object(v);
  const [least, most] = list(o.gap).map(number);
  if (least === undefined || most === undefined || least < 0 || most < least) return fail();
  return {
    gap: [least, most],
    reach: size(o.reach),
    by: o.by === 'clips' ? 'clips' : 'screws',
    ...(o.isTabled === true ? { isTabled: true } : {}),
    ...(o.lasts === 'durable' || o.lasts === 'pressure' ? { lasts: o.lasts } : {}),
  };
}
function readNotch(v: unknown): Notch {
  const o = object(v);
  const [from, to, deep] = [number(o.from), number(o.to), number(o.deep)];
  return deep !== 0 && from >= 0 && to > from ? { from, to, deep } : fail();
}
const sizesOfPart = (o: Raw): Partial<Part> => ({
  ...(o.length == null ? {} : { length: size(o.length) }),
  ...(o.d == null ? {} : { d: size(o.d) }),
  ...(o.d2 == null ? {} : { d2: size(o.d2) }),
  ...(o.flow == null ? {} : { flow: size(o.flow) }),
  ...(o.down === true ? { down: true } : {}),
});
/** Checks one item from outside. */
export function readItem(v: unknown): Item {
  const o = object(v);
  const base = { id: text(o.id), ...(o.group == null ? {} : { group: text(o.group) }) };
  if (o.kind === 'box') return { ...base, kind: 'box', name: text(o.name), origin: point(o.origin), size: point(o.size) };
  if (o.kind === 'part') {
    const part = PART_IDS.find((p) => p === o.part) ?? fail();
    return {
      ...base,
      kind: 'part',
      part,
      at: point(o.at),
      turn: turnBy(0, Math.round(number(o.turn))),
      ...sizesOfPart(o),
    };
  }
  const role = ROLES.find((r) => r === o.role) ?? fail();
  const material = text(o.material);
  if (o.kind === 'panel')
    return {
      ...base,
      kind: 'panel',
      role,
      material,
      points: ring(o.points),
      holes: list(o.holes).map(ring),
      ...(o.thickness == null ? {} : { thickness: size(o.thickness) }),
      ...(o.nails == null ? {} : { nails: size(o.nails) }),
      ...(o.is == null ? {} : { is: ([...SUBJECTS, 'none'] as const).find((s) => s === o.is) ?? fail() }),
      ...(o.use == null ? {} : { use: FLOOR_USES.find((u) => u === o.use) ?? fail() }),
    };
  if (o.kind !== 'member') return fail();
  const cut = (c: unknown) => (Math.abs(number(c)) < 89 ? number(c) : fail());
  return {
    ...base,
    kind: 'member',
    role,
    material,
    start: point(o.start),
    end: point(o.end),
    // the same half turn
    roll: o.roll === -180 ? 180 : number(o.roll),
    cutStart: cut(o.cutStart),
    cutEnd: cut(o.cutEnd),
    ...(o.cap == null ? {} : { cap: size(o.cap) }),
    ...(o.notches == null ? {} : { notches: list(o.notches).map(readNotch) }),
  };
}

function readGroup(v: unknown, version: number): Group {
  const o = object(v);
  return {
    id: text(o.id),
    name: text(o.name),
    ...(o.footprint == null ? {} : { footprint: readFootprint(object(o.footprint)) }),
    ...(o.plan == null ? {} : { plan: readPlan(o.plan) }),
    ...(o.made == null ? {} : { made: readMade(object(o.made), version) }),
  };
}

const readFootprint = (o: Raw): Footprint => ({
  origin: point(o.origin),
  length: number(o.length),
  width: number(o.width),
  top: number(o.top),
  ...(o.middle == null ? {} : { middle: number(o.middle) }),
  ...(o.piles == null ? {} : { piles: readRows(object(o.piles)) }),
});
const readRows = (o: Raw): NonNullable<Footprint['piles']> => ({ bay: size(o.bay), rows: o.rows === 3 ? 3 : 2 });

export const readGrips = (v: unknown): Grip[] =>
  list(v).map((g) => {
    const { name, along, min, max } = object(g);
    return { name: text(name), along: (['x', 'y', 'z'] as const).find((a) => a === along) ?? fail(), min: number(min), max: number(max) };
  });
/** No script a person writes is longer, characters. */
export const LONGEST_SCRIPT = 100_000;
/** The script is only read here: it runs in its interpreter and nowhere else. */
function readRecipe(v: unknown, version: number): Recipe {
  const o = object(v);
  const made = object(o.made);
  const script = text(o.script);
  const { mirror, turn, by } = o.pose == null ? {} : object(o.pose);
  return {
    id: text(o.id),
    name: text(o.name),
    script: script.length <= LONGEST_SCRIPT ? script : fail(),
    answers: object(o.answers),
    at: point(o.at),
    ...(by !== undefined && { pose: { mirror: mirror === true, turn: turnBy(0, Math.round(number(turn))), by: point(by) } }),
    ...(o.grips == null ? {} : { grips: readGrips(o.grips) }),
    made: {
      items: list(made.items).map(readItem),
      groups: list(made.groups).map((g) => {
        const { id, made: choices } = object(g);
        return { id: text(id), ...(choices != null && { made: readMade(object(choices), version) }) };
      }),
    },
  };
}

/** The choices themselves are checked when something is made of them. */
const readMade = (o: Raw, version: number): Made => {
  const [by, choice] = [MAKERS.find((m) => m === o.by) ?? fail(), object(o.with)];
  return { by, with: by === 'roof' && version < PLACED ? sideAsPlace(choice) : choice };
};

/** A canopy on the front was the roof turned about, with its left still on the left. */
export function sideAsPlace({ canopySide, ...choice }: Raw): Raw {
  if (canopySide !== 'front' || choice.shape !== 'canopy') return choice;
  const { sides, right } = choice;
  return { ...choice, place: { turn: 2 }, ...(right != null && { sides: right, right: sides }) };
}

function readPlan(v: unknown): PlanLink {
  const o = object(v);
  const last = object(o.last);
  const each = <T>(raw: unknown, read: (r: Raw) => T): Record<string, T> =>
    Object.fromEntries(Object.entries(object(raw)).map(([id, r]) => [id, read(object(r))]));
  return {
    sheet: text(o.sheet),
    last: {
      piles: each(last.piles, (p): PlanPile => ({
        x: number(p.x),
        y: number(p.y),
        top: number(p.top),
        material: text(p.material),
        length: size(p.length),
        ...(p.cap == null ? {} : { cap: size(p.cap) }),
      })),
      boxes: each(last.boxes, (b): PlanBox => ({
        x: number(b.x),
        y: number(b.y),
        z: number(b.z),
        length: size(b.length),
        width: size(b.width),
      })),
    },
  };
}

function readProfile(v: unknown): Profile {
  const o = object(v);
  const shape = PROFILE_SHAPES.find((s) => s === o.shape) ?? fail();
  if (shape === 'round') return { shape };
  if (shape === 'channel' || shape === 'beam') return { shape, web: number(o.web), flange: number(o.flange) };
  return { shape, wall: number(o.wall) };
}

function readPile(v: unknown): PileSpec {
  const o = object(v);
  const tip = (['point', 'cone', 'open', 'flat'] as const).find((t) => t === o.tip) ?? fail();
  if (o.helix == null) return { tip };
  const h = object(o.helix);
  return { tip, helix: { diameter: number(h.diameter), thickness: number(h.thickness), pitch: number(h.pitch) } };
}

export function readMaterial(v: unknown): Material {
  const o = object(v);
  const label = object(o.label);
  const base = {
    id: text(o.id),
    label: { en: text(label.en), ru: text(label.ru) },
    basis: 'custom' as const,
    ...(o.stuff == null ? {} : { stuff: STUFFS.find((s) => s === o.stuff) ?? fail() }),
    ...(o.lambda == null ? {} : { lambda: number(o.lambda) }),
  };
  const side = (key: string) => number(o[key]);
  let m: Material;
  switch (o.kind) {
    case 'stick':
      m = {
        ...base,
        kind: 'stick',
        width: side('width'),
        height: side('height'),
        stock: list(o.stock).map(number),
        ...(o.profile == null ? {} : { profile: readProfile(o.profile) }),
        ...(o.substance == null
          ? {}
          : { substance: (['wood', 'steel', 'concrete', 'plastic'] as const).find((s) => s === o.substance) ?? fail() }),
        ...(o.mass == null ? {} : { mass: number(o.mass) }),
        ...(o.coil === true ? { coil: true } : {}),
        ...(o.pile == null ? {} : { pile: readPile(o.pile) }),
        ...(o.deck == null ? {} : { deck: readDeck(o.deck) }),
      };
      break;
    case 'sheet':
    case 'slab':
      m = {
        ...base,
        kind: o.kind,
        length: side('length'),
        width: side('width'),
        thickness: side('thickness'),
        ...(o.kind === 'sheet' && o.substance === 'steel' ? { substance: 'steel' } : {}),
      } as Material;
      break;
    case 'cover':
      m = { ...base, kind: 'cover', coverWidth: side('coverWidth'), thickness: side('thickness'), maxLength: side('maxLength') };
      break;
    case 'roll':
      m = { ...base, kind: 'roll', area: side('area'), unit: o.unit === 'pack' ? 'pack' : 'roll', thickness: side('thickness') };
      break;
    case 'block':
      m = {
        ...base,
        kind: 'block',
        length: side('length'),
        width: side('width'),
        height: side('height'),
        joint: side('joint'),
        walls: list(o.walls).map(number),
      };
      break;
    case 'bulk':
      m = { ...base, kind: 'bulk', layers: list(o.layers).map(number) };
      break;
    case 'unit':
      m = {
        ...base,
        kind: 'unit',
        opening: o.opening === 'door' ? 'door' : 'window',
        thickness: side('thickness'),
        u: side('u'),
        g: side('g'),
        ...(o.build == null ? {} : { build: readBuild(o.build) }),
      };
      break;
    default:
      return fail();
  }
  return invalidFields(m).length ? fail() : m;
}

function readBuild(v: unknown): WindowBuild {
  const o = object(v);
  const known = <K extends string>(all: Readonly<Record<K, unknown>>, k: unknown): K => (Object.hasOwn(all, String(k)) ? (k as K) : fail());
  return { glass: known(GLAZING, o.glass), frame: known(FRAMES, o.frame), spacer: known(SPACERS, o.spacer) };
}

export function readSite(v: unknown): LoadSite {
  const o = object(v);
  const code = Object.values(CODES).find((c) => c.id === o.code) ?? fail();
  const load = (n: unknown, max = 0) => (n == null ? null : number(n) >= 0 && number(n) <= max ? number(n) : fail());
  return {
    code: code.id,
    snow: load(o.snow, code.site.snow.max),
    rain: load(o.rain, code.site.rain?.max),
    wind: load(o.wind, code.site.wind.max),
    terrain: code.site.terrains.find((t) => t === o.terrain) ?? fail(),
    ...(o.place == null ? {} : { place: text(o.place) }),
    ...(TIMBER[code.id].grades.some((g) => g.id === o.timber) ? { timber: text(o.timber) } : {}),
    ...(SOILS.some((s) => s === o.soil) ? { soil: o.soil as SoilId } : {}),
    ...(o.water === 'dry' || o.water === 'wet' ? { water: o.water } : {}),
    ...(o.frost == null ? {} : { frost: load(o.frost, 5)! }),
    ...(o.cargo == null ? {} : { cargo: load(o.cargo, 40)! }),
    ...(o.margin == null ? {} : { margin: load(o.margin, 2)! }),
  };
}

/** What is said about warmth; what is left out is as usual. */
export function readHeat(v: unknown): HeatPlan {
  const o = object(v);
  const d = DEFAULT_HEAT;
  const within = (n: unknown, low: number, high: number, usual: number): number =>
    n == null ? usual : number(n) >= low && number(n) <= high ? number(n) : fail();
  const whole = (n: unknown, high: number, usual: number): number =>
    n == null || Number.isInteger(n) ? within(n, 0, high, usual) : fail();
  return {
    ...(o.inside == null ? {} : { inside: within(o.inside, 5, 30, 20) }),
    ...(o.humidity == null ? {} : { humidity: within(o.humidity, 0.1, 0.95, 0.5) }),
    people: whole(o.people, 50, d.people),
    bedrooms: whole(o.bedrooms, 20, d.bedrooms),
    baths: whole(o.baths, 10, d.baths),
    toilets: whole(o.toilets, 10, d.toilets),
    air: o.air == null ? d.air : (AIR_WAYS.find((a) => a === o.air) ?? fail()),
    recuperator: o.recuperator == null ? d.recuperator : (RECUPERATORS.find((k) => k === o.recuperator) ?? fail()),
    ...(o.back == null ? {} : { back: within(o.back, 0.2, 0.98, 0.8) }),
    ...(o.power == null ? {} : { power: within(o.power, 0.05, 2, 0.45) }),
    leak: within(o.leak, 0, 20, d.leak),
    north: within(o.north, -360, 360, d.north),
    flow: within(o.flow, 25, 80, d.flow),
  };
}

/** What warms a house and what a kWh costs. */
export function readEnergy(v: unknown): EnergyPlan {
  const o = object(v);
  const typed = object(o.prices ?? {});
  const prices = FUELS.flatMap((f) => {
    const price = typed[f];
    if (price == null) return [];
    return [[f, number(price) >= 0 && number(price) <= 1e6 ? number(price) : fail()] as const];
  });
  return {
    ...(o.source == null ? {} : { source: HEAT_SOURCES.find((s) => s === o.source) ?? fail() }),
    ...(prices.length && { prices: Object.fromEntries(prices) }),
  };
}

/** What is chosen about the protection of wood. */
export function readProtect(v: unknown): ProtectPlan {
  const o = object(v);
  const own = Object.entries(object(o.own ?? {})).map(([id, t]) => [id, TREATMENTS.find((x) => x === t) ?? fail()] as const);
  return {
    outside: o.outside == null ? DEFAULT_PROTECT.outside : (OUTSIDE.find((x) => x === o.outside) ?? fail()),
    inside: o.inside == null ? DEFAULT_PROTECT.inside : (INSIDE.find((x) => x === o.inside) ?? fail()),
    ...(o.fire === true && { fire: true }),
    ...(own.length && { own: Object.fromEntries(own) }),
  };
}

/** A grid of levels from outside. */
export function readLand(v: unknown): Land {
  const o = object(v);
  const lines = (n: unknown) => (Number.isInteger(n) && (n as number) >= 2 && (n as number) <= 1000 ? (n as number) : fail());
  const [columns, rows] = [lines(o.columns), lines(o.rows)];
  const levels = list(o.levels).map((z) => (z === null ? null : number(z)));
  if (levels.length !== columns * rows || levels.every((z) => z === null)) return fail();
  const spot = object(o.at);
  return {
    name: text(o.name),
    step: size(o.step),
    columns,
    rows,
    levels,
    at: { x: number(spot.x), y: number(spot.y) },
    turn: number(o.turn),
    zero: number(o.zero),
    ...(o.pad == null ? {} : { pad: readPad(o.pad) }),
  };
}

function readPad(v: unknown): Pad {
  const o = object(v);
  const place = (p: unknown) => ({ x: number(object(p).x), y: number(object(p).y) });
  const [min, max, bank] = [place(o.min), place(o.max), number(o.bank)];
  if (!(max.x > min.x && max.y > min.y && bank >= 0 && bank <= 20)) return fail();
  return { min, max, level: number(o.level), bank };
}

export function readSettings(v: unknown): TakeoffSettings {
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
    ...(o.trim != null && within(o.trim, 200, 0) > 0 && { trim: within(o.trim, 200, 0) }),
    fasteners: o.fasteners !== false,
    currency: typeof o.currency === 'string' ? o.currency : '',
    prices,
  };
}
