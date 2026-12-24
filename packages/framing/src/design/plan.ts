import type { StickMaterial } from '../materials/materials';
import type { FramingModel, Item, Member } from '../model/model';
import type { Note } from '../generate/builder';
import type { JointKind } from '../joints';
import type { CheckKind, Doubt, Judged, PartKind } from '../strength';

/**
 * What a design is looked for in: something that is made by a generator, with what is still open
 * about it. Everything the search needs to know about roofs, piles or houses is said here; it knows
 * nothing of them itself.
 */
export interface Plan<C extends object> {
  /** Everything as it is until something better is found: what the user said, and usual sizes. */
  readonly start: C;
  /** How often things are repeated and which way they are put together: every combination is tried. */
  readonly steps: readonly OpenStep<C>[];
  /** Sizes that follow from the forces: each the cheapest that holds. */
  readonly parts: readonly OpenPart<C>[];
  /** What is there without it, near enough to matter: what it stands on. */
  readonly around: FramingModel;
  /** Its items. Throws `SpecError` for what cannot be. */
  build: (choice: C) => { readonly items: readonly Item[]; readonly notes: readonly Note[] };
  /** The choice with what a verdict on its items says by itself would do; the same one when it says nothing. */
  heeds?: (choice: C, items: readonly Item[], judged: readonly Judged[]) => C;
  /** What is on it and loads it without being part of it, by its items: the roof of a house. */
  along?: (items: readonly Item[], choice: C) => readonly Item[];
  /** Of what is along, what is bought to suit the choice and counts when choices are compared: fewer piles for a stronger floor. */
  aside?: (items: readonly Item[], choice: C) => readonly Item[];
}

export interface OpenStep<C> {
  readonly field: keyof C & string;
  /** Ascending where they are numbers: the further apart things are, the more each of them bears. */
  readonly values: readonly C[keyof C][];
  /** A choice with another value, where something else follows it. */
  readonly take?: (choice: C, value: C[keyof C]) => C;
}

/** Sticks of one size. */
export interface OpenPart<C> {
  readonly field: keyof C & string;
  /** What is made of it, of the items of the choice. */
  own: (items: readonly Item[], choice: C) => readonly Member[];
  /** What it may be made of with the rest as chosen; none when there is no such part. */
  options: (choice: C) => readonly Option<C>[];
  /** Of a beam of boards side by side whose number is what is open: how many there are. */
  plies?: (choice: C) => number;
  /** Steps that move the places where loads come to it, so that it may bear more of them further apart. */
  readonly shifts?: readonly (keyof C & string)[];
  /** Sizes the code has no values for are as good as usual ones: roofing makers give the spans of boards. */
  readonly isByCustom?: boolean;
}

export interface Option<C> {
  readonly material: StickMaterial;
  /** Of piles, mm. */
  readonly length?: number;
  /** How many boards side by side bear together. */
  readonly plies?: number;
  readonly take: (choice: C) => C;
}

/** What is wrong with a design, or keeps there from being one. */
export type Problem =
  /** A part does not hold: which check, how much of its strength it would use, and its span, mm. */
  | {
      readonly code: 'part';
      readonly kind: PartKind;
      readonly check: CheckKind;
      readonly use: number;
      readonly span: number;
      /** Part of the design itself, not of what it stands on. */
      readonly isOwn: boolean;
    }
  /** The load could not be followed or the ground is not known. */
  | { readonly code: 'doubt'; readonly what: Doubt }
  /** Pieces that are longer than anything they are sold in, mm. */
  | { readonly code: 'long'; readonly span: number }
  /** What fastens it is too weak or too short. */
  | { readonly code: 'joint'; readonly kind: JointKind }
  /** It cannot be put together so. */
  | { readonly code: 'spec'; readonly what: string; readonly value?: number };
