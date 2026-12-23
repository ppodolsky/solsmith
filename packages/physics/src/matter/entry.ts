/** One thing somebody measured or wrote down: where it is said, what about, and the numbers alone. */
export interface Entry<T> {
  /** Of a document, as numbered there. `T`: a table, `F`: a figure, in brackets: a formula, bare: a clause. */
  readonly clause: string;
  /** What the numbers are, with units and the order of columns. */
  readonly what: string;
  readonly value: T;
}

export const entry = <const T>(clause: string, what: string, value: T): Entry<T> => ({ clause, what, value });
