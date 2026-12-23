import { solve as linsolve, type Vec2 } from '@buildkit/geometry';
import { constraintPoints, equationCount, residuals, type Constraint } from './constraints';

export interface SketchPoint extends Vec2 {
  readonly id: string;
}

export interface SolveOptions {
  /** Drag a point to a target: it goes there as far as the constraints allow, the rest follows. */
  readonly drag?: { readonly id: string; readonly to: Vec2 };
  readonly iterations?: number;
  /** Residual above which a constraint counts as not satisfied, mm. */
  readonly tolerance?: number;
}

export interface SketchSolution {
  readonly positions: ReadonlyMap<string, Vec2>;
  /** Constraints that could not be satisfied (over-constrained and inconsistent). */
  readonly conflicts: readonly string[];
  /** Remaining degrees of freedom of the whole sketch (rigid motions included). */
  readonly dof: number;
  /** Points whose position is fully determined by the constraints. */
  readonly determined: ReadonlySet<string>;
  readonly converged: boolean;
}

/** Step damping per coordinate: tiny for ordinary points (they move as little as possible). */
const STAY = 1e-9;
/** A dragged point is far "heavier": the others give way around it, unless they are fixed. */
const HELD = 1;

/** A coordinate (2·point or 2·point + 1) and the derivative with respect to it. */
type Row = readonly (readonly [column: number, value: number])[];

/** Reads point positions out of the flat coordinate vector [x0, y0, x1, y1, …]. */
const reader = (index: ReadonlyMap<string, number>, v: readonly number[]) => (id: string) => {
  const i = index.get(id)!;
  return { x: v[2 * i]!, y: v[2 * i + 1]! };
};

/** Derivatives of a constraint's equations by central differences — only its own points matter. */
function jacobian(c: Constraint, index: ReadonlyMap<string, number>, v: number[]): Row[] {
  const rows: [number, number][][] = Array.from({ length: equationCount(c) }, () => []);
  const at = reader(index, v);
  for (const i of new Set(constraintPoints(c).map((id) => index.get(id)!)))
    for (const k of [2 * i, 2 * i + 1]) {
      const was = v[k]!;
      const h = 1e-6 * Math.max(1, Math.abs(was));
      v[k] = was + h;
      const plus = residuals(c, at);
      v[k] = was - h;
      const minus = residuals(c, at);
      v[k] = was;
      rows.forEach((row, e) => {
        const d = (plus[e]! - minus[e]!) / (2 * h);
        if (d) row.push([k, d]);
      });
    }
  return rows;
}

interface Part {
  readonly points: readonly SketchPoint[];
  readonly constraints: readonly Constraint[];
}

/**
 * Splits a sketch into parts that share no constraint. They can't influence each other, and the cost
 * of solving grows with the cube of a part's size, so a sheet of many shapes stays quick.
 */
function independentParts(points: readonly SketchPoint[], constraints: readonly Constraint[]): Part[] {
  const parent = new Map(points.map((p) => [p.id, p.id]));
  const root = (id: string): string => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    for (let q = id; q !== r;) {
      const next = parent.get(q)!;
      parent.set(q, r);
      q = next;
    }
    return r;
  };
  for (const c of constraints) {
    const [first, ...rest] = constraintPoints(c);
    for (const id of rest) parent.set(root(id), root(first!));
  }
  const parts = new Map<string, { points: SketchPoint[]; constraints: Constraint[] }>();
  for (const p of points) {
    const r = root(p.id);
    const part = parts.get(r);
    if (part) part.points.push(p);
    else parts.set(r, { points: [p], constraints: [] });
  }
  for (const c of constraints) parts.get(root(constraintPoints(c)[0]!))!.constraints.push(c);
  return [...parts.values()];
}

/** Constraints whose points all exist. */
function validOf(points: readonly SketchPoint[], constraints: readonly Constraint[]): Constraint[] {
  const ids = new Set(points.map((p) => p.id));
  return constraints.filter((c) => constraintPoints(c).every((id) => ids.has(id)));
}

/**
 * Solves a sketch by Levenberg–Marquardt from the current positions. The damping is weighted per
 * coordinate, so directions the constraints leave free don't move at all (an under-constrained
 * sketch stays where it is) and satisfied constraints are met exactly. A dragged point starts at
 * the cursor and is the heaviest, so the rest of the sketch follows it as far as constraints allow.
 * Jacobians are central differences — robust for every constraint type. Parts that share no
 * constraint are solved on their own. Also reports degrees of freedom and which points are fully
 * determined (worked out when first asked for).
 */
export function solveSketch(points: readonly SketchPoint[], constraints: readonly Constraint[], opts: SolveOptions = {}): SketchSolution {
  const valid = validOf(points, constraints);
  const positions = new Map<string, Vec2>(points.map((p) => [p.id, { x: p.x, y: p.y }]));
  let converged = true;
  for (const part of independentParts(points, valid)) {
    const r = solvePart(part, opts);
    converged &&= r.converged;
    part.points.forEach((p, i) => positions.set(p.id, { x: r.x[2 * i]!, y: r.x[2 * i + 1]! }));
  }
  const tol = opts.tolerance ?? 1e-3;
  const at = (id: string) => positions.get(id)!;
  const conflicts = valid.filter((c) => residuals(c, at).some((v) => Math.abs(v) > tol)).map((c) => c.id);
  let free: Freedom | undefined;
  const freedomNow = () =>
    (free ??= freedom(
      points.map((p) => ({ id: p.id, ...at(p.id) })),
      valid,
    ));
  return {
    positions,
    conflicts,
    get dof() {
      return freedomNow().dof;
    },
    get determined() {
      return freedomNow().determined;
    },
    converged: converged || conflicts.length === 0,
  };
}

