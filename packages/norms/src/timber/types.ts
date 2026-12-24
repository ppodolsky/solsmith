import type { Allowed, Damp, Ref } from '../types';
import type { Air } from './damp';

/** A timber stick as it lies: `height` is the vertical side. Millimetres. */
export interface Section {
  readonly width: number;
  readonly height: number;
  /** One of three or more alike next to each other, sharing the load (rafters under a roof). */
  readonly shared: boolean;
}

/** Stresses, MPa. */
export interface Resistance {
  readonly bending: Allowed;
  readonly shear: Allowed;
  /** Of a post `length` mm long, free to buckle over `side` mm; no longer than `limit` allows. */
  compression: (length: number, side: number) => Allowed;
}

/** Loads as they are, without safety factors, kPa of plan. */
export interface Service {
  readonly dead: number;
  readonly snow: number;
}

/** One check of how far a stick may sag: under `load` it may go down by `span / limit`. */
export interface Sag {
  readonly load: number;
  /** Modulus of elasticity to reckon with, MPa. */
  readonly e: number;
  limit: (span: number) => number;
  readonly how: string;
  readonly ref: Ref;
  readonly damp?: Damp;
}

/** What acts for the shortest time of all that acts: wood bears more for a short while. */
export type Lasts = 'snow' | 'live' | 'stored' | 'wind';

export interface TimberCode {
  /** Grades that shops sell, the usual one first. */
  readonly grades: readonly { readonly id: string; readonly name: string }[];
  /**
   * What a stick of a grade bears; null for sections the code's tables do not cover. `deadShare`:
   * the part of the design load that never leaves, 0–1, for timber tires under it. `air`: how damp it is
   * there, as `airIn` says; dry when left out.
   */
  resist: (s: Section, grade: string, deadShare: number, lasts?: Lasts, air?: Air) => Resistance | null;
  /** Modulus of elasticity to reckon with, MPa; 0 for what the tables do not cover. */
  e: (s: Section, grade: string, air?: Air) => number;
  sag: (s: Section, grade: string, q: Service, air?: Air) => readonly Sag[];
}
