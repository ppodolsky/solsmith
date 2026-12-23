import { centreOf, flipFaces, meshBounds, sizeOfBounds, type Mesh, type Triple } from './mesh';

/**
 * Affine transform as 3MF writes it: three rows for the axes, then the shift —
 * x′ = x·m0 + y·m3 + z·m6 + m9, and so on.
 */
export type Matrix = readonly [number, number, number, number, number, number, number, number, number, number, number, number];
export type AxisIndex = 0 | 1 | 2;

export const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

/** `a` first, then `b`. */
export function compose(a: Matrix, b: Matrix): Matrix {
  const row = (x: number, y: number, z: number, w: number) =>
    [0, 1, 2].map((k) => x * b[k]! + y * b[3 + k]! + z * b[6 + k]! + w * b[9 + k]!) as [number, number, number];
  return [...row(a[0], a[1], a[2], 0), ...row(a[3], a[4], a[5], 0), ...row(a[6], a[7], a[8], 0), ...row(a[9], a[10], a[11], 1)];
}

const determinant = (m: Matrix): number =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

/** The mesh moved by `m`; a mirroring transform also turns the faces over so they keep looking outwards. */
export function transformMesh(mesh: Mesh, m: Matrix): Mesh {
  const p = mesh.positions;
  const positions = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
    positions[i] = x * m[0] + y * m[3] + z * m[6] + m[9];
    positions[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10];
    positions[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11];
  }
  const moved = { positions, triangles: mesh.triangles };
  return determinant(m) < 0 ? flipFaces(moved) : moved;
}

export const translation = (by: Triple): Matrix => [1, 0, 0, 0, 1, 0, 0, 0, 1, ...by];

/** `m` done about a point instead of the origin. */
export const about = (centre: Triple, m: Matrix): Matrix =>
  compose(compose(translation([-centre[0], -centre[1], -centre[2]]), m), translation(centre));

export const scaling = (k: Triple): Matrix => [k[0], 0, 0, 0, k[1], 0, 0, 0, k[2], 0, 0, 0];

export function rotation(axis: AxisIndex, degrees: number): Matrix {
  // whole quarter turns stay exact
  const quarter = ((degrees % 360) + 360) % 360;
  const exact: Record<number, [number, number]> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
  const [c, s] = exact[quarter] ?? [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  if (axis === 0) return [1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0];
  if (axis === 1) return [c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0];
  return [c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0];
}

const middle = (m: Mesh): Triple => {
  const b = meshBounds(m);
  return b ? centreOf(b) : [0, 0, 0];
};

export const moveMesh = (m: Mesh, by: Triple): Mesh => transformMesh(m, translation(by));
export const rotateMesh = (m: Mesh, axis: AxisIndex, degrees: number, centre = middle(m)): Mesh =>
  transformMesh(m, about(centre, rotation(axis, degrees)));
export const scaleMesh = (m: Mesh, k: Triple, centre = middle(m)): Mesh => transformMesh(m, about(centre, scaling(k)));

export function mirrorMesh(m: Mesh, axis: AxisIndex, centre = middle(m)): Mesh {
  const k: [number, number, number] = [1, 1, 1];
  k[axis] = -1;
  return transformMesh(m, about(centre, scaling(k)));
}

/** Scale factors that make `axis` measure `size`: on that axis only, or on all three. */
export function factorsForSize(m: Mesh, axis: AxisIndex, size: number, uniform: boolean): Triple | null {
  const b = meshBounds(m);
  const now = b ? sizeOfBounds(b)[axis] : 0;
  if (!(now > 1e-9) || !(size > 0)) return null;
  const k = size / now;
  if (uniform) return [k, k, k];
  return [0, 1, 2].map((i) => (i === axis ? k : 1)) as unknown as Triple;
}

/** Lowered or raised so its lowest point is on the bed. */
export function dropToBed(m: Mesh): Mesh {
  const b = meshBounds(m);
  return b && b.min[2] !== 0 ? moveMesh(m, [0, 0, -b.min[2]]) : m;
}

export type Fit = 'fits' | 'turned' | 'tooBig';

/** Whether a size fits a bed as it stands, only turned by 90°, or not. */
export function fitsBed(size: Triple, bed: Triple): Fit {
  const e = 1e-6;
  if (size[2] > bed[2] + e) return 'tooBig';
  if (size[0] <= bed[0] + e && size[1] <= bed[1] + e) return 'fits';
  return size[1] <= bed[0] + e && size[0] <= bed[1] + e ? 'turned' : 'tooBig';
}