function solvePart({ points, constraints }: Part, opts: SolveOptions): { x: number[]; converged: boolean } {
  const n = points.length;
  const m = 2 * n;
  const idx = new Map(points.map((p, i) => [p.id, i]));
  const x = points.flatMap((p) => [p.x, p.y]);
  const weight = new Array<number>(m).fill(STAY);
  const dragI = opts.drag ? idx.get(opts.drag.id) : undefined;
  if (dragI != null && opts.drag) {
    x[2 * dragI] = opts.drag.to.x;
    x[2 * dragI + 1] = opts.drag.to.y;
    weight[2 * dragI] = weight[2 * dragI + 1] = HELD;
  }
  const resid = (v: number[]): number[] => {
    const at = reader(idx, v);
    return constraints.flatMap((c) => residuals(c, at));
  };
  const cost = (r: number[]) => r.reduce((s, v) => s + v * v, 0);

  let lambda = 1e-6;
  let r = resid(x);
  let fx = cost(r);
  for (let iter = 0; iter < (opts.iterations ?? 100); iter++) {
    if (r.every((v) => Math.abs(v) < 1e-10)) return { x, converged: true };
    const A = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    const g = new Array<number>(m).fill(0);
    let e = 0;
    for (const c of constraints)
      for (const row of jacobian(c, idx, x)) {
        for (const [i, ji] of row) {
          g[i]! += ji * r[e]!;
          for (const [j, jj] of row) A[i]![j]! += ji * jj;
        }
        e++;
      }
    // additive damping keeps the per-point weights meaningful (who gives way, and by how much)
    for (let i = 0; i < m; i++) A[i]![i]! += weight[i]! + lambda;
    const step = linsolve(
      A,
      g.map((v) => -v),
    );
    const xn = x.map((v, i) => v + step[i]!);
    const rn = resid(xn);
    const fn = cost(rn);
    if (fn < fx) {
      for (let i = 0; i < m; i++) x[i] = xn[i]!;
      r = rn;
      fx = fn;
      lambda = Math.max(lambda / 3, 1e-12);
      if (step.every((v) => Math.abs(v) < 1e-12)) return { x, converged: true };
    } else {
      lambda *= 4;
      if (lambda > 1e10) break;
    }
  }
  return { x, converged: false };
}

export interface Freedom {
  /** Remaining degrees of freedom (rigid motions included). */
  readonly dof: number;
  /** Points no remaining free motion moves. */
  readonly determined: ReadonlySet<string>;
}

/** Degrees of freedom at the points' positions, and the points that are fully determined. */
export function freedom(points: readonly SketchPoint[], constraints: readonly Constraint[]): Freedom {
  let dof = 0;
  const determined = new Set<string>();
  for (const part of independentParts(points, validOf(points, constraints))) {
    const f = freedomOfPart(part);
    dof += f.dof;
    for (const id of f.determined) determined.add(id);
  }
  return { dof, determined };
}

/**
 * Degrees of freedom from the rank of the constraint Jacobian; a point is determined when no
 * remaining free motion (null-space direction) moves it.
 */
function freedomOfPart({ points, constraints }: Part): Freedom {
  const m = 2 * points.length;
  if (!constraints.length) return { dof: m, determined: new Set() };
  const idx = new Map(points.map((p, i) => [p.id, i]));
  const v = points.flatMap((p) => [p.x, p.y]);
  const M = constraints.flatMap((c) =>
    jacobian(c, idx, v).map((row) => {
      const dense = new Float64Array(m);
      for (const [k, d] of row) dense[k] = d;
      return dense;
    }),
  );
  // reduced row echelon form → pivot columns; free columns span the null space
  const pivots: number[] = [];
  let r = 0;
  for (let c = 0; c < m && r < M.length; c++) {
    let p = r;
    for (let i = r + 1; i < M.length; i++) if (Math.abs(M[i]![c]!) > Math.abs(M[p]![c]!)) p = i;
    if (Math.abs(M[p]![c]!) < 1e-7) continue;
    [M[r], M[p]] = [M[p]!, M[r]!];
    const pr = M[r]!;
    const d = pr[c]!;
    for (let k = c; k < m; k++) pr[k]! /= d;
    for (let i = 0; i < M.length; i++) {
      if (i === r) continue;
      const row = M[i]!;
      const f = row[c]!;
      if (f) for (let k = c; k < m; k++) row[k]! -= f * pr[k]!;
    }
    pivots.push(c);
    r++;
  }
  // null-space basis vector for each free column f: x_f = 1, x_pivot = −M[row][f]
  const pivotal = new Set(pivots);
  const moves = new Array<boolean>(m).fill(false);
  for (let f = 0; f < m; f++) {
    if (pivotal.has(f)) continue;
    moves[f] = true;
    pivots.forEach((pc, row) => {
      if (Math.abs(M[row]![f]!) > 1e-7) moves[pc] = true;
    });
  }
  const determined = new Set(points.filter((_, i) => !moves[2 * i] && !moves[2 * i + 1]).map((p) => p.id));
  return { dof: m - pivots.length, determined };
}
