/**
 * Triangle meshes in millimetres, Z up. Points are shared between triangles by index; triangles run
 * anticlockwise seen from outside.
 */
export interface Mesh {
  /** x, y, z of every point. */
  readonly positions: Float64Array;
  readonly triangles: Uint32Array;
}

/** One object on the bed. */
export interface Body {
  readonly id: string;
  readonly name: string;
  readonly mesh: Mesh;
}

export type Triple = readonly [number, number, number];

export interface MeshBounds {
  readonly min: Triple;
  readonly max: Triple;
}

export const triangleCount = (m: Mesh): number => m.triangles.length / 3;
export const isEmpty = (m: Mesh): boolean => m.triangles.length === 0;

export function meshBounds(m: Mesh): MeshBounds | null {
  if (!m.positions.length) return null;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.positions.length; i++) {
    const v = m.positions[i]!;
    const k = (i % 3) as 0 | 1 | 2;
    if (v < min[k]) min[k] = v;
    if (v > max[k]) max[k] = v;
  }
  return { min, max };
}

export function joinBounds(all: readonly (MeshBounds | null)[]): MeshBounds | null {
  const known = all.filter((b): b is MeshBounds => !!b);
  if (!known.length) return null;
  const by = (f: (...v: number[]) => number, side: 'min' | 'max'): Triple => [
    f(...known.map((b) => b[side][0])),
    f(...known.map((b) => b[side][1])),
    f(...known.map((b) => b[side][2])),
  ];
  return { min: by(Math.min, 'min'), max: by(Math.max, 'max') };
}

export const sizeOfBounds = (b: MeshBounds): Triple => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
export const centreOf = (b: MeshBounds): Triple => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];

/** Signed volume, mm³: negative when the faces look inwards. */
export function meshVolume(m: Mesh): number {
  const p = m.positions;
  const b = meshBounds(m);
  if (!b) return 0;
  // measured from the middle, so distance from the origin costs no precision
  const [cx, cy, cz] = centreOf(b);
  let v = 0;
  for (let i = 0; i < m.triangles.length; i += 3) {
    const [a, q, r] = [m.triangles[i]! * 3, m.triangles[i + 1]! * 3, m.triangles[i + 2]! * 3];
    const [ax, ay, az] = [p[a]! - cx, p[a + 1]! - cy, p[a + 2]! - cz];
    const [bx, by, bz] = [p[q]! - cx, p[q + 1]! - cy, p[q + 2]! - cz];
    const [dx, dy, dz] = [p[r]! - cx, p[r + 1]! - cy, p[r + 2]! - cz];
    v += ax * (by * dz - bz * dy) + ay * (bz * dx - bx * dz) + az * (bx * dy - by * dx);
  }
  return v / 6;
}

/**
 * Merges points no further apart than about `tolerance` (0: exactly equal as 32-bit floats, which
 * is how STL stores them) and drops triangles that collapse. STL repeats every point per triangle,
 * so nothing is connected until this is done.
 */
export function weld(m: Mesh, tolerance = 0): Mesh {
  const n = m.positions.length / 3;
  const key = new Float64Array(m.positions.length);
  for (let i = 0; i < key.length; i++) {
    const v = tolerance > 0 ? Math.round(m.positions[i]! / tolerance) : Math.fround(m.positions[i]!);
    key[i] = v === 0 ? 0 : v; // −0 is 0
  }
  const bits = Math.max(4, Math.ceil(Math.log2(n * 2 + 1)));
  const mask = 2 ** bits - 1;
  const table = new Int32Array(2 ** bits).fill(-1);
  const words = new Uint32Array(key.buffer);
  const to = new Uint32Array(n);
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (let w = i * 6; w < i * 6 + 6; w++) h = Math.imul(h ^ words[w]!, 16777619) ^ (h >>> 13);
    let slot = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const at = table[slot]!;
      if (at < 0) {
        table[slot] = i;
        to[i] = kept.length;
        kept.push(i);
        break;
      }
      if (key[at * 3] === key[i * 3] && key[at * 3 + 1] === key[i * 3 + 1] && key[at * 3 + 2] === key[i * 3 + 2]) {
        to[i] = to[at]!;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }
  const positions = new Float64Array(kept.length * 3);
  kept.forEach((i, k) => positions.set(m.positions.subarray(i * 3, i * 3 + 3), k * 3));
  const triangles: number[] = [];
  for (let i = 0; i < m.triangles.length; i += 3) {
    const [a, b, c] = [to[m.triangles[i]!]!, to[m.triangles[i + 1]!]!, to[m.triangles[i + 2]!]!];
    if (a !== b && b !== c && c !== a) triangles.push(a, b, c);
  }
  return { positions, triangles: Uint32Array.from(triangles) };
}

/** What a slicer would trip over. */
export interface MeshCheck {
  readonly triangles: number;
  /** Edges with a triangle on one side only: holes. */
  readonly openEdges: number;
  /** Edges where neighbouring faces look opposite ways. */
  readonly flippedEdges: number;
  /** Edges shared by more than two triangles. */
  readonly crowdedEdges: number;
  /** Closed and turned consistently: it has an inside. */
  readonly watertight: boolean;
  /** Watertight, but the faces look inwards. */
  readonly insideOut: boolean;
  /** mm³; only means something when watertight. */
  readonly volume: number;
  readonly bounds: MeshBounds | null;
}

