import { COATINGS, DURABLE, USE_CLASSES, type UseClass } from '@buildkit/physics';

/**
 * What is chosen about the protection of wood. Where a piece stands and what the code wants of it is
 * worked out; what is left to taste is how it looks outside and inside.
 */
export const OUTSIDE = ['visible', 'colour', 'grey'] as const;
export type OutsideLook = (typeof OUTSIDE)[number];
export const INSIDE = ['bare', 'clear', 'white'] as const;
export type InsideLook = (typeof INSIDE)[number];

/** What one piece can be given instead of the usual. Wood that lasts by itself is chosen in place of a treatment. */
export const TREATMENTS = [
  'none',
  'antiseptic',
  'fire',
  'pressure',
  'stain',
  'paint',
  'oil',
  'tar',
  'varnish',
  'white',
  'floorOil',
  'floorLacquer',
  'durable',
  'modified',
] as const;
export type TreatmentId = (typeof TREATMENTS)[number];

export interface ProtectPlan {
  /** The grain is seen through a stain, it is hidden under paint, or the wood is left to go grey. */
  readonly outside: OutsideLook;
  readonly inside: InsideLook;
  /** Rafters and battens get a treatment against fire too. */
  readonly fire?: boolean;
  /** Pieces that get something else, by id. */
  readonly own?: Readonly<Record<string, TreatmentId>>;
}
export const DEFAULT_PROTECT: ProtectPlan = { outside: 'visible', inside: 'bare' };

const rank = (c: UseClass) => USE_CLASSES.indexOf(c);
export const isWetter = (a: UseClass, b: UseClass): boolean => rank(a) > rank(b);

/** Whether a treatment lasts, and may be used, in a place of this class. Nothing at all suits a dry room. */
export function suits(t: TreatmentId, use: UseClass): boolean {
  if (t === 'none') return use === '1';
  const { from, upTo } = t in COATINGS ? COATINGS[t as keyof typeof COATINGS].value : DURABLE[t as keyof typeof DURABLE].value;
  return !isWetter(use, upTo) && !isWetter(from, use);
}
