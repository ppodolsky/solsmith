import type { Mesh } from './mesh';

/** A box standing on Z = 0, centred on the origin. */
export function boxMesh(x: number, y: number, z: number): Mesh {
  const [a, b] = [x / 2, y / 2];
  const positions = Float64Array.from([-a, -b, 0, a, -b, 0, a, b, 0, -a, b, 0, -a, -b, z, a, -b, z, a, b, z, -a, b, z]);
  const quads = [
    [3, 2, 1, 0],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  return { positions, triangles: Uint32Array.from(quads.flatMap(([p, q, c, d]) => [p!, q!, c!, p!, c!, d!])) };
}

/** A cylinder standing on Z = 0. Its corners are on the circle, so a hole made with it is slightly tight. */
export function cylinderMesh(diameter: number, height: number, segments = 96): Mesh {
  const r = diameter / 2;
  const positions: number[] = [];
  for (const z of [0, height])
    for (let i = 0; i < segments; i++) {
      const t = (2 * Math.PI * i) / segments;
      positions.push(r * Math.cos(t), r * Math.sin(t), z);
    }
  const [low, high] = [segments * 2, segments * 2 + 1];
  positions.push(0, 0, 0, 0, 0, height);
  const triangles: number[] = [];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    triangles.push(low, j, i, high, i + segments, j + segments, i, j, j + segments, i, j + segments, i + segments);
  }
  return { positions: Float64Array.from(positions), triangles: Uint32Array.from(triangles) };
}