/** Counts edges over a welded mesh. Self-intersections are not looked for. */
export function checkMesh(m: Mesh): MeshCheck {
  const n = m.positions.length / 3;
  const edges = new Float64Array(m.triangles.length);
  for (let i = 0; i < m.triangles.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [m.triangles[i + k]!, m.triangles[i + ((k + 1) % 3)]!];
      // undirected edge, with the direction in the lowest bit
      edges[i + k] = a < b ? (a * n + b) * 2 : (b * n + a) * 2 + 1;
    }
  edges.sort();
  let [open, flipped, crowded] = [0, 0, 0];
  for (let i = 0; i < edges.length;) {
    const e = Math.floor(edges[i]! / 2);
    let [there, back] = [0, 0];
    for (; i < edges.length && Math.floor(edges[i]! / 2) === e; i++)
      if (edges[i]! % 2) back++;
      else there++;
    const total = there + back;
    if (total === 1) open++;
    else if (total > 2) crowded++;
    if (total > 1 && there !== back) {
      if (total % 2) open++;
      else flipped++;
    }
  }
  const volume = meshVolume(m);
  const watertight = m.triangles.length > 0 && open === 0 && flipped === 0;
  return {
    triangles: triangleCount(m),
    openEdges: open,
    flippedEdges: flipped,
    crowdedEdges: crowded,
    watertight,
    insideOut: watertight && volume < 0,
    volume,
    bounds: meshBounds(m),
  };
}

/** Ready to print: closed, right side out and not empty. */
export const isSound = (c: MeshCheck): boolean => c.watertight && !c.insideOut && c.volume > 0;

/** Separate shells of a mesh; a cavity stays with the shell around it. */
export function splitShells(m: Mesh): Mesh[] {
  const n = m.positions.length / 3;
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const root = (of: number): number => {
    let i = of;
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < m.triangles.length; i += 3) {
    const a = root(m.triangles[i]!);
    parent[root(m.triangles[i + 1]!)] = a;
    parent[root(m.triangles[i + 2]!)] = a;
  }
  const groups = new Map<number, number[]>();
  for (let i = 0; i < m.triangles.length; i += 3) {
    const r = root(m.triangles[i]!);
    const list = groups.get(r);
    const t = [m.triangles[i]!, m.triangles[i + 1]!, m.triangles[i + 2]!];
    if (list) list.push(...t);
    else groups.set(r, t);
  }
  const shells = [...groups.values()].map((t) => {
    const mesh = compact(m.positions, t);
    return { mesh, volume: meshVolume(mesh), bounds: meshBounds(mesh)!, cavities: [] as Mesh[] };
  });
  const solids = shells.filter((s) => s.volume >= 0);
  if (!solids.length) return shells.map((s) => s.mesh);
  const loose: Mesh[] = [];
  for (const c of shells) {
    if (c.volume >= 0) continue;
    const around = solids
      .filter(
        (s) => s.volume > -c.volume && [0, 1, 2].every((k) => s.bounds.min[k]! <= c.bounds.min[k]! && s.bounds.max[k]! >= c.bounds.max[k]!),
      )
      .sort((a, b) => a.volume - b.volume)[0];
    if (around) around.cavities.push(c.mesh);
    else loose.push(c.mesh);
  }
  return [...solids.map((s) => (s.cavities.length ? joinMeshes([s.mesh, ...s.cavities]) : s.mesh)), ...loose];
}

/** A mesh of the given triangles with only the points they use. */
export function compact(positions: ArrayLike<number>, triangles: ArrayLike<number>): Mesh {
  const to = new Map<number, number>();
  const points: number[] = [];
  const out = new Uint32Array(triangles.length);
  for (let i = 0; i < triangles.length; i++) {
    const v = triangles[i]!;
    let k = to.get(v);
    if (k == null) {
      k = to.size;
      to.set(v, k);
      points.push(positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!);
    }
    out[i] = k;
  }
  return { positions: Float64Array.from(points), triangles: out };
}

/** Meshes side by side in one, without merging them. */
export function joinMeshes(all: readonly Mesh[]): Mesh {
  const positions = new Float64Array(all.reduce((s, m) => s + m.positions.length, 0));
  const triangles = new Uint32Array(all.reduce((s, m) => s + m.triangles.length, 0));
  let [p, t] = [0, 0];
  for (const m of all) {
    positions.set(m.positions, p);
    for (let i = 0; i < m.triangles.length; i++) triangles[t + i] = m.triangles[i]! + p / 3;
    p += m.positions.length;
    t += m.triangles.length;
  }
  return { positions, triangles };
}

/** Turns every face over. */
export function flipFaces(m: Mesh): Mesh {
  const triangles = m.triangles.slice();
  for (let i = 0; i < triangles.length; i += 3) [triangles[i + 1], triangles[i + 2]] = [triangles[i + 2]!, triangles[i + 1]!];
  return { positions: m.positions, triangles };
}
