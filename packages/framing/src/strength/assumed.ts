/** What no document gives, taken on the safe side. Numbers of documents are in the library of `@buildkit/norms`. */

/** mm: the top side rail of a container, the only part of its roof that bears, and how far in from its edge that reaches. */
export const RAIL = { width: 60, reach: 200 } as const;
/** kN per m of a timber wall one storey high. */
export const WALL_WEIGHT = 2;
/** The worst of the studs of a wall, the corners of a container or piles pushed from the side, against an even share. */
export const UNEVEN = 1.5;
/** Wind pushes one wall and pulls the other: both together, against the worse of the two. */
export const BOTH_WALLS = 1.3;
/** Of the push along a roof: the wind rubs along it even when it is flat. */
export const RUB = 0.04;
/** Studs much shorter than the longest ones stand under windows and over doors. */
export const FULL_STUD = 0.6;
/** t per m of an empty container, taken low: makers give 2.1 to 2.4 for 20 ft and 3.6 to 4 for 40 ft. */
export const EMPTY_CONTAINER = 0.3;
