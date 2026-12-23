import type { CadConstraint, Line, Point } from '@buildkit/cad';
import type { PileDesign, PileElement } from './design';

/** A regular field of piles: `columns` along X and `rows` along Y, spaced centre to centre. */
export interface PileGridSpec {
  readonly columns: number;
  readonly rows: number;
  /** Spacing along X and Y, mm. */
  readonly dx: number;
  readonly dy: number;
  /** Square head side, mm. */
  readonly head: number;
}

export const GRID_COUNT_RANGE = [1, 20] as const;
export const GRID_SPACING_RANGE = [100, 50_000] as const;
/** Most piles a grid makes at once (a drawing stays quick to edit up to about here). */
export const GRID_MAX_PILES = 100;

export const isValidGrid = (g: PileGridSpec): boolean =>
  [g.columns, g.rows].every((n) => Number.isInteger(n) && n >= GRID_COUNT_RANGE[0] && n <= GRID_COUNT_RANGE[1]) &&
  g.columns * g.rows <= GRID_MAX_PILES;

/**
 * A fully constrained grid of piles: the first one fixed at the origin, spacings as dimensions along
 * the first row and the first column, everything else on their axes — so editing one spacing moves
 * a whole column or row.
 *
 * @throws RangeError for counts outside the allowed range.
 */
export function pileGrid(g: PileGridSpec): PileDesign {
  if (!isValidGrid(g)) throw new RangeError(`pile grid ${g.columns} × ${g.rows} is out of range`);
  const pt = (row: number, col: number) => `pt${row * g.columns + col + 1}`;
  const points: Point[] = [];
  const elements: PileElement[] = [];
  const lines: Line[] = [];
  const constraints: CadConstraint[] = [{ id: 'k0', kind: 'fix', p: pt(0, 0), x: 0, y: 0 }];
  const k = () => `k${constraints.length}`;
  for (let r = 0; r < g.rows; r++) {
    const row = `row${r + 1}`;
    if (g.columns > 1) lines.push({ id: row, a: pt(r, 0), b: pt(r, g.columns - 1), construction: true });
    for (let c = 0; c < g.columns; c++) {
      const n = r * g.columns + c + 1;
      points.push({ id: pt(r, c), x: c * g.dx, y: r * g.dy });
      elements.push({ id: `p${n}`, type: 'pile', point: pt(r, c), label: `C${n}`, head: g.head, setout: 'measure' });
      if (c > 0) constraints.push({ id: k(), kind: 'horizontal', a: pt(r, 0), b: pt(r, c), via: [row] });
      if (r === 0 && c > 0) constraints.push({ id: k(), kind: 'dx', a: pt(0, c - 1), b: pt(0, c), d: g.dx });
      if (r > 0) constraints.push({ id: k(), kind: 'vertical', a: pt(0, c), b: pt(r, c), via: [`col${c + 1}`] });
      if (c === 0 && r > 0) constraints.push({ id: k(), kind: 'dy', a: pt(r - 1, 0), b: pt(r, 0), d: g.dy });
    }
  }
  if (g.rows > 1)
    for (let c = 0; c < g.columns; c++) lines.push({ id: `col${c + 1}`, a: pt(0, c), b: pt(g.rows - 1, c), construction: true });
  return { points, lines, constraints, elements };
}
