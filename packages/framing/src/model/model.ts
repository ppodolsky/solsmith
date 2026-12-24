import type { GroundWater, SoilId } from '@buildkit/physics';
import type { CodeId, FloorUse, Fuel, RecuperatorKind, Site, Subject } from '@buildkit/norms';
import type { Land } from '@buildkit/terrain';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { JointSpecs } from '../joints';
import type { Material } from '../materials/materials';
import type { PartId } from '../materials/parts';
import type { ProtectPlan } from '../protect/plan';
import type { PlanLink } from './plan';
import type { Pose } from './pose';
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
  // what walls are built of, and what goes on them
  'masonry',
  'course',
  'furring', // battens on walls and ceilings
  'cladding',
  'lining',
  'vapour',
  'window',
  'door',
  // in and under the ground
  'slab',
  'cushion',
  'rebar',
  'pipe',
  'probe',
  // of a terrace: what is walked on, what keeps people on it, and stairs
  'decking',
  'rail',
  'step',
  // air goes through it
  'duct',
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
  /** Cut out of a board from its edges, all through it. */
  readonly notches?: readonly Notch[];
}
/** Along a board from its start, and how deep into its larger side: from the side `up` points to when above zero, mm. */
export interface Notch {
  readonly from: number;
  readonly to: number;
  readonly deep: number;
}

/** A flat surface covered with a sheet material; `points` run anticlockwise seen from outside. */
export interface Panel extends ItemBase {
  readonly kind: 'panel';
  readonly role: Role;
  readonly material: string;
  readonly points: readonly Vec3[];
  readonly holes: readonly (readonly Vec3[])[];
  /** Of masonry and of what is poured, mm; everything else is as thick as it is sold. */
  readonly thickness?: number;
  /** Of boards that brace a wall: nails at their edges, mm apart; as the code for houses says when left out. */
  readonly nails?: number;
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
  /** Length of a bolt, and of what goes through a wall, mm. */
  readonly length?: number;
  /** Ø of what goes on a duct, or how wide a grille is, mm. */
  readonly d?: number;
  /** Ø of the branch of a tee and of the narrow end of a reducer, or how high a grille is, mm. */
  readonly d2?: number;
  /** m³/h an outlet is set to. */
  readonly flow?: number;
  /** It looks down in place of to its side. */
  readonly down?: true;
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
  /** Of a house wider than its boards are long: from its front to the beam along the middle, whose top is level with the walls, mm. */
  readonly middle?: number;
  /** Where piles go under the floor of a house: in so many rows along its front, no further apart along them than `bay`, mm. */
  readonly piles?: { readonly bay: number; readonly rows: 2 | 3 };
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
export const MAKERS = ['roof', 'house', 'piles', 'loop', 'terrace', 'ducts'] as const;
export interface Made {
  readonly by: (typeof MAKERS)[number];
  readonly with: Readonly<Record<string, unknown>>;
}

/** A length that something made can be pulled to: along its own X to the right, Y to the back, or up. */
export interface Grip {
  /** The choice, or the words of the question. */
  readonly name: string;
  readonly along: 'x' | 'y' | 'z';
  readonly min: number;
  readonly max: number;
}
/** What a script made, with all it takes to make it again with other answers to its questions. */
export interface Recipe {
  readonly id: string;
  readonly name: string;
  readonly script: string;
  readonly answers: Readonly<Record<string, unknown>>;
  /** Where the first thing went that nothing said a place for. */
  readonly at: Vec3;
  /** Where all of it was taken since, by a move, a turn or a mirror. */
  readonly pose?: Pose;
  /** Questions whose answer is how long all of it is one way. */
  readonly grips?: readonly Grip[];
  /** How it came out. What is not so any more was changed by hand. */
  readonly made: {
    /** Pieces, but for those of groups that have choices of their own. */
    readonly items: readonly Item[];
    readonly groups: readonly Pick<Group, 'id' | 'made'>[];
  };
}

export interface TakeoffSettings {
  /** Saw cut, mm. */
  readonly kerf: number;
  /** Extra on sheets, membrane and insulation for offcuts and laps, %. */
  readonly sheetWaste: number;
  /** Longest stick that can be delivered or carried, mm; null for no limit. */
  readonly maxStock: number | null;
  /** Taken off a crooked end of every stick before measuring, mm; left out, it comes out of what is left over. */
  readonly trim?: number;
  /** Whether rough fastener counts are added to the list. */
  readonly fasteners: boolean;
  /** Empty: the preset's. */
  readonly currency: string;
  /** By material, fastener, or order line (a price per piece belongs to one length); empty until the user types them. */
  readonly prices: Readonly<Record<string, Price>>;
}

/** `bf`: a board foot; `ft`: a running foot; `t`: a tonne. */
/** What goods are sold by. This is not a measure of the project but part of a price, so it stays as the shop says it. */
export const PRICE_UNITS = ['m3', 'm2', 'm', 'pcs', 'bf', 'ft', 'ft2', 'yd3', 'kg', 't', 'lb', 'l', 'gal'] as const;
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
  /** How wet that gets, by where the land lies; left out where it is as usual. */
  readonly water?: Exclude<GroundWater, 'usual'>;
  /** How deep the soil freezes, m, when the user knows it. */
  readonly frost?: number;
  /** Weight of a container with what is in it, t; its rating when left out. */
  readonly cargo?: number;
  /** Strength wanted on top of the safety factors of the code: 0.25 for a quarter more. */
  readonly margin?: number;
}

