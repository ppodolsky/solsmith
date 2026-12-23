import type { SoilId } from '@buildkit/physics';
import type { CodeId, FloorUse, Site, Subject } from '@buildkit/norms';
import type { Land } from '@buildkit/terrain';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { JointSpecs } from '../joints';
import type { Material } from '../materials/materials';
import type { PartId } from '../materials/parts';
import type { PlanLink } from './plan';
import type { BuiltInId, OwnPreset } from '../materials/presets';

/** What a piece does — for names, colours and the order list, never for calculations. */
export const ROLES = [
  'stick',
  'surface',
  'rafter',
  'beam',
  'plate',
  'post',
  'ridge',
  'tie',
  'batten',
  'counterBatten',
  'fascia',
  'stud',
  'header',
  'sill',
  'joist',
  'covering',
  'sheathing',
  'membrane',
  'insulation',
  'pile',
] as const;
export type Role = (typeof ROLES)[number];

interface ItemBase {
  readonly id: string;
  /** Items made together (one roof, one house) share a group. */
  readonly group?: string;
}

/** A stick: a section swept along its centre line. A pile's tip is at its lower end. */
export interface Member extends ItemBase {
  readonly kind: 'member';
  readonly role: Role;
  readonly material: string;
  readonly start: Vec3;
  readonly end: Vec3;
  /** Turn about the centre line, degrees. At 0 the larger side stands up (see `memberFrame`). */
  readonly roll: number;
  /** End cuts, degrees from square, in the plane of the larger side. */
  readonly cutStart: number;
  readonly cutEnd: number;
  /** Side of the square plate on the head of a pile, mm. */
  readonly cap?: number;
}

/** A flat surface covered with a sheet material; `points` run anticlockwise seen from outside. */
export interface Panel extends ItemBase {
  readonly kind: 'panel';
  readonly role: Role;
  readonly material: string;
  readonly points: readonly Vec3[];
  readonly holes: readonly (readonly Vec3[])[];
  /** What building codes should take it for; worked out from its place when left out (see `regulated`). */
  readonly is?: Subject | 'none';
  /** What a floor is used for; a home when left out. */
  readonly use?: FloorUse;
}

/** Something that is already there (a container): drawn and snapped to, never ordered. */
export interface Box extends ItemBase {
  readonly kind: 'box';
  readonly name: string;
  readonly origin: Vec3;
  readonly size: Vec3;
}

/** Quarter turns about the vertical, anticlockwise from above. */
export type Turn = 0 | 1 | 2 | 3;

/** A piece of hardware bought whole: a clamp, a bracket, a bolt. */
export interface Part extends ItemBase {
  readonly kind: 'part';
  readonly part: PartId;
  /** Its reference point, see `parts`. */
  readonly at: Vec3;
  /** Which way its face looks: 0 is +Y. */
  readonly turn: Turn;
  /** Length of a bolt, mm. */
  readonly length?: number;
}

export type Item = Member | Panel | Box | Part;

/** The material of an item; containers and hardware have none. */
export const materialOf = (i: Item): string | null => (i.kind === 'member' || i.kind === 'panel' ? i.material : null);

/** Where a roof can sit: a rectangle in plan and the level of its top. */
export interface Footprint {
  readonly origin: Vec3;
  readonly length: number;
  readonly width: number;
  /** Level of the bearing surface. */
  readonly top: number;
}

export interface Group {
  readonly id: string;
  readonly name: string;
  readonly footprint?: Footprint;
  /** The 2D drawing these items come from, and how both looked when they last matched. */
  readonly plan?: PlanLink;
  /** What it was made of by the command of this name, to make it again with a difference. */
  readonly made?: Made;
}
export const MAKERS = ['roof', 'house', 'piles'] as const;
export interface Made {
  readonly by: (typeof MAKERS)[number];
  readonly with: Readonly<Record<string, unknown>>;
}

export interface TakeoffSettings {
  /** Saw cut, mm. */
  readonly kerf: number;
  /** Extra on sheets, membrane and insulation for offcuts and laps, %. */
  readonly sheetWaste: number;
  /** Longest stick that can be delivered or carried, mm; null for no limit. */
  readonly maxStock: number | null;
  /** Whether rough fastener counts are added to the list. */
  readonly fasteners: boolean;
  /** Empty: the preset's. */
  readonly currency: string;
  /** By material, fastener, or order line (a price per piece belongs to one length); empty until the user types them. */
  readonly prices: Readonly<Record<string, Price>>;
}

/** `bf`: a board foot; `ft`: a running foot; `t`: a tonne. */
export const PRICE_UNITS = ['m3', 'm2', 'm', 'pcs', 'bf', 'ft', 'kg', 't', 'lb'] as const;
export type PriceUnit = (typeof PRICE_UNITS)[number];

export interface Price {
  readonly value: number;
  readonly per: PriceUnit;
}

/** Where the thing will stand, and the code that says what that means. */
export interface LoadSite extends Site {
  readonly code: CodeId;
  /** Name of the town the snow was taken for. */
  readonly place?: string;
  /** Grade of the structural timber, by the code's own list; its usual one when left out. */
  readonly timber?: string;
  /** The weakest soil down to the blades of the piles; left out until somebody has looked. */
  readonly soil?: SoilId;
  /** How deep the soil freezes, m, when the user knows it. */
  readonly frost?: number;
  /** Weight of a container with what is in it, t; its rating when left out. */
  readonly cargo?: number;
  /** Strength wanted on top of the safety factors of the code: 0.25 for a quarter more. */
  readonly margin?: number;
}

export interface FramingModel {
  /** Whose sizes and habits it uses. An own preset travels inside, so a file opens the same anywhere. */
  readonly preset: BuiltInId | OwnPreset;
  readonly items: readonly Item[];
  readonly groups: readonly Group[];
  readonly customMaterials: readonly Material[];
  readonly settings: TakeoffSettings;
  /** Left out until the user has opened the loads. */
  readonly site?: LoadSite;
  /** The surveyed ground it stands on; level at 0 when left out. */
  readonly land?: Land;
  /** How sticks are fastened, where that is not as usual. */
  readonly joints?: JointSpecs;
}

export const DEFAULT_SETTINGS: TakeoffSettings = {
  kerf: 4,
  sheetWaste: 10,
  maxStock: null,
  fasteners: true,
  currency: '',
  prices: {},
};

export const emptyModel = (preset: FramingModel['preset'] = 'ru'): FramingModel => ({
  preset,
  items: [],
  groups: [],
  customMaterials: [],
  settings: DEFAULT_SETTINGS,
});
