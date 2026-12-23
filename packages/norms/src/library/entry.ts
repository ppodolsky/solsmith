export { entry, type Entry } from '@buildkit/physics';

/** Rows of a table with its argument in the first column, for `rowAt`. */
export type Rows = readonly (readonly number[])[];
/** Two columns, for `interpolate`. */
export type Line = readonly (readonly [at: number, value: number])[];
