/** One thing a document says: where, what about, and the numbers alone. */
export interface Entry<T> {
  /** As numbered in the document. `T`: a table, `F`: a figure, in brackets: a formula, bare: a clause. */
  readonly clause: string;
  /** What the numbers are, with units and the order of columns. */
  readonly what: string;
  readonly value: T;
}

export const entry = <const T>(clause: string, what: string, value: T): Entry<T> => ({ clause, what, value });

/** Rows of a table with its argument in the first column, for `rowAt`. */
export type Rows = readonly (readonly number[])[];
/** Two columns, for `interpolate`. */
export type Line = readonly (readonly [at: number, value: number])[];
