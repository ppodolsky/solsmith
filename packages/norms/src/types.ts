import type { DocId } from './library/docs';

/** What a surface is to a building code: this alone decides which clauses apply to it. */
export const SUBJECTS = ['roof', 'canopy', 'wall', 'floor', 'fence'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** What people do on a floor. */
export const FLOOR_USES = ['home', 'office', 'crowd', 'balcony', 'attic'] as const;
export type FloorUse = (typeof FLOOR_USES)[number];

export type CodeId = 'ru' | 'eu' | 'us' | 'ca';

/** Weight per m² of the surface itself, kPa; codes trust these materials to a different degree. */
export interface OwnWeight {
  readonly steel: number;
  readonly wood: number;
  readonly other: number;
}

/** A surface as the codes see it. Metres, degrees, kPa. */
export interface Surface {
  readonly subject: Subject;
  /** Floors only. */
  readonly use: FloorUse;
  /** Of a roof or a canopy: one slope, two falling away from a ridge, or two falling to a valley. */
  readonly shape: 'mono' | 'gable' | 'valley';
  /** From level. */
  readonly slope: number;
  /** Highest point above the ground. */
  readonly top: number;
  /** Middle of its height above the ground. */
  readonly mid: number;
  /** Level size along the eaves, or the length of a wall. */
  readonly length: number;
  /** Plan size of the whole roof square to the eaves, both slopes. */
  readonly depth: number;
  /** Something solid under a canopy stops the wind (a container, a stack). */
  readonly blocked: boolean;
  readonly weight: OwnWeight;
}

/**
 * Where it stands, in the units of the code's own maps (`Code.site`). Null until the user has looked
 * it up: a guess would look like a result.
 */
export interface Site {
  readonly snow: number | null;
  /** Rain on snow; Canada only. */
  readonly rain: number | null;
  readonly wind: number | null;
  readonly terrain: string;
}

export interface Ref {
  readonly doc: DocId;
  /** As numbered there. `T`: a table, `F`: a figure, in brackets: a formula, bare: a clause. */
  readonly clause: string;
}

export const LOAD_KINDS = ['dead', 'live', 'snow', 'drift', 'windDown', 'windUp', 'edge'] as const;
/**
 * `drift`: snow blown to one slope. `windDown` presses on the surface, `windUp` pulls it off, both
 * over what a rafter or a stud carries; `edge` pulls at the edges and corners, where fasteners go first.
 */
export type LoadKind = (typeof LOAD_KINDS)[number];

/**
 * A load as the code states it, before safety factors. Own weight, snow and people are per m² of
 * plan and wind per m² of surface; along the vertical both add up per m² of plan.
 */
export interface Load {
  readonly kind: LoadKind;
  /** kPa; wind away from the surface is negative. */
  readonly value: number;
  /** The formula with its numbers. */
  readonly how: string;
  readonly ref: Ref;
}

/** What to design for, safety factors included. For walls and fences `down` means inwards. */
export interface Design {
  readonly kind: 'down' | 'up' | 'edge';
  readonly value: number;
  readonly how: string;
  readonly ref: Ref;
}

export const NOTES = [
  'steepCanopy', // steeper than the code's table of open roofs
  'monoRoof', // the code has no table for a closed roof with one slope
  'valley', // closed roofs falling to a valley collect snow: not covered
  'blocked', // the code's canopies are open underneath, this one is not
  'noEdge', // the code gives edge suction in charts that are not here
  'borrowed', // coefficient taken from another code
  'wideGable', // drift on a wide gable needs the code's own procedure
  'strength', // values already at strength level
] as const;
export type NoteCode = (typeof NOTES)[number];

export interface Report {
  readonly loads: readonly Load[];
  readonly designs: readonly Design[];
  /** How much more than an even share the row of posts at the windward edge can get. */
  readonly uneven: number;
  readonly notes: readonly NoteCode[];
}

export interface Code {
  readonly id: CodeId;
  readonly docs: readonly DocId[];
  readonly site: {
    readonly snow: {
      readonly unit: 'kPa' | 'psf';
      readonly symbol: string;
      readonly max: number;
      readonly districts?: readonly District[];
    };
    readonly rain?: { readonly unit: 'kPa'; readonly symbol: string; readonly max: number };
    readonly wind: {
      readonly unit: 'kPa' | 'm/s' | 'mph';
      readonly symbol: string;
      readonly max: number;
      readonly districts?: readonly District[];
    };
    /** From the most open; the first is what an unknown place gets. */
    readonly terrains: readonly string[];
  };
  report(s: Surface, site: Site): Report;
}

/** A zone of a code's map and its value. */
export interface District {
  readonly name: string;
  readonly value: number;
}

/**
 * What soil bears, by a kind anybody can tell with a spade. Every kind stands for the weaker half of
 * what is called so, and the ground water is taken to reach the surface: both can only be better.
 */
export const SOILS = ['gravel', 'sand', 'sandyLoam', 'firm', 'soft', 'bad'] as const;
/** `bad`: peat, mud, fill: codes give no values for them. */
export type SoilId = (typeof SOILS)[number];
export type KnownSoil = Exclude<SoilId, 'bad'>;

/** The most a thing may be loaded: MPa, kN or kPa, as its function says. */
export interface Allowed {
  readonly value: number;
  /** The formula with its numbers. */
  readonly how: string;
  readonly ref: Ref;
}