/** How the air in a house is changed: by itself through ducts that rise, by fans, or by fans that give its heat back. */
export const AIR_WAYS = ['natural', 'fans', 'recuperator'] as const;
export type AirWay = (typeof AIR_WAYS)[number];

/** What is said about the warmth of the houses of a project; the rest is worked out. */
export interface HeatPlan {
  /** °C of the rooms, and how damp they are, 0–1, when it is not as the code has it. */
  readonly inside?: number;
  readonly humidity?: number;
  readonly people: number;
  readonly bedrooms: number;
  readonly baths: number;
  readonly toilets: number;
  readonly air: AirWay;
  readonly recuperator: RecuperatorKind;
  /** From its data sheet, when it is known: the share of heat it gives back, and Wh of electricity for a m³ of air. */
  readonly back?: number;
  readonly power?: number;
  /** How often an hour the air changes at 50 Pa, when it is blown through the leaks to try them. */
  readonly leak: number;
  /** Where north is, ° clockwise from the far side of the drawing. */
  readonly north: number;
  /** °C of the heating water on the coldest day: about 35 for floors, 55 for radiators. */
  readonly flow: number;
}
export const DEFAULT_HEAT: HeatPlan = {
  people: 3,
  bedrooms: 2,
  baths: 1,
  toilets: 1,
  air: 'recuperator',
  recuperator: 'counter',
  leak: 2,
  north: 0,
  flow: 35,
};

/** What can warm a house beside a loop in the ground, which is drawn. */
export const HEAT_SOURCES = ['electric', 'air', 'gas', 'pellets', 'district'] as const;
export type HeatSource = (typeof HEAT_SOURCES)[number];
/** What is said about the energy of a house; what is left out is as usual in its country. */
export interface EnergyPlan {
  readonly source?: HeatSource;
  /** Money for a kWh, in that of the project. */
  readonly prices?: Readonly<Partial<Record<Fuel, number>>>;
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
  /** Left out until somebody has said something about warmth. */
  readonly heat?: HeatPlan;
  /** What warms it and what a kWh costs, where that is not as usual. */
  readonly energy?: EnergyPlan;
  /** The surveyed ground it stands on; level at 0 when left out. */
  readonly land?: Land;
  /** How sticks are fastened, where that is not as usual. */
  readonly joints?: JointSpecs;
  /** How wood is protected and finished; left out, nothing of it is ordered. */
  readonly protect?: ProtectPlan;
  /** What scripts made; left out when nothing is. */
  readonly recipes?: readonly Recipe[];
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
